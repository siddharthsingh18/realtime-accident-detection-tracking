import os
import time
import logging
import threading
from typing import Tuple, List, Dict, Any, Set, Optional
from datetime import datetime, timezone
import cv2
import numpy as np
from ultralytics import YOLO

from src import (
    DualDetector,
    VehicleTracker,
    AccidentPersistenceManager,
    VehicleCollisionDetector,
    suppress_vehicles_in_accidents,
    seconds_to_frames,
    Visualizer,
    load_camera_calibration,
)
from api.models import (
    PipelineSettings,
    TelemetryMessage,
    ZoneTelemetry,
    TelemetryEvent,
    TrackTelemetry,
    FrameSize,
    InferenceBreakdown,
)
from api.evidence import SessionEvidenceRingBuffer
from api import db

logger = logging.getLogger("TrafficMonitor.API.Processor")

_detector_cache: Dict[str, DualDetector] = {}
_detector_cache_lock = threading.Lock()
_loaded_detector: Optional[DualDetector] = None
_detector_initialization_failed = False
_inference_lock = threading.Lock()


def get_shared_detector(
    device: Optional[str] = None,
    backend: str = "pytorch",
    imgsz: int = 640,
    half_precision: bool = False,
    sahi_enabled: bool = False,
    sahi_slice_size: int = 640,
    sahi_overlap_ratio: float = 0.20,
    sahi_merge_iou: float = 0.50,
    sahi_interval: int = 3,
) -> DualDetector:
    global _loaded_detector, _detector_initialization_failed
    dev_key = (
        f"{device or 'auto'}_{backend.lower()}_{imgsz}_{sahi_enabled}_"
        f"{half_precision}_{sahi_slice_size}_{sahi_overlap_ratio}_{sahi_merge_iou}_{sahi_interval}"
    )
    with _detector_cache_lock:
        if dev_key not in _detector_cache:
            logger.info(
                "Loading shared DualDetector for device: %s, backend: %s, imgsz: %s, half: %s, sahi: %s",
                device or "auto",
                backend,
                imgsz,
                half_precision,
                sahi_enabled,
            )
            accident_path = "models/accident_yolo11s.onnx" if backend.lower() == "onnx" and os.path.exists("models/accident_yolo11s.onnx") else "models/accident_yolo11s.pt"
            vehicle_path = "models/yolo11n.onnx" if backend.lower() == "onnx" and os.path.exists("models/yolo11n.onnx") else "models/yolo11n.pt"
            try:
                _detector_cache[dev_key] = DualDetector(
                    accident_weights=accident_path,
                    vehicle_weights=vehicle_path,
                    device=None if device in (None, "auto") else device,
                    backend=backend,
                    imgsz=imgsz,
                    half_precision=half_precision,
                    sahi_enabled=sahi_enabled,
                    sahi_slice_size=sahi_slice_size,
                    sahi_overlap_ratio=sahi_overlap_ratio,
                    sahi_merge_iou=sahi_merge_iou,
                    sahi_interval=sahi_interval,
                )
            except Exception:
                _detector_initialization_failed = True
                raise
            _detector_initialization_failed = False
        _loaded_detector = _detector_cache[dev_key]
        return _loaded_detector


def get_loaded_detector() -> Optional[DualDetector]:
    return _loaded_detector


def get_detector_status() -> str:
    if _loaded_detector is not None:
        return "ready"
    if _detector_cache_lock.locked():
        return "loading"
    if _detector_initialization_failed:
        return "failed"
    return "not_initialized"


