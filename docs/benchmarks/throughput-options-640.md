# 640 Full-Precision Current Baseline

- Generated: 2026-11-30T22:39:14.695658+00:00
- Source: `assets/sample_traffic.mp4` (30.00 FPS, 356 frames, 1280x720)
- Measured frames per profile: 300 after 10 warm-up frames
- WebSocket send is measured over a local loopback WebSocket; it does not represent browser rendering.
- ONNX Runtime provider names are recorded per model; MPS runs use CoreML when available.
- Environment: `macOS-27.0-arm64-arm-64bit-Mach-O`, PyTorch 2.14.1, Ultralytics 8.4.215

| Device | Backend | Actual providers | Total FPS | Stage (ms mean / p50 / p95) |
|---|---|---|---:|---|
| cpu | pytorch (640, half=False, accident_every=1, close_pair_px=0.0, jpeg=80, preview_w=0) | `PyTorch; PyTorch` | 9.69 | decode: 0.28/0.23/0.47; preprocessing: 1.16/0.96/2.25; vehicle_model: 27.66/23.55/46.28; accident_model: 58.15/50.58/92.63; tracker_update: 4.69/4.20/6.93; accident_logic: 0.02/0.00/0.10; jpeg_encode: 2.24/2.07/3.06; websocket_send: 4.21/4.00/5.66; vehicle total: 33.99/29.40/55.94; accident total: 59.28/51.35/94.28; render total: 5.11/3.70/5.90; process wall: 98.73/84.75/155.30 |
- cpu/pytorch (imgsz=640, half=False, accident_every=1) outputs: 535 tracked-vehicle observations across 299 frames; 150 frames with zones and 179 confirmed-zone observations; mean preview JPEG 109406 bytes.
| mps | pytorch (640, half=False, accident_every=1, close_pair_px=0.0, jpeg=80, preview_w=0) | `PyTorch; PyTorch` | 21.60 | decode: 0.25/0.21/0.42; preprocessing: 2.17/2.09/3.17; vehicle_model: 10.75/10.12/16.97; accident_model: 16.94/15.91/28.65; tracker_update: 3.83/3.52/6.20; accident_logic: 0.01/0.00/0.10; jpeg_encode: 1.75/1.64/2.52; websocket_send: 3.34/3.14/4.56; vehicle total: 19.95/18.70/29.11; accident total: 19.33/17.65/31.31; render total: 3.14/2.90/4.61; process wall: 42.68/39.23/63.59 |
- mps/pytorch (imgsz=640, half=False, accident_every=1) outputs: 535 tracked-vehicle observations across 299 frames; 150 frames with zones and 179 confirmed-zone observations; mean preview JPEG 109406 bytes.

The stage measurements are individual instrumented timings and may overlap: preprocessing is part of the model calls, while tracker update is part of the end-to-end vehicle stage. Do not sum the stage columns to estimate wall time.

Measured dominant pipeline stage: cpu/pytorch: accident_stage_total; mps/pytorch: vehicle_stage_total. This compares non-overlapping top-level processor stages; the forward-only model and tracker sub-stage measurements below those totals explain their composition.

The JSON file contains every measured frame and the corresponding aggregate statistics.
