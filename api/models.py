from typing import List, Optional, Literal, Dict, Any, Tuple
from pydantic import BaseModel, Field


class ModelInfo(BaseModel):
    file: str
    arch: str
    classes: Optional[Dict[str, str]] = None


class HealthResponse(BaseModel):
    status: str = "ok"
    device: str
    models: Dict[str, Any]


class SahiSettings(BaseModel):
    enabled: bool = Field(False, description="Enable Sliced Aided Hyper Inference (SAHI)")
    slice_size: int = Field(640, description="Slice width/height in pixels")
    overlap_ratio: float = Field(0.20, ge=0.0, le=0.5, description="Overlap ratio between slices")
    merge_iou_threshold: float = Field(0.50, ge=0.1, le=0.9, description="IoU threshold for NMS merging")
    slice_every_n_frames: int = Field(3, ge=1, le=10, description="Perform SAHI every Nth frame")


class KinematicGateSettings(BaseModel):
    enabled: bool = Field(False, description="Enable ground-plane TTC and deceleration gating (default false)")
    mode: Literal["require", "boost"] = Field("require", description="Gate mode: require (blocks false alarms) or boost (raises confidence)")
    min_ttc_before_contact_s: float = Field(2.0, ge=0.1, le=10.0, description="Max TTC in seconds before contact (placeholder)")
    min_decel_mps2: float = Field(4.0, ge=0.5, le=30.0, description="Minimum peak deceleration in m/s^2 (placeholder)")
    min_relative_speed_drop_mps: float = Field(3.0, ge=0.5, le=30.0, description="Minimum relative speed drop in m/s (placeholder)")
    lookback_window_s: float = Field(1.0, ge=0.2, le=5.0, description="Kinematic history lookback window in seconds")
    stationary_speed_mps: float = Field(1.2, ge=0.1, le=5.0, description="Speed threshold to classify vehicle as stationary (placeholder)")


class StaticFilterSettings(BaseModel):
    enabled: bool = Field(False, description="Enable static-wreck / parked vehicle false-alarm filter (default false)")
    mode: Literal["suppress", "flag_only"] = Field("suppress", description="Filter mode: suppress or flag_only")
    min_observed_s: float = Field(3.0, ge=0.5, le=30.0, description="Minimum track observation time in seconds")
    max_speed_threshold: float = Field(3.0, ge=0.1, le=50.0, description="Speed threshold in km/h for calibrated cameras")
    max_speed_threshold_px_s: float = Field(12.0, ge=1.0, le=100.0, description="Speed threshold in px/s for uncalibrated cameras")
    require_no_prior_contact: bool = Field(True, description="Require no prior contact or overlap with other tracks to suppress")


class PipelineSettings(BaseModel):
    accident_conf: float = Field(0.40, ge=0.05, le=0.95, description="Accident detection confidence cutoff")
    vehicle_conf: float = Field(0.35, ge=0.05, le=0.95, description="Vehicle detection confidence cutoff")
    containment_threshold: float = Field(0.50, ge=0.10, le=1.00, description="Spatial containment ratio for suppression")
    iou_threshold: float = Field(0.30, ge=0.05, le=0.95, description="IoU threshold for accident matching")
    persistence_seconds: float = Field(0.50, ge=0.02, le=5.00, description="Seconds to maintain accident zone across loss")
    confirm_seconds: float = Field(0.17, ge=0.02, le=5.00, description="Seconds of sustained hits required to confirm zone")
    tentative_grace_seconds: float = Field(0.07, ge=0.02, le=5.00, description="Seconds before dropping unconfirmed tentative zone")
    use_collision_heuristic: bool = Field(True, description="Enable kinematic collision detection heuristic")
    device: Literal["auto", "cpu", "mps", "cuda"] = Field("auto", description="Compute device")
    inference_backend: Literal["pytorch", "onnx"] = Field("pytorch", description="Inference runtime backend: pytorch or onnx")
    imgsz: int = Field(640, description="Inference image resolution (e.g. 640, 960, 1280)")
    half_precision: bool = Field(False, description="Use half precision on supported MPS/PyTorch models")
    accident_inference_interval: int = Field(1, ge=1, le=120, description="Run accident inference every N input frames")
    accident_min_vehicle_distance_px: float = Field(0.0, ge=0.0, le=4096.0, description="Run accident inference only when a vehicle pair is within this pixel distance; zero disables the gate")
    preview_jpeg_quality: int = Field(80, ge=1, le=100, description="Preview JPEG quality")
    preview_max_width: int = Field(0, ge=0, le=4096, description="Maximum preview width; zero preserves source resolution")
    async_preview_queue: bool = Field(False, description="Encode and send previews through a bounded latest-frame queue")
    min_analyzed_fps: float = Field(8.0, ge=0.1, le=120.0, description="Warn when effective analyzed FPS falls below this value")
    sahi: SahiSettings = Field(default_factory=SahiSettings, description="SAHI sliced inference settings")
    with_reid: bool = Field(False, description="Enable BoT-SORT ReID appearance embeddings")
    deceleration_threshold_kmh: float = Field(35.0, ge=5.0, le=150.0, description="Deceleration drop threshold in km/h for calibrated cameras")
    deceleration_threshold_px: float = Field(120.0, ge=10.0, le=500.0, description="Deceleration drop threshold in px/s for uncalibrated cameras")
    save_output: bool = Field(False, description="Persist video output to disk")
    kinematic_gate: KinematicGateSettings = Field(default_factory=KinematicGateSettings, description="Kinematic false-alarm gating settings")
    static_filter: StaticFilterSettings = Field(default_factory=StaticFilterSettings, description="Static-wreck false-alarm filter settings")


