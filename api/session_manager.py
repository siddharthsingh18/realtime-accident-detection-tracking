import os
os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = "threads;1"
import hashlib
import uuid
import logging
import threading
import random
import time
import urllib.error
import urllib.request
from typing import Dict, Optional, List
import cv2
import numpy as np
from fastapi import HTTPException

from src import resolve_fps
from api.models import PipelineSettings, SessionSystemInfo
from api.processor import FrameProcessor
from api.public_cameras import (
    get_snapshot_poll_interval_s,
    is_snapshot_url,
    open_safe_url,
    redact_url,
)
from api import db

logger = logging.getLogger("TrafficMonitor.API.Sessions")

MAX_CONCURRENT_SESSIONS = 4


def frames_to_skip(elapsed_seconds: float, source_fps: float, next_frame_idx: int) -> int:
    """Return how many source frames to discard to keep playback on wall-clock time."""
    target_frame_idx = max(0, int(elapsed_seconds * source_fps))
    return max(0, target_frame_idx - next_frame_idx)


class SessionState:
    def __init__(
        self,
        session_id: str,
        source: str,
        camera_id: str = "cam_01",
        source_path: Optional[str] = None,
        temp_file_path: Optional[str] = None,
        settings: Optional[PipelineSettings] = None,
    ):
        self.session_id = session_id
        self.source = source
        self.camera_id = camera_id
        self.source_path = source_path
        self.temp_file_path = temp_file_path
        self.settings = settings or PipelineSettings()
        self.output_path = (
            os.path.abspath(
                os.path.join(
                    os.path.dirname(__file__),
                    "..",
                    "data",
                    "processed",
                    f"{session_id}.mp4",
                )
            )
            if source == "upload"
            else None
        )
        self.output_writer: Optional[cv2.VideoWriter] = None

        self.cap: Optional[cv2.VideoCapture] = None
        self.fps: float = 30.0
        self.current_fps: float = 30.0
        self.total_frames: Optional[int] = None
        self.processor: Optional[FrameProcessor] = None

        self.status: str = "connecting"
        self.is_paused: bool = False
        self.is_stopped: bool = False
        self.queue_depth: int = 0
        self.dropped_frames: int = 0
        self.health_state: str = "connecting"
        self.reconnect_attempt: int = 0
        self.last_inference_ms: float = 0.0
        self.is_snapshot_stream: bool = False
        self.stream_kind: str = "live" if source == "webcam" else "file"
        self._snapshot_etag: Optional[str] = None
        self._snapshot_cached_frame: Optional[np.ndarray] = None
        self._snapshot_last_fetch_s: float = 0.0
        self._snapshot_poll_interval_s: float = 5.0
        self._clip_first_frame_hash: Optional[str] = None
        self._need_loop_reset_check: bool = False
        self.lock = threading.Lock()

        # Load camera ignore region if configured
        ignore_region = []
        cam_data = db.get_camera(self.camera_id)
        if cam_data and cam_data.get("ignore_region"):
            ignore_region = cam_data["ignore_region"]

        if self.source in ("sample1", "sample2", "upload", "rtsp", "stream") and self.source_path:
            self._init_capture(ignore_region)

    def _is_live_stream(self) -> bool:
        return self.source in ("rtsp", "stream")

    @staticmethod
    def _fingerprint_frame(frame: np.ndarray) -> str:
        small = cv2.resize(frame, (32, 18), interpolation=cv2.INTER_AREA)
        return hashlib.sha256(small.tobytes()).hexdigest()

    def _fetch_snapshot_frame(self):
        if not self.source_path:
            return False, None
        now = time.monotonic()
        poll_interval = getattr(self, "_snapshot_poll_interval_s", 5.0)
        cached = getattr(self, "_snapshot_cached_frame", None)
        last_fetch = getattr(self, "_snapshot_last_fetch_s", 0.0)
        if cached is not None and (now - last_fetch) < poll_interval:
            return True, cached.copy()

        headers: Dict[str, str] = {}
        etag = getattr(self, "_snapshot_etag", None)
        if etag:
            headers["If-None-Match"] = etag

        timeout_s = float(os.environ.get("STREAM_SNAPSHOT_TIMEOUT_S", "8.0"))
        try:
            with open_safe_url(self.source_path, timeout=timeout_s, headers=headers) as resp:
                raw = resp.read()
                resp_headers = getattr(resp, "headers", None)
                if resp_headers is not None:
                    new_etag = resp_headers.get("ETag")
                    if new_etag:
                        self._snapshot_etag = new_etag
        except urllib.error.HTTPError as exc:
            if exc.code == 304 and cached is not None:
                self._snapshot_last_fetch_s = now
                return True, cached.copy()
            raise

        arr = np.frombuffer(raw, dtype=np.uint8)
        frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if frame is None:
            return False, None
        self._snapshot_cached_frame = frame
        self._snapshot_last_fetch_s = now
        return True, frame.copy()

    def _init_capture(self, ignore_region: Optional[List[List[float]]] = None):
        if not self.source_path:
            raise FileNotFoundError("Video source path is empty")
        if not self._is_live_stream() and not os.path.exists(self.source_path):
            raise FileNotFoundError(f"Video file not found at: {self.source_path}")

        if self.source == "stream" and is_snapshot_url(self.source_path):
            self.is_snapshot_stream = True
            self.stream_kind = "snapshot"
            self._snapshot_poll_interval_s = get_snapshot_poll_interval_s(self.source_path)
            ok, _frame = self._fetch_snapshot_frame()
            if not ok:
                raise RuntimeError(f"Could not fetch camera snapshot: {redact_url(self.source_path)}")
            self.fps = max(0.01, 1.0 / self._snapshot_poll_interval_s)
            self.total_frames = None
        elif self._is_live_stream():
            self.cap = cv2.VideoCapture(self.source_path, cv2.CAP_FFMPEG)
            open_timeout_ms = int(os.environ.get("RTSP_OPEN_TIMEOUT_MS", "10000"))
            read_timeout_ms = int(os.environ.get("RTSP_READ_TIMEOUT_MS", "10000"))
            if hasattr(cv2, "CAP_PROP_OPEN_TIMEOUT_MSEC"):
                self.cap.set(cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, open_timeout_ms)
            if hasattr(cv2, "CAP_PROP_READ_TIMEOUT_MSEC"):
                self.cap.set(cv2.CAP_PROP_READ_TIMEOUT_MSEC, read_timeout_ms)
            if not self.cap.isOpened():
                raise RuntimeError(f"Could not open stream: {redact_url(self.source_path)}")
            raw_fps = self.cap.get(cv2.CAP_PROP_FPS)
            self.fps = resolve_fps(raw_fps)
            self.total_frames = None
            frame_count = int(self.cap.get(cv2.CAP_PROP_FRAME_COUNT))
            path_lower = self.source_path.lower().split("?")[0]
            if frame_count > 0 or path_lower.endswith((".mp4", ".mov", ".avi", ".mkv")):
                self.stream_kind = "looping_clip"
            else:
                self.stream_kind = "live"
        else:
            self.cap = cv2.VideoCapture(self.source_path)
            if not self.cap.isOpened():
                raise RuntimeError(f"Could not open video file: {self.source_path}")
            raw_fps = self.cap.get(cv2.CAP_PROP_FPS)
            self.fps = resolve_fps(raw_fps)
            total = int(self.cap.get(cv2.CAP_PROP_FRAME_COUNT))
            self.total_frames = total if total > 0 else None
            self.stream_kind = "file"

        self.processor = FrameProcessor(
            settings=self.settings,
            fps=self.fps,
            total_frames=self.total_frames,
            camera_id=self.camera_id,
            session_id=self.session_id,
            ignore_region=ignore_region,
            stream_kind=self.stream_kind,
        )
        if self._is_live_stream():
            self.health_state = "connected"
            self.status = "running"
            self.reconnect_attempt = 0

    def next_reconnect_delay(self) -> float:
        base = min(30.0, 0.5 * (2 ** min(self.reconnect_attempt, 6)))
        jitter = random.uniform(0.0, 0.25 * base)
        return base + jitter

    def reconnect_rtsp(self) -> bool:
        if not self._is_live_stream() or not self.source_path:
            return False
        self.reconnect_attempt += 1
        self.health_state = "reconnecting" if self.reconnect_attempt < 5 else "offline"
        self.status = self.health_state
        time.sleep(self.next_reconnect_delay())
        if self.is_stopped:
            return False
        try:
            if getattr(self, "is_snapshot_stream", False):
                ok, _frame = self._fetch_snapshot_frame()
                if ok:
                    self.health_state = "connected"
                    self.status = "running"
                    self.reconnect_attempt = 0
                    return True
            else:
                if self.cap is not None:
                    self.cap.release()
                self.cap = cv2.VideoCapture(self.source_path, cv2.CAP_FFMPEG)
                if hasattr(cv2, "CAP_PROP_OPEN_TIMEOUT_MSEC"):
                    self.cap.set(cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, int(os.environ.get("RTSP_OPEN_TIMEOUT_MS", "10000")))
                if hasattr(cv2, "CAP_PROP_READ_TIMEOUT_MSEC"):
                    self.cap.set(cv2.CAP_PROP_READ_TIMEOUT_MSEC, int(os.environ.get("RTSP_READ_TIMEOUT_MS", "10000")))
                if self.cap.isOpened():
                    self.health_state = "connected"
                    self.status = "running"
                    self.reconnect_attempt = 0
                    if getattr(self, "stream_kind", "") == "looping_clip":
                        self._need_loop_reset_check = True
                    return True
        except Exception as e:
            logger.warning("Stream reconnect failed for session %s: %s", self.session_id, type(e).__name__)
        self.health_state = "offline"
        self.status = "offline"
        return False

    def init_webcam_processor(self, estimated_fps: float = 15.0):
        self.fps = estimated_fps
        ignore_region = []
        cam_data = db.get_camera(self.camera_id)
        if cam_data and cam_data.get("ignore_region"):
            ignore_region = cam_data["ignore_region"]

        self.processor = FrameProcessor(
            settings=self.settings,
            fps=self.fps,
            total_frames=None,
            camera_id=self.camera_id,
            session_id=self.session_id,
            ignore_region=ignore_region,
        )

    def read_frame(self):
        with self.lock:
            if self.is_stopped:
                return False, None
            if getattr(self, "is_snapshot_stream", False):
                try:
                    ok, frame = self._fetch_snapshot_frame()
                    if ok:
                        self.health_state = "connected"
                        self.status = "running"
                        self.reconnect_attempt = 0
                        return True, frame
                except Exception as e:
                    logger.warning("Snapshot fetch failed for session %s: %s", self.session_id, type(e).__name__)
                self.health_state = "reconnecting"
                self.status = "reconnecting"
                if self.reconnect_rtsp():
                    try:
                        return self._fetch_snapshot_frame()
                    except Exception:
                        pass
                return False, None

            if self.cap is None or not self.cap.isOpened():
                if self._is_live_stream() and not self.is_stopped:
                    self.reconnect_rtsp()
                return False, None
            try:
                ret, frame = self.cap.read()
                if not ret and self._is_live_stream():
                    self.health_state = "reconnecting"
                    self.status = "reconnecting"
                    if self.reconnect_rtsp():
                        ret, frame = self.cap.read()
                if ret and frame is not None and getattr(self, "stream_kind", "") == "looping_clip":
                    pos_frames = None
                    pos_msec = None
                    try:
                        raw_pf = self.cap.get(cv2.CAP_PROP_POS_FRAMES)
                        if raw_pf is not None and raw_pf >= 0:
                            pos_frames = float(raw_pf)
                        raw_pm = self.cap.get(cv2.CAP_PROP_POS_MSEC)
                        if raw_pm is not None and raw_pm >= 0:
                            pos_msec = float(raw_pm)
                    except Exception:
                        pass

                    prev_pos_frames = getattr(self, "_last_pos_frames", None)
                    prev_pos_msec = getattr(self, "_last_pos_msec", None)
                    pos_wrapped = (
                        (
                            prev_pos_frames is not None
                            and prev_pos_frames > 1.0
                            and pos_frames is not None
                            and pos_frames + 1.0 < prev_pos_frames
                        )
                        or (
                            prev_pos_msec is not None
                            and prev_pos_msec > 500.0
                            and pos_msec is not None
                            and pos_msec + 250.0 < prev_pos_msec
                        )
                    )
                    if pos_frames is not None:
                        self._last_pos_frames = pos_frames
                    if pos_msec is not None:
                        self._last_pos_msec = pos_msec

                    frame_hash = self._fingerprint_frame(frame)
                    clip_ver = f"v_{frame_hash[:16]}"
                    prev_hash = getattr(self, "_clip_first_frame_hash", None)
                    if prev_hash is None:
                        self._clip_first_frame_hash = frame_hash
                        proc = getattr(self, "processor", None)
                        if proc is not None and hasattr(proc, "clip_version"):
                            proc.clip_version = clip_ver
                    elif getattr(self, "_need_loop_reset_check", False) or pos_wrapped:
                        self._need_loop_reset_check = False
                        is_identical = frame_hash == prev_hash
                        self._clip_first_frame_hash = frame_hash
                        proc = getattr(self, "processor", None)
                        if proc is not None and hasattr(proc, "reset_loop_state"):
                            proc.reset_loop_state(
                                is_identical_loop=is_identical,
                                clip_version=clip_ver,
                            )
                return ret, frame
            except Exception as e:
                logger.warning(f"Error reading frame for session {self.session_id}: {e}")
                return False, None

    def skip_frames(self, count: int) -> int:
        """Advance the capture without running inference on overdue frames."""
        with self.lock:
            if self.is_stopped or self.cap is None or not self.cap.isOpened():
                return 0
            skipped = 0
            for _ in range(max(0, count)):
                if not self.cap.grab():
                    break
                skipped += 1
            return skipped

    def write_output_frame(self, frame):
        if self.output_path is None:
            return
        height, width = frame.shape[:2]
        if self.output_writer is None:
            os.makedirs(os.path.dirname(self.output_path), exist_ok=True)
            writer = cv2.VideoWriter(
                self.output_path,
                cv2.VideoWriter_fourcc(*"mp4v"),
                self.fps,
                (width, height),
            )
            if not writer.isOpened():
                writer.release()
                raise OSError(f"Could not create annotated output video: {self.output_path}")
            self.output_writer = writer
        self.output_writer.write(frame)

    def cleanup(self):
        self.is_stopped = True
        self.status = "finished"
        if self.output_writer is not None:
            self.output_writer.release()
            self.output_writer = None
        with self.lock:
            if self.cap is not None:
                try:
                    self.cap.release()
                except Exception as e:
                    logger.warning(f"Error releasing video capture for session {self.session_id}: {e}")
                self.cap = None

        if self.temp_file_path and os.path.exists(self.temp_file_path):
            try:
                os.remove(self.temp_file_path)
                logger.info(f"Cleaned up temporary upload file: {self.temp_file_path}")
            except Exception as e:
                logger.warning(f"Error deleting temporary file {self.temp_file_path}: {e}")
            self.temp_file_path = None


