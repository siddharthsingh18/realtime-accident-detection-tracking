# Accident Model Nearby Vehicle Gate 160px

- Generated: 2026-11-30T22:40:54.294920+00:00
- Source: `assets/sample_traffic.mp4` (30.00 FPS, 356 frames, 1280x720)
- Measured frames per profile: 300 after 10 warm-up frames
- WebSocket send is measured over a local loopback WebSocket; it does not represent browser rendering.
- ONNX Runtime provider names are recorded per model; MPS runs use CoreML when available.
- Environment: `macOS-27.0-arm64-arm-64bit-Mach-O`, PyTorch 2.14.1, Ultralytics 8.4.215

| Device | Backend | Actual providers | Total FPS | Stage (ms mean / p50 / p95) |
|---|---|---|---:|---|
| cpu | pytorch (640, half=False, accident_every=1, close_pair_px=160.0, jpeg=80, preview_w=0) | `PyTorch; PyTorch` | 17.37 | decode: 0.28/0.24/0.53; preprocessing: 0.83/0.75/1.60; vehicle_model: 32.40/23.78/54.11; accident_model: 9.12/0.00/53.81; tracker_update: 4.58/4.32/6.49; accident_logic: 0.01/0.00/0.10; jpeg_encode: 2.17/2.01/2.98; websocket_send: 4.06/3.89/5.66; vehicle total: 38.83/29.55/63.30; accident total: 9.38/0.00/60.20; render total: 4.69/3.40/5.40; process wall: 53.22/50.00/105.44 |
- cpu/pytorch (imgsz=640, half=False, accident_every=1) outputs: 535 tracked-vehicle observations across 299 frames; 88 frames with zones and 68 confirmed-zone observations; mean preview JPEG 105511 bytes.
| mps | pytorch (640, half=False, accident_every=1, close_pair_px=160.0, jpeg=80, preview_w=0) | `PyTorch; PyTorch` | 19.61 | decode: 0.56/0.46/0.95; preprocessing: 2.42/2.02/3.93; vehicle_model: 18.50/17.80/25.68; accident_model: 3.93/0.00/26.86; tracker_update: 6.21/5.80/8.56; accident_logic: 0.02/0.00/0.10; jpeg_encode: 2.80/2.70/3.62; websocket_send: 5.38/5.05/6.54; vehicle total: 33.76/32.90/43.41; accident total: 5.73/0.00/33.44; render total: 4.93/4.60/7.41; process wall: 45.03/38.90/83.24 |
- mps/pytorch (imgsz=640, half=False, accident_every=1) outputs: 535 tracked-vehicle observations across 299 frames; 88 frames with zones and 68 confirmed-zone observations; mean preview JPEG 105511 bytes.

The stage measurements are individual instrumented timings and may overlap: preprocessing is part of the model calls, while tracker update is part of the end-to-end vehicle stage. Do not sum the stage columns to estimate wall time.

Measured dominant pipeline stage: cpu/pytorch: vehicle_stage_total; mps/pytorch: vehicle_stage_total. This compares non-overlapping top-level processor stages; the forward-only model and tracker sub-stage measurements below those totals explain their composition.

The JSON file contains every measured frame and the corresponding aggregate statistics.
