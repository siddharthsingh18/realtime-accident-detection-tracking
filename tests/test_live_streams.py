import http.server
import socket
import threading
import urllib.error
import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from api import db
from api.main import app
from api.models import PipelineSettings
from api.processor import FrameProcessor
from api.public_cameras import (
    clear_public_feed_cache,
    fetch_caltrans_cameras,
    fetch_tfl_jamcams,
    is_snapshot_url,
    open_safe_url,
    parse_heading_from_view,
    resolve_safe_http_stream_url,
    validate_stream_url,
)
from api.session_manager import MAX_CONCURRENT_SESSIONS, SessionState, session_manager
from src.accident_logic import AccidentPersistenceManager, AccidentZone, VehicleCollisionDetector
from src.tracker import TrackedVehicle

client = TestClient(app)


@pytest.fixture(autouse=True)
def mock_public_dns(monkeypatch):
    """Ensure deterministic DNS resolution and fresh feed cache per test."""
    clear_public_feed_cache()
    real_getaddrinfo = socket.getaddrinfo

    def fake_getaddrinfo(host, port, *args, **kwargs):
        if host in ("example.com", "wzmedia.dot.ca.gov", "cwwp2.dot.ca.gov", "public.example.com"):
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 0))]
        if host == "rebind.test":
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 0))]
        if host == "rebind-meta.test":
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("169.254.169.254", 0))]
        return real_getaddrinfo(host, port, *args, **kwargs)

    monkeypatch.setattr("api.public_cameras.socket.getaddrinfo", fake_getaddrinfo)


def test_validate_stream_url_allows_public_streams(monkeypatch):
    monkeypatch.delenv("ALLOW_PRIVATE_STREAM_HOSTS", raising=False)
    assert validate_stream_url("https://example.com/live/cam.m3u8") == "https://example.com/live/cam.m3u8"
    assert validate_stream_url("rtsp://93.184.216.34:554/stream1") == "rtsp://93.184.216.34:554/stream1"


@pytest.mark.parametrize(
    "bad_url",
    [
        "http://127.0.0.1/x",
        "http://localhost/x",
        "http://169.254.169.254/latest/meta-data",
        "http://169.254.10.20/cam.jpg",
        "http://[fe80::1]/cam.m3u8",
        "http://0.0.0.0/x",
        "http://[::1]/x",
        "file:///etc/passwd",
        "ftp://example.com/stream.mp4",
        "http://example.com@127.0.0.1/x",
        "https://user:pass@example.com/live.m3u8",
        "rtsp://user:pass@127.0.0.1:554/live",
        "http://rebind.test/live.m3u8",
        "https://rebind-meta.test/latest",
    ],
)
def test_validate_stream_url_rejects_ssrf_vectors(bad_url, monkeypatch):
    monkeypatch.delenv("ALLOW_PRIVATE_STREAM_HOSTS", raising=False)
    with pytest.raises(ValueError):
        validate_stream_url(bad_url)


def test_private_lan_hosts_require_opt_in_and_never_allow_loopback_or_metadata(monkeypatch):
    monkeypatch.delenv("ALLOW_PRIVATE_STREAM_HOSTS", raising=False)
    with pytest.raises(ValueError):
        validate_stream_url("rtsp://192.168.1.50:554/stream1")
    with pytest.raises(ValueError):
        validate_stream_url("rtsp://10.0.0.15/mjpg")

    monkeypatch.setenv("ALLOW_PRIVATE_STREAM_HOSTS", "true")
    assert validate_stream_url("rtsp://user:pass@192.168.1.50:554/stream1") == "rtsp://user:pass@192.168.1.50:554/stream1"
    assert validate_stream_url("http://10.0.0.15/mjpg/video.mjpg") == "http://10.0.0.15/mjpg/video.mjpg"
    assert validate_stream_url("rtsp://172.16.4.8/cam") == "rtsp://172.16.4.8/cam"

    for still_blocked in (
        "http://127.0.0.1/x",
        "http://localhost/x",
        "http://169.254.169.254/latest",
        "http://0.0.0.0/x",
        "http://[::1]/x",
        "http://[fe80::1]/x",
    ):
        with pytest.raises(ValueError):
            validate_stream_url(still_blocked)


