# MPS PyTorch Half-Precision Profile

- Generated: 2026-11-30T22:26:17.217655+00:00
- Source: `assets/sample_traffic.mp4` (30.00 FPS, 356 frames, 1280x720)
- Measured frames per profile: 300 after 10 warm-up frames
- WebSocket send is measured over a local loopback WebSocket; it does not represent browser rendering.
- ONNX Runtime provider names are recorded per model; MPS runs use CoreML when available.
- Environment: `macOS-27.0-arm64-arm-64bit-Mach-O`, PyTorch 2.14.1, Ultralytics 8.4.215

| Device | Backend | Actual providers | Total FPS | Stage (ms mean / p50 / p95) |
|---|---|---|---:|---|
| mps | pytorch (640, half=True) | `PyTorch; PyTorch` | 33.69 | decode: 0.22/0.18/0.34; preprocessing: 1.75/1.67/2.24; vehicle_model: 6.43/6.17/7.85; accident_model: 8.01/7.49/11.85; tracker_update: 2.76/2.74/3.06; accident_logic: 0.00/0.00/0.00; jpeg_encode: 1.32/1.29/1.42; websocket_send: 2.49/2.51/2.82; vehicle total: 13.55/13.20/16.20; accident total: 9.92/9.45/14.52; render total: 3.31/2.40/2.90; process wall: 26.97/25.20/34.76 |
- mps/pytorch (imgsz=640, half=True) outputs: 535 tracked-vehicle observations across 299 frames; 151 frames with zones and 197 confirmed-zone observations.

The stage measurements are individual instrumented timings and may overlap: preprocessing is part of the model calls, while tracker update is part of the end-to-end vehicle stage. Do not sum the stage columns to estimate wall time.

Measured dominant pipeline stage: mps/pytorch: vehicle_stage_total. This compares non-overlapping top-level processor stages; the forward-only model and tracker sub-stage measurements below those totals explain their composition.

The JSON file contains every measured frame and the corresponding aggregate statistics.