class SessionManager:
    def __init__(self):
        self.sessions: Dict[str, SessionState] = {}

    def create_session(
        self,
        source: str,
        camera_id: str = "cam_01",
        source_path: Optional[str] = None,
        temp_file_path: Optional[str] = None,
        settings: Optional[PipelineSettings] = None,
    ) -> SessionState:
        # If there is already a session for this camera_id, clean it up and replace it
        existing_for_cam = [s for s in list(self.sessions.values()) if s.camera_id == camera_id]
        for old_s in existing_for_cam:
            self.remove_session(old_s.session_id)

        # Clean up any sessions that have finished or stopped
        finished_ids = [sid for sid, s in list(self.sessions.items()) if s.is_stopped or s.status == "finished"]
        for fid in finished_ids:
            self.remove_session(fid)

        # Enforce maximum concurrent session cap for active sessions
        if len(self.sessions) >= MAX_CONCURRENT_SESSIONS:
            logger.warning(f"Session request rejected: max {MAX_CONCURRENT_SESSIONS} concurrent sessions reached.")
            raise HTTPException(
                status_code=409,
                detail=f"Hardware capacity reached: maximum of {MAX_CONCURRENT_SESSIONS} concurrent camera sessions supported. Running a 5th session would introduce inference contention and frame drops."
            )

        session_id = str(uuid.uuid4())
        session = SessionState(
            session_id=session_id,
            source=source,
            camera_id=camera_id,
            source_path=source_path,
            temp_file_path=temp_file_path,
            settings=settings,
        )
        self.sessions[session_id] = session
        logger.info(f"Created session {session_id} for camera '{camera_id}' ({len(self.sessions)}/{MAX_CONCURRENT_SESSIONS} active)")
        return session

    def get_session(self, session_id: str) -> Optional[SessionState]:
        return self.sessions.get(session_id)

    def remove_session(self, session_id: str):
        session = self.sessions.pop(session_id, None)
        if session:
            session.cleanup()
            logger.info(f"Removed session {session_id} ({len(self.sessions)}/{MAX_CONCURRENT_SESSIONS} active)")

    def get_system_status(self, device: str = "auto") -> Dict:
        active_count = len(self.sessions)
        session_infos = [
            SessionSystemInfo(
                session_id=s.session_id,
                camera_id=s.camera_id,
                source=s.source,
                status=s.status,
                health_state=s.health_state,
                fps=round(s.current_fps, 1),
                dropped_frames=s.dropped_frames,
                queue_depth=s.queue_depth,
            )
            for s in self.sessions.values()
        ]
        warning = None
        if active_count >= 3:
            warning = f"High pipeline concurrency ({active_count}/4 active sessions). GPU/CPU memory bandwidth shared across parallel detectors."

        return {
            "active_sessions": active_count,
            "max_concurrent_sessions": MAX_CONCURRENT_SESSIONS,
            "device": device,
            "sessions": session_infos,
            "hardware_contention_warning": warning,
        }


session_manager = SessionManager()