def test_redirect_to_blocked_ip_is_rejected(monkeypatch):
    class RedirectHandler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(302)
            self.send_header("Location", "http://127.0.0.1/secret")
            self.end_headers()

        def do_HEAD(self):
            self.send_response(302)
            self.send_header("Location", "http://169.254.169.254/latest/meta-data")
            self.end_headers()

        def log_message(self, *_args):
            return

    server = http.server.HTTPServer(("127.0.0.1", 0), RedirectHandler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    real_getaddrinfo = socket.getaddrinfo
    monkeypatch.setattr(
        "api.public_cameras.socket.getaddrinfo",
        lambda host, p, *a, **kw: (
            [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 0))]
            if host == "redirect-test.example"
            else real_getaddrinfo(host, p, *a, **kw)
        ),
    )

    try:
        from api.public_cameras import _SafeRedirectHandler
        import urllib.request

        handler = _SafeRedirectHandler()
        req = urllib.request.Request(f"http://redirect-test.example:{port}/cam.jpg")
        with pytest.raises(ValueError):
            handler.redirect_request(req, None, 302, "Found", {}, "http://127.0.0.1/secret")
        with pytest.raises(ValueError):
            handler.redirect_request(req, None, 302, "Found", {}, "http://169.254.169.254/latest/meta-data")
    finally:
        server.shutdown()
        server.server_close()


def test_snapshot_url_and_heading_helpers():
    assert is_snapshot_url("https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/00002.00865.jpg") is True
    assert is_snapshot_url("https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/00002.00865.mp4") is False
    assert is_snapshot_url("rtsp://93.184.216.34/live.jpg") is False
    assert parse_heading_from_view("ZOOM WEST-The Grove") == 270.0
    assert parse_heading_from_view("Northbound") == 0.0
    assert parse_heading_from_view("SouthEast") == 135.0
    assert parse_heading_from_view("Piccadilly Circus") is None


def test_fetch_tfl_jamcams_parses_and_filters(monkeypatch):
    sample_payload = [
        {
            "id": "JamCams_00001.07450",
            "commonName": "Piccadilly Circus",
            "lat": 51.5096,
            "lon": -0.13484,
            "additionalProperties": [
                {"key": "available", "value": "true"},
                {"key": "imageUrl", "value": "https://example.com/piccadilly.jpg"},
                {"key": "videoUrl", "value": "https://example.com/piccadilly.mp4"},
                {"key": "view", "value": "East"},
            ],
        },
        {
            "id": "JamCams_offline",
            "commonName": "Offline Camera",
            "lat": 51.5,
            "lon": -0.1,
            "additionalProperties": [
                {"key": "available", "value": "false"},
                {"key": "videoUrl", "value": "https://example.com/offline.mp4"},
            ],
        },
    ]
    monkeypatch.setattr("api.public_cameras._fetch_json", lambda _url, timeout=10.0: sample_payload)

    cams = fetch_tfl_jamcams(search="Piccadilly", limit=5, mode="video")
    assert len(cams) == 1
    assert cams[0]["id"] == "tfl_00001_07450"
    assert cams[0]["source"] == "https://example.com/piccadilly.mp4"
    assert cams[0]["heading"] == 90.0
    assert cams[0]["settings_profile"]["snapshot_url"] == "https://example.com/piccadilly.jpg"


def test_fetch_caltrans_cameras_parses_hls_and_direction(monkeypatch):
    sample_payload = {
        "data": [
            {
                "cctv": {
                    "index": "42",
                    "inService": "true",
                    "location": {
                        "locationName": "I-5 at Main St",
                        "route": "I-5",
                        "direction": "North",
                        "latitude": "34.0522",
                        "longitude": "-118.2437",
                    },
                    "imageData": {
                        "streamingVideoURL": "https://wzmedia.dot.ca.gov/D7/i5_main.stream/playlist.m3u8",
                        "static": {"currentImageURL": "https://cwwp2.dot.ca.gov/data/d7/cctv/image/i5.jpg"},
                    },
                }
            }
        ]
    }
    monkeypatch.setattr("api.public_cameras._fetch_json", lambda _url, timeout=10.0: sample_payload)

    cams = fetch_caltrans_cameras(district=7, search="I-5", limit=5, mode="video")
    assert len(cams) == 1
    assert cams[0]["id"] == "caltrans_d07_42"
    assert cams[0]["source"].endswith("playlist.m3u8")
    assert cams[0]["heading"] == 0.0


def test_caltrans_timeout_returns_graceful_error_message(monkeypatch):
    def raise_timeout(_url, timeout=10.0):
        raise urllib.error.URLError(TimeoutError("timed out"))

    monkeypatch.setattr("api.public_cameras._fetch_json", raise_timeout)

    with pytest.raises(RuntimeError, match="Caltrans feed unreachable, try again later or use TfL"):
        fetch_caltrans_cameras(district=7)

    res = client.post(
        "/api/cameras/import-public",
        json={"provider": "caltrans", "district": 7, "limit": 5},
    )
    assert res.status_code == 502
    assert "Caltrans feed unreachable, try again later or use TfL" in res.json()["detail"]


