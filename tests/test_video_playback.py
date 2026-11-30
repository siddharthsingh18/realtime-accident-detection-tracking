import threading

from api.session_manager import SessionState, frames_to_skip


class FakeCapture:
    def __init__(self, available_frames):
        self.available_frames = available_frames
        self.next_frame_idx = 0

    def isOpened(self):
        return True

    def grab(self):
        if self.available_frames <= 0:
            return False
        self.available_frames -= 1
        self.next_frame_idx += 1
        return True


class FakeThirtyFpsCapture(FakeCapture):
    def __init__(self, total_frames):
        super().__init__(available_frames=total_frames)

    def read(self):
        if self.available_frames <= 0:
            return False, None
        frame_idx = self.next_frame_idx
        self.available_frames -= 1
        self.next_frame_idx += 1
        return True, frame_idx


def test_frames_to_skip_keeps_source_time_when_processing_falls_behind():
    assert frames_to_skip(elapsed_seconds=0.5, source_fps=30.0, next_frame_idx=10) == 5
    assert frames_to_skip(elapsed_seconds=0.2, source_fps=30.0, next_frame_idx=6) == 0


def test_slow_processing_skips_to_the_live_source_timeline():
    capture = FakeThirtyFpsCapture(total_frames=30)
    session = SessionState.__new__(SessionState)
    session.is_stopped = False
    session.cap = capture
    session.lock = threading.Lock()

    elapsed_seconds = 0.0
    next_frame_idx = 0
    processed_frames = []
    for _ in range(5):
        ret, frame_idx = capture.read()
        assert ret
        processed_frames.append(frame_idx)

        elapsed_seconds += 0.08
        next_frame_idx += 1
        skipped = frames_to_skip(elapsed_seconds, 30.0, next_frame_idx)
        next_frame_idx += session.skip_frames(skipped)

    assert processed_frames == [0, 2, 4, 7, 9]
    assert capture.next_frame_idx == 12


def test_skip_frames_advances_capture_only_by_available_frames():
    session = SessionState.__new__(SessionState)
    session.is_stopped = False
    session.cap = FakeCapture(available_frames=2)
    session.lock = threading.Lock()

    assert session.skip_frames(4) == 2
    assert session.cap.available_frames == 0
