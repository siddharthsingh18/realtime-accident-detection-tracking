import cv2

from api.session_manager import SessionState


class FakeCapture:
    def __init__(self, opened=True, reads=None):
        self.opened = opened
        self.reads = list(reads or [])
        self.released = False

    def isOpened(self):
        return self.opened

    def read(self):
        if self.reads:
            return self.reads.pop(0)
        return True, object()

    def set(self, _prop, _value):
        return True

    def release(self):
        self.released = True
        self.opened = False


def make_rtsp_state(cap):
    state = SessionState.__new__(SessionState)
    state.session_id = "rtsp-test"
    state.source = "rtsp"
    state.source_path = "rtsp://127.0.0.1/test"
    state.cap = cap
    state.is_stopped = False
    state.status = "connected"
    state.health_state = "connected"
    state.reconnect_attempt = 0
    state.lock = __import__("threading").Lock()
    return state


def test_rtsp_stream_drop_and_return_recovers(monkeypatch):
    dropped = FakeCapture(opened=True, reads=[(False, None)])
    returned = FakeCapture(opened=True)
    state = make_rtsp_state(dropped)

    monkeypatch.setattr(cv2, "VideoCapture", lambda *_args, **_kwargs: returned)
    monkeypatch.setattr("api.session_manager.time.sleep", lambda _seconds: None)

    ret, _frame = state.read_frame()

    assert ret is True
    assert state.health_state == "connected"
    assert state.status == "running"
    assert state.reconnect_attempt == 0


def test_rtsp_drop_sets_offline_health_when_reconnect_fails(monkeypatch):
    dropped = FakeCapture(opened=True, reads=[(False, None)])
    state = make_rtsp_state(dropped)

    monkeypatch.setattr(cv2, "VideoCapture", lambda *_args, **_kwargs: FakeCapture(opened=False))
    monkeypatch.setattr("api.session_manager.time.sleep", lambda _seconds: None)

    ret, frame = state.read_frame()

    assert ret is False
    assert frame is None
    assert state.health_state == "offline"
    assert state.status == "offline"