class SettingsValidateRequest(BaseModel):
    settings: PipelineSettings


class SettingsValidateResponse(BaseModel):
    valid: bool
    settings: PipelineSettings
    message: Optional[str] = None


class SessionCreateRequest(BaseModel):
    source: Literal["upload", "sample1", "sample2", "webcam", "rtsp", "stream"]
    camera_id: Optional[str] = "cam_01"
    settings: Optional[PipelineSettings] = None


class SessionCreateResponse(BaseModel):
    session_id: str
    source: str
    camera_id: str = "cam_01"
    total_frames: Optional[int] = None
    fps: float
    stream_kind: Literal["file", "live", "looping_clip", "snapshot"] = "file"
    message: str
    output_url: Optional[str] = None


class TrackTelemetry(BaseModel):
    track_id: int
    cls: str
    conf: float
    bbox: Tuple[float, float, float, float]
    speed_px_s: float = 0.0
    speed_kmh: Optional[float] = None
    suppressed: bool = False
    trail: List[Tuple[float, float]] = Field(default_factory=list)


class FrameSize(BaseModel):
    w: int
    h: int


class InferenceBreakdown(BaseModel):
    accident: float = 0.0
    vehicle: float = 0.0
    tracking: float = 0.0
    logic: float = 0.0
    render: float = 0.0
    total: float = 0.0


class ZoneTelemetry(BaseModel):
    zone_id: int
    status: Literal["TENTATIVE", "ACTIVE", "MAINTAINED"]
    conf: float
    bbox: Tuple[float, float, float, float]
    involved_vehicle_ids: List[int]
    speed_loss_pct: Optional[float] = None
    first_seen_frame: Optional[int] = None
    confirmed_at_ms: Optional[int] = None
    origin: Literal["detector", "collision_heuristic", "both"] = "detector"


class TelemetryEvent(BaseModel):
    type: Literal["confirmed", "cleared"]
    zone_id: int
    frame_idx: int
    timestamp_ms: int
    camera_id: str = "cam_01"
    bbox: Optional[Tuple[float, float, float, float]] = None
    details: Optional[str] = None


class TelemetryMessage(BaseModel):
    frame_idx: int
    total_frames: Optional[int] = None
    fps: float
    timestamp_ms: int
    camera_id: str = "cam_01"
    frame_size: FrameSize = Field(default_factory=lambda: FrameSize(w=1280, h=720))
    vehicles_in_frame: int
    vehicles_total_unique: int
    confirmed_accidents: int
    dropped_frames: int = 0
    inference_ms: InferenceBreakdown = Field(default_factory=InferenceBreakdown)
    tracks: List[TrackTelemetry] = Field(default_factory=list)
    zones: List[ZoneTelemetry]
    events: List[TelemetryEvent]
    finished: bool = False
    stream_kind: Literal["file", "live", "looping_clip", "snapshot"] = "file"
    is_calibrated: Optional[bool] = None


