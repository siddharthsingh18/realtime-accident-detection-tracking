import numpy as np
import pytest
import torch

from src.detector import DualDetector
from src.tracker import VehicleTracker


def test_auto_device_prefers_mps_when_cuda_is_unavailable(monkeypatch):
    monkeypatch.setattr(torch.cuda, "is_available", lambda: False)
    monkeypatch.setattr(torch.backends.mps, "is_available", lambda: True)

    detector = DualDetector.__new__(DualDetector)

    assert detector._resolve_device(None) == "mps"


def test_auto_device_falls_back_to_cpu_without_accelerator(monkeypatch):
    monkeypatch.setattr(torch.cuda, "is_available", lambda: False)
    monkeypatch.setattr(torch.backends.mps, "is_available", lambda: False)

    detector = DualDetector.__new__(DualDetector)

    assert detector._resolve_device(None) == "cpu"


def test_half_precision_is_rejected_outside_mps_pytorch():
    detector = DualDetector.__new__(DualDetector)
    with pytest.raises(ValueError, match="PyTorch backend on MPS"):
        detector.__init__(device="cpu", half_precision=True)


def test_half_precision_is_forwarded_to_accident_model(monkeypatch):
    class Model:
        names = {0: "Accident"}

        def __init__(self):
            self.kwargs = None

        def predict(self, **kwargs):
            self.kwargs = kwargs
            return []

    models = []

    def create_model(_weights):
        model = Model()
        models.append(model)
        return model

    monkeypatch.setattr("src.detector.YOLO", create_model)
    detector = DualDetector(device="mps", half_precision=True)

    assert detector.detect_accidents(np.zeros((16, 16, 3), dtype=np.uint8)) == []
    assert models[0].kwargs["quantize"] == 16


def test_half_precision_is_forwarded_to_vehicle_tracker():
    class Model:
        def __init__(self):
            self.kwargs = None

        def track(self, **kwargs):
            self.kwargs = kwargs
            return []

    model = Model()
    tracker = VehicleTracker(model, device="mps", half_precision=True)

    assert tracker.update(np.zeros((16, 16, 3), dtype=np.uint8)) == []
    assert model.kwargs["quantize"] == 16
