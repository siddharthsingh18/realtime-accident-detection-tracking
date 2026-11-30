import torch

from src.detector import DualDetector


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