class FrameProcessor:
    """
    Operator-grade computer vision pipeline:
    - BoT-SORT vehicle tracking with motion trails & speed calculation.
    - YOLO accident detector + kinematic collision gating.
    - Ignore-region polygon filtering (server-side discard).
    - Confirmation state machine (TENTATIVE -> ACTIVE -> MAINTAINED -> removed).
    - Evidence capture (rolling ring buffer, snapshot & H.264 clip generation).
    - SQLite incident persistence.
    """

    def __init__(
        self,
        settings: Optional[PipelineSettings] = None,
        fps: float = 30.0,
        total_frames: Optional[int] = None,
        camera_id: str = "cam_01",
        session_id: Optional[str] = None,
        ignore_region: Optional[List[List[float]]] = None,
        stream_kind: str = "file",
    ):
        self.settings = settings or PipelineSettings()
        self.fps = max(1.0, fps)
        self.total_frames = total_frames
        self.camera_id = camera_id
        self.session_id = session_id or f"sess_{camera_id}_{int(time.time())}"
        self.ignore_region = ignore_region or []
        self.stream_kind = stream_kind
        self.feed_kind = {
            "snapshot": "snapshot",
            "looping_clip": "looping_clip",
            "live": "live_stream",
            "file": "local_file",
        }.get(stream_kind, "local_file")

        # Timeouts in frames
        self.persistence_frames = seconds_to_frames(self.settings.persistence_seconds, self.fps)
        self.confirm_hits = seconds_to_frames(self.settings.confirm_seconds, self.fps)
        self.tentative_grace = seconds_to_frames(self.settings.tentative_grace_seconds, self.fps)
        self.confirm_window = max(self.confirm_hits + 3, 8)
        self.confirm_window_seconds = max(
            self.settings.confirm_seconds + self.settings.tentative_grace_seconds,
            self.settings.confirm_seconds * 1.5,
        )

        # Camera homography calibration (if available)
        self.calibrator = load_camera_calibration(self.camera_id)
        if self.calibrator:
            logger.info(f"Loaded road-plane calibration matrix for camera '{self.camera_id}'.")

        # Detectors and tracker
        self.detector = get_shared_detector(
            device=self.settings.device,
            backend=self.settings.inference_backend,
            imgsz=self.settings.imgsz,
            half_precision=self.settings.half_precision,
            sahi_enabled=self.settings.sahi.enabled,
            sahi_slice_size=self.settings.sahi.slice_size,
            sahi_overlap_ratio=self.settings.sahi.overlap_ratio,
            sahi_merge_iou=self.settings.sahi.merge_iou_threshold,
            sahi_interval=self.settings.sahi.slice_every_n_frames,
        )
        self.detector.accident_conf = self.settings.accident_conf
        self.detector.vehicle_conf = self.settings.vehicle_conf
        self.detector.accident_inference_interval = self.settings.accident_inference_interval
        self.detector.accident_min_vehicle_distance_px = self.settings.accident_min_vehicle_distance_px

        # Each camera session gets a dedicated YOLO vehicle model to ensure BoT-SORT
        # tracking state and optical flow pyramids remain fully isolated across concurrent cameras.
        backend = self.settings.inference_backend.lower()
        veh_weights = "models/yolo11n.onnx" if backend == "onnx" and os.path.exists("models/yolo11n.onnx") else "models/yolo11n.pt"
        vehicle_model_inst = YOLO(veh_weights)
        self.tracker = VehicleTracker(
            vehicle_model=vehicle_model_inst,
            tracker_type="botsort.yaml",
            conf=self.settings.vehicle_conf,
            iou=0.50,
            device=self.detector.device,
            max_history=30,
            calibrator=self.calibrator,
            fps=self.fps,
            imgsz=self.settings.imgsz,
            with_reid=self.settings.with_reid,
            half_precision=self.settings.half_precision,
        )

        self.persistence_mgr = AccidentPersistenceManager(
            persistence_frames=self.persistence_frames,
            iou_match_threshold=self.settings.iou_threshold,
            smoothing_alpha=0.70,
            confirm_hits=self.confirm_hits,
            confirm_window=self.confirm_window,
            tentative_grace=self.tentative_grace,
            confirm_seconds=self.settings.confirm_seconds,
            confirm_window_seconds=self.confirm_window_seconds,
            persistence_seconds=self.settings.persistence_seconds,
            tentative_grace_seconds=self.settings.tentative_grace_seconds,
        )

        kg = self.settings.kinematic_gate
        self.collision_detector = VehicleCollisionDetector(
            fps=self.fps,
            calibrator=self.calibrator,
            deceleration_threshold=self.settings.deceleration_threshold_px,
            deceleration_threshold_kmh=self.settings.deceleration_threshold_kmh,
            kinematic_gate_enabled=kg.enabled,
            kinematic_gate_mode=kg.mode,
            min_ttc_before_contact_s=kg.min_ttc_before_contact_s,
            min_decel_mps2=kg.min_decel_mps2,
            min_relative_speed_drop_mps=kg.min_relative_speed_drop_mps,
            lookback_window_s=kg.lookback_window_s,
            stationary_speed_mps=kg.stationary_speed_mps,
        )

        self.visualizer = Visualizer(
            show_tracking_ids=True,
            show_confidence=True,
            show_alert_banner=True,
            show_hud_stats=True,
            suppress_vehicle_labels=True,
            line_thickness=2,
        )

        # Evidence ring buffer
        self.ring_buffer = SessionEvidenceRingBuffer(max_seconds=12.0, fps=self.fps)

        # Tracking state
        self.unique_vehicle_ids: Set[int] = set()
        self.previous_confirmed_zone_ids: Set[int] = set()
        self.zone_origins: Dict[int, str] = {}
        self.active_incidents_by_zone: Dict[int, str] = {}
        self.dropped_frames: int = 0
        self.last_frame_time = time.time()
        self.clip_version: str = "v0"
        self._seen_loop_incident_keys: Set[Tuple[str, int, int, str]] = set()
        self._dedupe_loop_incidents: bool = False

    def reset_loop_state(
        self,
        is_identical_loop: bool = True,
        clip_version: Optional[str] = None,
    ):
        """Reset tracker and state-machine buffers when a looping clip restarts or changes."""
        if hasattr(self.tracker, "reset"):
            self.tracker.reset()
        if hasattr(self.collision_detector, "reset"):
            self.collision_detector.reset()
        if hasattr(self.persistence_mgr, "reset"):
            self.persistence_mgr.reset()
        self.previous_confirmed_zone_ids.clear()
        self.active_incidents_by_zone.clear()
        self.zone_origins.clear()
        if clip_version:
            self.clip_version = clip_version
        elif not is_identical_loop:
            self.clip_version = f"v_{int(time.time() * 1000)}"
        self._dedupe_loop_incidents = is_identical_loop

    def update_settings(self, new_settings: PipelineSettings):
        if new_settings.half_precision and (
            new_settings.inference_backend != "pytorch" or self.detector.device != "mps"
        ):
            raise ValueError("Half precision is supported only with the PyTorch backend on MPS.")
        self.settings = new_settings
        self.detector.accident_conf = new_settings.accident_conf
        self.detector.vehicle_conf = new_settings.vehicle_conf
        self.detector.accident_inference_interval = new_settings.accident_inference_interval
        self.detector.accident_min_vehicle_distance_px = new_settings.accident_min_vehicle_distance_px
        self.detector.imgsz = new_settings.imgsz
        self.detector.half_precision = new_settings.half_precision
        self.detector.sahi_enabled = new_settings.sahi.enabled
        self.detector.sahi_slice_size = new_settings.sahi.slice_size
        self.detector.sahi_overlap_ratio = new_settings.sahi.overlap_ratio
        self.detector.sahi_merge_iou = new_settings.sahi.merge_iou_threshold
        self.detector.sahi_interval = new_settings.sahi.slice_every_n_frames
        self.tracker.conf = new_settings.vehicle_conf
        self.tracker.imgsz = new_settings.imgsz
        self.tracker.half_precision = new_settings.half_precision
        self.tracker.with_reid = new_settings.with_reid

        self.persistence_frames = seconds_to_frames(new_settings.persistence_seconds, self.fps)
        self.confirm_hits = seconds_to_frames(new_settings.confirm_seconds, self.fps)
        self.tentative_grace = seconds_to_frames(new_settings.tentative_grace_seconds, self.fps)
        self.confirm_window = max(self.confirm_hits + 3, 8)
        self.confirm_window_seconds = max(
            new_settings.confirm_seconds + new_settings.tentative_grace_seconds,
            new_settings.confirm_seconds * 1.5,
        )

        self.persistence_mgr.persistence_frames = self.persistence_frames
        self.persistence_mgr.confirm_hits = self.confirm_hits
        self.persistence_mgr.confirm_window = self.confirm_window
        self.persistence_mgr.tentative_grace = self.tentative_grace
        self.persistence_mgr.confirm_seconds = new_settings.confirm_seconds
        self.persistence_mgr.confirm_window_seconds = self.confirm_window_seconds
        self.persistence_mgr.persistence_seconds = new_settings.persistence_seconds
        self.persistence_mgr.tentative_grace_seconds = new_settings.tentative_grace_seconds
        self.persistence_mgr.iou_match_threshold = new_settings.iou_threshold
        self.collision_detector.deceleration_threshold = new_settings.deceleration_threshold_px
        self.collision_detector.deceleration_threshold_kmh = new_settings.deceleration_threshold_kmh

        kg = new_settings.kinematic_gate
        self.collision_detector.kinematic_gate_enabled = kg.enabled
        self.collision_detector.kinematic_gate_mode = kg.mode
        self.collision_detector.min_ttc_before_contact_s = kg.min_ttc_before_contact_s
        self.collision_detector.min_decel_mps2 = kg.min_decel_mps2
        self.collision_detector.min_relative_speed_drop_mps = kg.min_relative_speed_drop_mps
        self.collision_detector.lookback_window_s = kg.lookback_window_s
        self.collision_detector.stationary_speed_mps = kg.stationary_speed_mps

    def is_in_ignore_region(self, bbox: List[float], frame_w: int = 1280, frame_h: int = 720) -> bool:
        if not self.ignore_region or len(self.ignore_region) < 3:
            return False
        cx = (bbox[0] + bbox[2]) / 2.0
        cy = (bbox[1] + bbox[3]) / 2.0

        # Support both normalized coordinates [0..1] and absolute pixel coordinates
        is_normalized = all(0.0 <= float(p[0]) <= 1.0 and 0.0 <= float(p[1]) <= 1.0 for p in self.ignore_region)
        if is_normalized:
            poly_pts = [[float(p[0]) * frame_w, float(p[1]) * frame_h] for p in self.ignore_region]
        else:
            poly_pts = self.ignore_region

        poly = np.array(poly_pts, dtype=np.int32)
        dist = cv2.pointPolygonTest(poly, (cx, cy), False)
        return dist >= 0

    def process(
        self,
        frame: np.ndarray,
        timestamp_ms: Optional[int] = None,
        frame_idx: int = 0,
        current_fps: Optional[float] = None,
        video_time_s: Optional[float] = None,
        encode_preview: bool = True,
    ) -> Tuple[bytes, TelemetryMessage, np.ndarray]:
        t0 = time.time()
        has_source_timestamp = timestamp_ms is not None
        if timestamp_ms is None:
            timestamp_ms = int(time.time() * 1000)
        if video_time_s is None:
            video_time_s = (
                timestamp_ms / 1000.0
                if has_source_timestamp
                else frame_idx / self.fps
            )

        effective_fps = current_fps or self.fps
        h, w = frame.shape[:2]

        if self.stream_kind == "snapshot":
            return self._process_single_frame_snapshot(
                frame=frame,
                timestamp_ms=timestamp_ms,
                frame_idx=frame_idx,
                effective_fps=effective_fps,
                encode_preview=encode_preview,
                t0=t0,
            )

        # 1. Track Vehicles with BoT-SORT & 2. Detect Accidents with Custom YOLO Detector
        # Guarded by _inference_lock to ensure thread-safe forward passes on CPU across concurrent streams
        with _inference_lock:
            t_v0 = time.time()
            tracked_vehicles = self.tracker.update(
                frame,
                fps=effective_fps,
                timestamp_s=video_time_s,
            )
            for v in tracked_vehicles:
                self.unique_vehicle_ids.add(v.track_id)
            t_vehicle = (time.time() - t_v0) * 1000

            t_a0 = time.time()
            try:
                run_accident_inference = frame_idx % self.settings.accident_inference_interval == 0
                proximity_threshold = self.settings.accident_min_vehicle_distance_px
                if run_accident_inference and proximity_threshold > 0:
                    centroids = [vehicle.centroid for vehicle in tracked_vehicles]
                    run_accident_inference = any(
                        float(np.hypot(a[0] - b[0], a[1] - b[1])) <= proximity_threshold
                        for index, a in enumerate(centroids)
                        for b in centroids[index + 1 :]
                    )
                raw_accidents = (
                    self.detector.detect_accidents(frame, frame_idx=frame_idx)
                    if run_accident_inference
                    else []
                )
            except TypeError:
                raw_accidents = self.detector.detect_accidents(frame)
            t_accident = (time.time() - t_a0) * 1000

        # 3. Collision Heuristic + Ignore Region Filter + Confirmation Logic
        t_l0 = time.time()
        if self.settings.use_collision_heuristic and self.stream_kind != "snapshot":
            collisions = self.collision_detector.detect(
                tracked_vehicles,
                fps=effective_fps,
                timestamp_s=video_time_s,
            )
        else:
            collisions = []

        # Filter out candidates whose centroid falls inside the ignore region polygon
        valid_raw = [acc for acc in raw_accidents if not self.is_in_ignore_region(acc["bbox"], frame_w=w, frame_h=h)]
        valid_col = [col for col in collisions if not self.is_in_ignore_region(col["bbox"], frame_w=w, frame_h=h)]

        # Tag origins
        detector_zone_candidates = set()
        heuristic_zone_candidates = set()

        all_candidates = valid_raw + valid_col

        # Optional Static-Wreck False-Alarm Filter
        static_cfg = getattr(self.settings, "static_filter", None)
        if static_cfg and getattr(static_cfg, "enabled", False):
            from src.kinematics import evaluate_candidate_motion
            filtered_candidates = []
            for cand in all_candidates:
                profile = evaluate_candidate_motion(
                    candidate_bbox=cand["bbox"],
                    tracked_vehicles=tracked_vehicles,
                    fps=effective_fps,
                    min_observed_s=getattr(static_cfg, "min_observed_s", 3.0),
                    max_speed_threshold_kmh=getattr(static_cfg, "max_speed_threshold", 3.0),
                    max_speed_threshold_px_s=getattr(static_cfg, "max_speed_threshold_px_s", 12.0),
                    require_no_prior_contact=getattr(static_cfg, "require_no_prior_contact", True),
                    calibrator=self.calibrator,
                )
                if profile.is_static:
                    if getattr(static_cfg, "mode", "suppress") == "suppress":
                        logger.info(f"Static-wreck candidate suppressed: {profile.reason}")
                        continue
                    else:  # flag_only mode
                        cand["static_filter"] = profile.to_dict()
                        cand["static_wreck_note"] = "possible static wreck"
                        filtered_candidates.append(cand)
                else:
                    cand["static_filter"] = profile.to_dict()
                    filtered_candidates.append(cand)
            all_candidates = filtered_candidates

        confirmed_accidents = self.persistence_mgr.update(
            all_candidates,
            timestamp_s=video_time_s,
        )

        # Update zone origins
        for z in confirmed_accidents:
            has_raw = any(
                abs(z.bbox[0] - r["bbox"][0]) < 30 and abs(z.bbox[1] - r["bbox"][1]) < 30
                for r in valid_raw
            )
            has_col = any(
                abs(z.bbox[0] - c["bbox"][0]) < 30 and abs(z.bbox[1] - c["bbox"][1]) < 30
                for c in valid_col
            )
            if has_raw and has_col:
                self.zone_origins[z.zone_id] = "both"
            elif has_col:
                self.zone_origins[z.zone_id] = "collision_heuristic"
            else:
                self.zone_origins[z.zone_id] = "detector"

        # State transition events
        current_confirmed_ids = {z.zone_id for z in confirmed_accidents}
        events: List[TelemetryEvent] = []

        newly_confirmed = current_confirmed_ids - self.previous_confirmed_zone_ids
        for zid in sorted(newly_confirmed):
            target_zone = next((z for z in confirmed_accidents if z.zone_id == zid), None)
            bbox_coords = tuple(float(c) for c in target_zone.bbox) if target_zone else None
            origin_label = self.zone_origins.get(zid, "detector")
            if (
                bbox_coords is not None
                and (
                    self.stream_kind == "looping_clip"
                    or self.feed_kind == "looping_clip"
                    or self._dedupe_loop_incidents
                )
            ):
                cx = (bbox_coords[0] + bbox_coords[2]) / 2.0
                cy = (bbox_coords[1] + bbox_coords[3]) / 2.0
                dedupe_key = (self.clip_version, round(cx / 50.0), round(cy / 50.0), origin_label)
                if dedupe_key in self._seen_loop_incident_keys:
                    logger.info(
                        "Skipping duplicate confirmed alert on clip version %s for Zone #%s",
                        self.clip_version,
                        zid,
                    )
                    continue
                self._seen_loop_incident_keys.add(dedupe_key)
            details_suffix = " (possible static wreck)" if target_zone and getattr(target_zone, "static_filter", None) and target_zone.static_filter.get("is_static") else ""
            events.append(
                TelemetryEvent(
                    type="confirmed",
                    zone_id=zid,
                    frame_idx=frame_idx,
                    timestamp_ms=timestamp_ms,
                    camera_id=self.camera_id,
                    bbox=bbox_coords,
                    details=f"Accident confirmed in Zone #{zid} via {origin_label}{details_suffix}",
                )
            )

        newly_cleared = self.previous_confirmed_zone_ids - current_confirmed_ids
        for zid in sorted(newly_cleared):
            events.append(
                TelemetryEvent(
                    type="cleared",
                    zone_id=zid,
                    frame_idx=frame_idx,
                    timestamp_ms=timestamp_ms,
                    camera_id=self.camera_id,
                    details=f"Accident cleared in Zone #{zid}",
                )
            )

        self.previous_confirmed_zone_ids = current_confirmed_ids

        # Suppression of normal vehicle labels inside confirmed accident zones
        if confirmed_accidents:
            tracked_vehicles, confirmed_accidents = suppress_vehicles_in_accidents(
                vehicles=tracked_vehicles,
                accident_zones=confirmed_accidents,
                containment_threshold=self.settings.containment_threshold,
                iou_threshold=0.30,
            )
        t_logic = (time.time() - t_l0) * 1000

        # 4. Render Annotations
        t_r0 = time.time()
        dt = time.time() - t0
        proc_fps = 1.0 / dt if dt > 0 else effective_fps

        annotated_frame = self.visualizer.render(
            frame=frame,
            vehicles=tracked_vehicles,
            accident_zones=confirmed_accidents,
            fps=effective_fps,
            frame_idx=frame_idx,
        )

        # Draw ignore region hatch on annotated frame if configured
        if self.ignore_region and len(self.ignore_region) >= 3:
            is_normalized = all(0.0 <= float(p[0]) <= 1.0 and 0.0 <= float(p[1]) <= 1.0 for p in self.ignore_region)
            if is_normalized:
                pts = np.array([[int(p[0] * w), int(p[1] * h)] for p in self.ignore_region], np.int32).reshape((-1, 1, 2))
            else:
                pts = np.array(self.ignore_region, np.int32).reshape((-1, 1, 2))
            cv2.polylines(annotated_frame, [pts], isClosed=True, color=(100, 116, 139), thickness=2)

        # Save into rolling evidence buffer
        self.ring_buffer.append(frame_idx, timestamp_ms, annotated_frame)

        # Handle DB incident persistence & evidence on confirmation
        for ev in events:
            if ev.type == "confirmed":
                zid = ev.zone_id
                target_zone = next((z for z in confirmed_accidents if z.zone_id == zid), None)
                if target_zone:
                    inc_id = f"inc_{self.camera_id}_{zid}_{timestamp_ms}_{int(time.time())}"
                    self.active_incidents_by_zone[zid] = inc_id

                    from api.public_cameras import (
                        DEMO_ALERT_PREFIX,
                        external_alerts_policy,
                        external_evidence_storage_allowed,
                    )

                    cam_info = db.get_camera(self.camera_id)
                    cam_source = cam_info.get("source") if cam_info else None
                    cam_profile = cam_info.get("settings_profile") if cam_info else None
                    save_evidence = external_evidence_storage_allowed(
                        camera_id=self.camera_id,
                        source=cam_source,
                        settings_profile=cam_profile,
                        feed_kind=self.feed_kind,
                    )
                    allow_alerts, is_demo_alert = external_alerts_policy(
                        camera_id=self.camera_id,
                        source=cam_source,
                        settings_profile=cam_profile,
                        feed_kind=self.feed_kind,
                    )

                    # Save snapshot immediately (disabled by default for external feeds)
                    snap_path = self.ring_buffer.capture_snapshot(inc_id, annotated_frame) if save_evidence else None
                    clip_path = f"data/incidents/{inc_id}.mp4" if save_evidence else None

                    # Extract kinematic time series for involved tracks
                    from api.dossier import extract_track_time_series
                    is_cal = self.calibrator is not None and getattr(self.calibrator, "is_calibrated", False)
                    time_series_data = extract_track_time_series(
                        tracked_vehicles=tracked_vehicles,
                        involved_ids=list(target_zone.involved_vehicle_ids),
                        fps=current_fps,
                        is_calibrated=is_cal,
                    )

                    # Read configurable pre-roll and post-roll duration from config
                    pre_roll_s = 5.0
                    post_roll_s = 5.0
                    try:
                        from api.main import load_yaml_config
                        cfg = load_yaml_config() if os.path.exists("config.yaml") else {}
                        dossier_cfg = cfg.get("dossier", {})
                        pre_roll_s = float(dossier_cfg.get("pre_roll_seconds", 5.0))
                        post_roll_s = float(dossier_cfg.get("post_roll_seconds", 5.0))
                    except Exception:
                        pass

                    # Insert into DB
                    now_iso = datetime.now(timezone.utc).isoformat()
                    model_meta = {
                        "accident_model": "Custom accident detector (architecture unverified)",
                        "vehicle_model": "YOLO11n (models/yolo11n.pt)",
                        "tracker": "BoT-SORT",
                        "effective_analyzed_fps": round(effective_fps, 1),
                        "below_min_analyzed_fps": effective_fps < self.settings.min_analyzed_fps,
                    }
                    db.insert_incident(
                        incident_id=inc_id,
                        camera_id=self.camera_id,
                        session_id=self.session_id,
                        zone_id=zid,
                        origin=self.zone_origins.get(zid, "detector"),
                        confirmed_at=now_iso,
                        peak_conf=float(target_zone.conf),
                        bbox=[float(c) for c in target_zone.bbox],
                        involved_ids=list(target_zone.involved_vehicle_ids),
                        snapshot_path=snap_path,
                        clip_path=clip_path,
                        settings=self.settings.model_dump(),
                        model_info=model_meta,
                        kinematics=target_zone.kinematics,
                        time_series=time_series_data,
                        static_filter=getattr(target_zone, "static_filter", None),
                        feed_kind=self.feed_kind,
                    )

                    # Schedule clip capture only when evidence storage is allowed
                    if save_evidence:
                        self.ring_buffer.schedule_clip_capture(
                            incident_id=inc_id,
                            confirmed_frame_idx=frame_idx,
                            pre_roll_seconds=pre_roll_s,
                            post_roll_seconds=post_roll_s,
                        )

                    # Trigger asynchronous multi-channel notification alert when permitted
                    if allow_alerts:
                        try:
                            from api.notifications.models import AlertPayload
                            from api.notifications.dispatcher import get_dispatcher

                            involved_vs = [v for v in tracked_vehicles if v.track_id in target_zone.involved_vehicle_ids]
                            kmh_vals = [v.speed_kmh for v in involved_vs if getattr(v, "speed_kmh", None) is not None]
                            px_vals = [getattr(v, "speed_px_s", 0.0) for v in involved_vs if getattr(v, "speed_px_s", 0.0) > 0]
                            max_kmh = max(kmh_vals) if kmh_vals else None
                            max_px = max(px_vals) if px_vals else None

                            cam_name = cam_info.get("name", self.camera_id) if cam_info else self.camera_id
                            if is_demo_alert:
                                cam_name = f"{DEMO_ALERT_PREFIX} — {cam_name}"
                            sev = "CRITICAL" if len(target_zone.involved_vehicle_ids) >= 2 or (max_kmh and max_kmh > 40.0) else "HIGH"

                            # Check if PDF dossier should be attached to alerts (respecting disk policy)
                            pdf_attach_path = None
                            if save_evidence and dossier_cfg.get("attach_to_notifications", False):
                                try:
                                    from api import dossier
                                    d_data = dossier.assemble_dossier_data(inc_id)
                                    pdf_attach_path = os.path.join(dossier.INCIDENTS_DIR, f"{inc_id}_dossier.pdf")
                                    dossier.generate_dossier_pdf(d_data, out_path=pdf_attach_path)
                                except Exception as pdfe:
                                    logger.warning(f"Could not generate PDF attachment for notification: {pdfe}")

                            alert_payload = AlertPayload(
                                incident_id=inc_id,
                                camera_id=self.camera_id,
                                camera_name=cam_name,
                                timestamp_iso=now_iso,
                                zone_id=zid,
                                confidence=float(target_zone.conf),
                                vehicles_involved=list(target_zone.involved_vehicle_ids),
                                speed_kmh=max_kmh,
                                speed_px_s=max_px,
                                severity=sev,
                                incident_url=f"http://localhost:5173/incidents/{inc_id}",
                                snapshot_path=snap_path,
                                pdf_path=pdf_attach_path,
                                metadata={"external_feed": bool(is_demo_alert), "feed_label": DEMO_ALERT_PREFIX} if is_demo_alert else {},
                            )
                            get_dispatcher().dispatch_async(alert_payload)
                        except Exception as notif_err:
                            logger.error(f"Failed to enqueue incident notification for {inc_id}: {notif_err}")
                    else:
                        logger.info("Suppressing outbound notification alert for external feed camera '%s' (default off).", self.camera_id)

            elif ev.type == "cleared":
                zid = ev.zone_id
                inc_id = self.active_incidents_by_zone.pop(zid, None)
                if inc_id:
                    now_iso = datetime.now(timezone.utc).isoformat()
                    db.update_incident_cleared(inc_id, cleared_at=now_iso)

        preview_h, preview_w = h, w
        max_width = self.settings.preview_max_width
        if max_width > 0 and w > max_width:
            preview_h = max(1, round(h * max_width / w))
            preview_w = max_width
        jpeg_bytes = self.encode_preview(annotated_frame) if encode_preview else b""
        t_render = (time.time() - t_r0) * 1000

        # Build detailed TrackTelemetry (suppress unreliable speeds in snapshot mode)
        tracks_telemetry: List[TrackTelemetry] = []
        is_snapshot = self.stream_kind == "snapshot"
        for v in tracked_vehicles:
            trail_pts: List[Tuple[float, float]] = []
            if hasattr(v, "history") and v.history:
                trail_pts = [(float(pt[0]), float(pt[1])) for pt in v.history][-30:]

            speed_px = 0.0 if is_snapshot else float(getattr(v, "speed_px_s", 0.0))
            speed_kmh = (
                None
                if is_snapshot
                else (round(float(v.speed_kmh), 1) if getattr(v, "speed_kmh", None) is not None else None)
            )

            tracks_telemetry.append(
                TrackTelemetry(
                    track_id=v.track_id,
                    cls=getattr(v, "class_name", "vehicle"),
                    conf=float(v.conf),
                    bbox=(float(v.bbox[0]), float(v.bbox[1]), float(v.bbox[2]), float(v.bbox[3])),
                    speed_px_s=speed_px,
                    speed_kmh=speed_kmh,
                    suppressed=bool(getattr(v, "is_suppressed", False)),
                    trail=trail_pts,
                )
            )

        # Build ZoneTelemetry across all tracking zones (ACTIVE, MAINTAINED, and TENTATIVE)
        all_zones = self.persistence_mgr.all_zones()
        zone_telemetry = [
            ZoneTelemetry(
                zone_id=z.zone_id,
                status=z.status,
                conf=float(z.conf),
                bbox=(float(z.bbox[0]), float(z.bbox[1]), float(z.bbox[2]), float(z.bbox[3])),
                involved_vehicle_ids=list(z.involved_vehicle_ids),
                speed_loss_pct=getattr(z, "speed_loss_pct", None),
                first_seen_frame=getattr(z, "first_seen_frame", frame_idx),
                confirmed_at_ms=timestamp_ms if z.status in ("ACTIVE", "MAINTAINED") else None,
                origin=self.zone_origins.get(z.zone_id, "detector"),
            )
            for z in all_zones
        ]

        total_ms = t_vehicle + t_accident + t_logic + t_render
        inference_breakdown = InferenceBreakdown(
            accident=round(t_accident, 1),
            vehicle=round(t_vehicle, 1),
            tracking=round(t_vehicle * 0.25, 1),  # tracking portion of vehicle loop
            logic=round(t_logic, 1),
            render=round(t_render, 1),
            total=round(total_ms, 1),
        )

        telemetry = TelemetryMessage(
            frame_idx=frame_idx,
            total_frames=self.total_frames,
            fps=round(effective_fps, 1),
            timestamp_ms=timestamp_ms,
            camera_id=self.camera_id,
            frame_size=FrameSize(w=preview_w, h=preview_h),
            vehicles_in_frame=len(tracked_vehicles),
            vehicles_total_unique=len(self.unique_vehicle_ids),
            confirmed_accidents=len(confirmed_accidents),
            dropped_frames=self.dropped_frames,
            inference_ms=inference_breakdown,
            tracks=tracks_telemetry,
            zones=zone_telemetry,
            events=events,
            finished=False,
            stream_kind=self.stream_kind,
            is_calibrated=bool(self.calibrator and getattr(self.calibrator, "is_calibrated", False)),
        )

        return jpeg_bytes, telemetry, annotated_frame

    def encode_preview(self, frame: np.ndarray) -> bytes:
        preview_frame = frame
        max_width = self.settings.preview_max_width
        height, width = frame.shape[:2]
        if max_width > 0 and width > max_width:
            preview_height = max(1, round(height * max_width / width))
            preview_frame = cv2.resize(
                frame,
                (max_width, preview_height),
                interpolation=cv2.INTER_AREA,
            )
        ret, jpeg_buffer = cv2.imencode(
            ".jpg",
            preview_frame,
            [cv2.IMWRITE_JPEG_QUALITY, self.settings.preview_jpeg_quality],
        )
        if not ret:
            raise RuntimeError("Failed to encode preview frame as JPEG")
        return jpeg_buffer.tobytes()

    def _process_single_frame_snapshot(
        self,
        frame: np.ndarray,
        timestamp_ms: int,
        frame_idx: int,
        effective_fps: float,
        encode_preview: bool,
        t0: float,
    ) -> Tuple[bytes, TelemetryMessage, np.ndarray]:
        """Run single-frame detection only for snapshot feeds (no tracker, kinematics, or confirmation)."""
        h, w = frame.shape[:2]
        with _inference_lock:
            t_v0 = time.time()
            vehicle_dets: List[Dict[str, Any]] = []
            if hasattr(self.detector, "detect_vehicles"):
                try:
                    vehicle_dets = self.detector.detect_vehicles(frame)
                except Exception:
                    vehicle_dets = []
            t_vehicle = (time.time() - t_v0) * 1000

            t_a0 = time.time()
            try:
                raw_accidents = self.detector.detect_accidents(frame, frame_idx=frame_idx)
            except TypeError:
                raw_accidents = self.detector.detect_accidents(frame)
            t_accident = (time.time() - t_a0) * 1000

        valid_raw = [
            acc for acc in raw_accidents if not self.is_in_ignore_region(acc["bbox"], frame_w=w, frame_h=h)
        ]

        t_r0 = time.time()
        annotated_frame = frame.copy()
        for vd in vehicle_dets:
            x1, y1, x2, y2 = map(int, vd["bbox"])
            cv2.rectangle(annotated_frame, (x1, y1), (x2, y2), (230, 160, 50), 2)
            self.visualizer.draw_label(
                annotated_frame,
                f"{vd.get('class_name', 'vehicle')} {vd.get('conf', 0.0):.2f}",
                (x1, max(18, y1)),
                (230, 160, 50),
            )
        zone_telemetry: List[ZoneTelemetry] = []
        for idx, acc in enumerate(valid_raw, start=1):
            x1, y1, x2, y2 = map(int, acc["bbox"])
            cv2.rectangle(annotated_frame, (x1, y1), (x2, y2), (0, 140, 255), 2)
            self.visualizer.draw_label(
                annotated_frame,
                f"Single-Frame Detection {acc['conf']:.2f}",
                (x1, max(18, y1)),
                (0, 140, 255),
            )
            zone_telemetry.append(
                ZoneTelemetry(
                    zone_id=idx,
                    status="TENTATIVE",
                    conf=float(acc["conf"]),
                    bbox=(
                        float(acc["bbox"][0]),
                        float(acc["bbox"][1]),
                        float(acc["bbox"][2]),
                        float(acc["bbox"][3]),
                    ),
                    involved_vehicle_ids=[],
                    first_seen_frame=frame_idx,
                    origin="detector",
                )
            )
        self.visualizer.draw_label(
            annotated_frame,
            "SNAPSHOT MODE - SINGLE-FRAME DETECTIONS ONLY",
            (12, 28),
            (30, 30, 30),
        )
        t_render = (time.time() - t_r0) * 1000

        preview_h, preview_w = h, w
        max_width = self.settings.preview_max_width
        if max_width > 0 and w > max_width:
            preview_h = max(1, round(h * max_width / w))
            preview_w = max_width
        jpeg_bytes = self.encode_preview(annotated_frame) if encode_preview else b""

        telemetry = TelemetryMessage(
            frame_idx=frame_idx,
            total_frames=self.total_frames,
            fps=round(effective_fps, 2),
            timestamp_ms=timestamp_ms,
            camera_id=self.camera_id,
            frame_size=FrameSize(w=preview_w, h=preview_h),
            vehicles_in_frame=len(vehicle_dets),
            vehicles_total_unique=0,
            confirmed_accidents=0,
            dropped_frames=self.dropped_frames,
            inference_ms=InferenceBreakdown(
                accident=round(t_accident, 1),
                vehicle=round(t_vehicle, 1),
                tracking=0.0,
                logic=0.0,
                render=round(t_render, 1),
                total=round(t_vehicle + t_accident + t_render, 1),
            ),
            tracks=[],
            zones=zone_telemetry,
            events=[],
            finished=False,
            stream_kind="snapshot",
            is_calibrated=bool(self.calibrator and getattr(self.calibrator, "is_calibrated", False)),
        )
        return jpeg_bytes, telemetry, annotated_frame