class DemoItem(BaseModel):
    name: str
    title: str
    description: str
    resolution: str
    fps: float
    duration_seconds: float
    size_bytes: int
    playable: bool
    url: str
    video_url: Optional[str] = None


# --- Incident Persistence Models ---
class IncidentItem(BaseModel):
    id: str
    camera_id: str
    session_id: str
    zone_id: int
    origin: Literal["detector", "collision_heuristic", "both"]
    confirmed_at: str
    cleared_at: Optional[str] = None
    peak_conf: float
    bbox: List[float]
    involved_vehicle_ids: List[int]
    snapshot_path: Optional[str] = None
    snapshot_before_path: Optional[str] = None
    snapshot_after_path: Optional[str] = None
    clip_path: Optional[str] = None
    verdict: Optional[Literal["true_accident", "false_alarm", "unsure"]] = None
    verdict_note: Optional[str] = None
    verdict_at: Optional[str] = None
    settings: Dict[str, Any] = Field(default_factory=dict)
    model_info: Dict[str, Any] = Field(default_factory=dict)
    kinematics: Optional[Dict[str, Any]] = None
    time_series: Optional[Dict[str, Any]] = None
    feed_kind: Optional[str] = "local_file"
    is_deleted: int = 0


class IncidentVerdictUpdate(BaseModel):
    verdict: Optional[Literal["true_accident", "false_alarm", "unsure"]]
    note: Optional[str] = None


class IncidentListResponse(BaseModel):
    items: List[IncidentItem]
    total: int
    limit: int
    offset: int


# --- Camera Models ---
class CameraCalibrationData(BaseModel):
    camera_id: str
    image_points: List[List[float]]
    ground_points: List[List[float]]
    matrix: List[List[float]]


class CameraCalibrationRequest(BaseModel):
    image_points: List[List[float]]
    ground_points: List[List[float]]


FeedKind = Literal["live_stream", "looping_clip", "snapshot", "local_file"]


class CameraItem(BaseModel):
    id: str
    name: str
    source: str
    lat: Optional[float] = None
    lng: Optional[float] = None
    heading: Optional[float] = None
    notes: Optional[str] = None
    feed_kind: FeedKind = "local_file"
    attribution: Optional[str] = None
    settings_profile: Dict[str, Any] = Field(default_factory=dict)
    ignore_region: List[List[float]] = Field(default_factory=list)
    created_at: str


class CameraUpdateRequest(BaseModel):
    name: str
    source: str
    lat: Optional[float] = None
    lng: Optional[float] = None
    heading: Optional[float] = None
    notes: Optional[str] = None
    feed_kind: Optional[FeedKind] = None
    attribution: Optional[str] = None
    settings_profile: Optional[Dict[str, Any]] = None
    ignore_region: Optional[List[List[float]]] = None


class PublicCameraImportRequest(BaseModel):
    provider: Literal["tfl_jamcams", "caltrans"] = "tfl_jamcams"
    district: int = Field(7, ge=1, le=12)
    search: Optional[str] = None
    limit: int = Field(12, ge=1, le=50)
    mode: Literal["video", "snapshot"] = "video"


class PublicCameraImportResponse(BaseModel):
    provider: str
    imported_count: int
    cameras: List[CameraItem]


# --- System Status Model ---
class SessionSystemInfo(BaseModel):
    session_id: str
    camera_id: str
    source: str
    status: str
    health_state: str = "connecting"
    fps: float
    dropped_frames: int
    queue_depth: int


class SystemStatusResponse(BaseModel):
    active_sessions: int
    max_concurrent_sessions: int = 4
    device: str
    inference_status: Literal["not_initialized", "loading", "ready", "failed"] = "not_initialized"
    sessions: List[SessionSystemInfo]
    hardware_contention_warning: Optional[str] = None


class WebSocketTicketResponse(BaseModel):
    ticket: str
    expires_in_seconds: int = 30


# --- A/B Compare Models ---
class CompareRunResult(BaseModel):
    profile_name: str
    settings: PipelineSettings
    total_frames: int
    confirmed_alerts_count: int
    confirmed_zones: List[Dict[str, Any]]
    frame_ranges: List[Tuple[int, int]]


class CompareResponse(BaseModel):
    source: str
    run_a: CompareRunResult
    run_b: CompareRunResult
    caveat: str = "Raw counts and frame ranges only. No precision/recall or model accuracy score is inferred."