def test_import_public_cameras_and_sessions_enforce_url_validation(monkeypatch):
    db.init_db()
    monkeypatch.setattr(
        "api.routes_cameras.fetch_tfl_jamcams",
        lambda search=None, limit=12, mode="video": [
            {
                "id": "tfl_test_cam",
                "name": "Test Junction",
                "source": "https://example.com/live.mp4",
                "lat": 51.51,
                "lng": -0.13,
                "heading": 180.0,
                "notes": "TfL JamCams",
                "settings_profile": {"snapshot_url": "https://example.com/live.jpg"},
            }
        ],
    )

    res = client.post(
        "/api/cameras/import-public",
        json={"provider": "tfl_jamcams", "limit": 1, "mode": "video"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["imported_count"] == 1
    assert body["cameras"][0]["id"] == "tfl_test_cam"

    # Imported camera with blocked IP must be rejected
    monkeypatch.setattr(
        "api.routes_cameras.fetch_tfl_jamcams",
        lambda search=None, limit=12, mode="video": [
            {
                "id": "tfl_evil_cam",
                "name": "Evil SSRF Cam",
                "source": "http://169.254.169.254/latest/meta-data",
                "lat": 51.51,
                "lng": -0.13,
            }
        ],
    )
    bad_import = client.post(
        "/api/cameras/import-public",
        json={"provider": "tfl_jamcams", "limit": 1, "mode": "video"},
    )
    assert bad_import.status_code == 400

    # PUT /api/cameras/{id} validation
    bad_put = client.put(
        "/api/cameras/bad_cam",
        json={"name": "Bad", "source": "http://127.0.0.1/x"},
    )
    assert bad_put.status_code == 400

    # POST /api/sessions validation if DB contains a private/blocked source
    db.upsert_camera(camera_id="bad_db_cam", name="Bad DB", source="http://127.0.0.1/x")
    bad_sess = client.post("/api/sessions", json={"source": "stream", "camera_id": "bad_db_cam"})
    assert bad_sess.status_code == 400

    client.delete("/api/cameras/tfl_test_cam")
    client.delete("/api/cameras/bad_db_cam")


def test_snapshot_stream_session_decodes_http_jpeg_and_respects_poll_interval(monkeypatch):
    db.init_db()
    db.upsert_camera(
        camera_id="snap_cam_test",
        name="Snapshot Cam",
        source="https://example.com/cam.jpg",
        lat=51.5,
        lng=-0.1,
    )
    dummy_img = np.zeros((48, 64, 3), dtype=np.uint8)
    ok, encoded = cv2.imencode(".jpg", dummy_img)
    assert ok

    fetch_calls = {"count": 0}

    class FakeResp:
        headers = {"ETag": '"etag-1"'}

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self):
            fetch_calls["count"] += 1
            return encoded.tobytes()

    monkeypatch.setattr("api.session_manager.open_safe_url", lambda *_a, **_kw: FakeResp())
    monkeypatch.setattr("api.session_manager.FrameProcessor", lambda **_kw: object())

    state = SessionState(
        session_id="snap-test-1",
        source="stream",
        camera_id="snap_cam_test",
        source_path="https://example.com/cam.jpg",
    )
    assert state.stream_kind == "snapshot"
    ret, frame = state.read_frame()
    assert ret is True
    assert frame.shape == (48, 64, 3)
    assert state.total_frames is None
    assert state.health_state == "connected"
    # Second immediate read uses cache instead of re-polling provider faster than interval
    ret2, frame2 = state.read_frame()
    assert ret2 is True
    assert frame2.shape == (48, 64, 3)
    assert fetch_calls["count"] == 1
    state.cleanup()
    db.delete_camera("snap_cam_test")


def test_fifth_concurrent_stream_session_returns_409(monkeypatch):
    db.init_db()
    for sid in list(session_manager.sessions.keys()):
        session_manager.remove_session(sid)

    class FakeVideoCapture:
        def __init__(self, *_a, **_kw):
            pass

        def isOpened(self):
            return True

        def set(self, *_a):
            return True

        def get(self, prop):
            if prop == cv2.CAP_PROP_FPS:
                return 25.0
            if prop == cv2.CAP_PROP_FRAME_COUNT:
                return 0.0
            return 0.0

        def release(self):
            pass

    monkeypatch.setattr("api.session_manager.cv2.VideoCapture", FakeVideoCapture)
    monkeypatch.setattr("api.session_manager.FrameProcessor", lambda **_kw: object())
    monkeypatch.setattr("api.main.resolve_safe_http_stream_url", lambda url: url)

    created_cams = []
    created_sessions = []
    try:
        for idx in range(MAX_CONCURRENT_SESSIONS + 1):
            cid = f"stream_cap_{idx}"
            db.upsert_camera(
                camera_id=cid,
                name=f"Stream Cap {idx}",
                source=f"https://example.com/stream_{idx}.m3u8",
                lat=51.5,
                lng=-0.1,
            )
            created_cams.append(cid)
            res = client.post("/api/sessions", json={"source": "stream", "camera_id": cid})
            if idx < MAX_CONCURRENT_SESSIONS:
                assert res.status_code == 200
                created_sessions.append(res.json()["session_id"])
            else:
                assert res.status_code == 409
                assert "maximum of 4 concurrent camera sessions" in res.json()["detail"].lower()
    finally:
        for sid in created_sessions:
            session_manager.remove_session(sid)
        for cid in created_cams:
            db.delete_camera(cid)


def test_snapshot_mode_suppresses_speed_and_kinematic_heuristics_and_loop_dedupes(monkeypatch):
    class FakeDetector:
        device = "cpu"
        accident_conf = 0.4
        vehicle_conf = 0.35
        accident_inference_interval = 1
        accident_min_vehicle_distance_px = 0.0

        def detect_accidents(self, _frame, frame_idx=0):
            return [{"bbox": [100.0, 100.0, 220.0, 220.0], "conf": 0.9}]

    class FakeTracker:
        def __init__(self):
            self.reset_called = 0

        def update(self, _frame, fps=None, timestamp_s=None):
            v = TrackedVehicle(
                track_id=7,
                bbox=[110.0, 110.0, 190.0, 190.0],
                conf=0.9,
                class_id=2,
                class_name="car",
            )
            v.speed_px_s = 123.4
            v.speed_kmh = 54.2
            return [v]

        def reset(self):
            self.reset_called += 1

    monkeypatch.setattr("api.processor.get_shared_detector", lambda **_kw: FakeDetector())
    monkeypatch.setattr("api.processor.YOLO", lambda *_a, **_kw: object())
    monkeypatch.setattr("api.processor.load_camera_calibration", lambda *_a, **_kw: None)
    monkeypatch.setattr("api.processor.VehicleTracker", lambda **_kw: FakeTracker())

    # 1. Snapshot mode suppresses speeds and collision heuristic
    proc_snap = FrameProcessor(
        settings=PipelineSettings(confirm_seconds=0.02),
        fps=1.0,
        camera_id="snap_proc_test",
        stream_kind="snapshot",
    )
    col_called = {"called": False}
    monkeypatch.setattr(
        proc_snap.collision_detector,
        "detect",
        lambda *_a, **_kw: col_called.__setitem__("called", True) or [],
    )
    frame = np.zeros((120, 160, 3), dtype=np.uint8)
    _jpg, tel, _ann = proc_snap.process(frame, timestamp_ms=1000, frame_idx=0, encode_preview=False)
    assert col_called["called"] is False
    assert tel.stream_kind == "snapshot"
    assert tel.is_calibrated is False
    assert tel.tracks[0].speed_px_s == 0.0
    assert tel.tracks[0].speed_kmh is None

    # 2. Looping clip reset clears tracker state and deduplicates identical loop alerts
    proc_loop = FrameProcessor(
        settings=PipelineSettings(confirm_seconds=0.02, use_collision_heuristic=False),
        fps=25.0,
        camera_id="loop_proc_test",
        stream_kind="looping_clip",
    )
    # Trigger confirmation on pass 1 (2 hits >= confirm_seconds)
    proc_loop.persistence_mgr = AccidentPersistenceManager(
        persistence_frames=5,
        confirm_hits=2,
        confirm_window=4,
        tentative_grace=2,
        confirm_seconds=0.02,
        confirm_window_seconds=0.5,
    )
    monkeypatch.setattr("api.processor.db.insert_incident", lambda **_kw: {})
    monkeypatch.setattr(proc_loop.ring_buffer, "capture_snapshot", lambda *_a, **_kw: "snap.jpg")
    monkeypatch.setattr(proc_loop.ring_buffer, "schedule_clip_capture", lambda **_kw: None)

    _j1a, tel1a, _a1a = proc_loop.process(frame, timestamp_ms=1000, frame_idx=0, encode_preview=False)
    assert not any(e.type == "confirmed" for e in tel1a.events)
    _j1b, tel1b, _a1b = proc_loop.process(frame, timestamp_ms=1050, frame_idx=1, encode_preview=False)
    assert any(e.type == "confirmed" for e in tel1b.events)

    proc_loop.reset_loop_state(is_identical_loop=True)
    assert proc_loop.tracker.reset_called == 1
    _j2a, tel2a, _a2a = proc_loop.process(frame, timestamp_ms=2000, frame_idx=0, encode_preview=False)
    _j2b, tel2b, _a2b = proc_loop.process(frame, timestamp_ms=2050, frame_idx=1, encode_preview=False)
    assert not any(e.type == "confirmed" for e in tel2a.events)
    assert not any(e.type == "confirmed" for e in tel2b.events)
