# MPS PyTorch Full-Precision Profile

- Generated: 2026-11-30T22:24:36.075123+00:00
- Source: `assets/sample_traffic.mp4` (30.00 FPS, 356 frames, 1280x720)
- Measured frames per profile: 300 after 10 warm-up frames
- WebSocket send is measured over a local loopback WebSocket; it does not represent browser rendering.
- ONNX Runtime provider names are recorded per model; MPS runs use CoreML when available.
- Environment: `macOS-27.0-arm64-arm-64bit-Mach-O`, PyTorch 2.14.1, Ultralytics 8.4.215

| Device | Backend | Actual providers | Total FPS | Stage (ms mean / p50 / p95) |
|---|---|---|---:|---|
| mps | pytorch (640, half=False) | `PyTorch; PyTorch` | 25.31 | decode: 0.24/0.19/0.38; preprocessing: 2.02/1.92/2.73; vehicle_model: 8.70/7.25/13.10; accident_model: 14.27/10.71/24.12; tracker_update: 2.89/2.83/3.38; accident_logic: 0.00/0.00/0.00; jpeg_encode: 1.35/1.30/1.54; websocket_send: 2.58/2.55/3.01; vehicle total: 16.56/15.00/22.21; accident total: 16.50/13.10/27.81; render total: 3.41/2.40/3.11; process wall: 36.67/30.50/52.86 |
- mps/pytorch (imgsz=640, half=False) outputs: 535 tracked-vehicle observations across 299 frames; 150 frames with zones and 183 confirmed-zone observations.

The stage measurements are individual instrumented timings and may overlap: preprocessing is part of the model calls, while tracker update is part of the end-to-end vehicle stage. Do not sum the stage columns to estimate wall time.

Measured dominant pipeline stage: mps/pytorch: vehicle_stage_total. This compares non-overlapping top-level processor stages; the forward-only model and tracker sub-stage measurements below those totals explain their composition.

The JSON file contains every measured frame and the corresponding aggregate statistics.
