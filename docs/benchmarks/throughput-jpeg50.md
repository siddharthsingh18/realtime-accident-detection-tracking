# JPEG Quality 50

- Generated: 2026-11-30T22:42:23.938189+00:00
- Source: `assets/sample_traffic.mp4` (30.00 FPS, 356 frames, 1280x720)
- Measured frames per profile: 300 after 10 warm-up frames
- WebSocket send is measured over a local loopback WebSocket; it does not represent browser rendering.
- ONNX Runtime provider names are recorded per model; MPS runs use CoreML when available.
- Environment: `macOS-27.0-arm64-arm-64bit-Mach-O`, PyTorch 2.14.1, Ultralytics 8.4.215

| Device | Backend | Actual providers | Total FPS | Stage (ms mean / p50 / p95) |
|---|---|---|---:|---|
| cpu | pytorch (640, half=False, accident_every=1, close_pair_px=0.0, jpeg=50, preview_w=0) | `PyTorch; PyTorch` | 4.98 | decode: 0.52/0.44/1.02; preprocessing: 2.59/1.92/4.50; vehicle_model: 60.47/52.75/108.44; accident_model: 116.09/103.27/200.74; tracker_update: 6.68/6.23/9.95; accident_logic: 0.03/0.00/0.10; jpeg_encode: 2.85/2.64/4.07; websocket_send: 3.85/3.78/4.64; vehicle total: 70.55/62.30/120.29; accident total: 118.27/105.05/204.12; render total: 7.13/4.90/8.40; process wall: 196.53/174.38/335.87 |
- cpu/pytorch (imgsz=640, half=False, accident_every=1) outputs: 535 tracked-vehicle observations across 299 frames; 150 frames with zones and 179 confirmed-zone observations; mean preview JPEG 70049 bytes.
| mps | pytorch (640, half=False, accident_every=1, close_pair_px=0.0, jpeg=50, preview_w=0) | `PyTorch; PyTorch` | 13.72 | decode: 0.50/0.48/0.94; preprocessing: 3.54/3.32/4.94; vehicle_model: 17.53/16.78/23.59; accident_model: 26.17/25.48/34.89; tracker_update: 6.51/6.30/8.28; accident_logic: 0.03/0.00/0.10; jpeg_encode: 2.65/2.59/3.42; websocket_send: 3.77/3.64/4.86; vehicle total: 32.59/31.60/42.22; accident total: 30.24/29.45/40.63; render total: 5.20/4.80/7.61; process wall: 68.57/66.15/89.45 |
- mps/pytorch (imgsz=640, half=False, accident_every=1) outputs: 535 tracked-vehicle observations across 299 frames; 150 frames with zones and 179 confirmed-zone observations; mean preview JPEG 70049 bytes.

The stage measurements are individual instrumented timings and may overlap: preprocessing is part of the model calls, while tracker update is part of the end-to-end vehicle stage. Do not sum the stage columns to estimate wall time.

Measured dominant pipeline stage: cpu/pytorch: accident_stage_total; mps/pytorch: vehicle_stage_total. This compares non-overlapping top-level processor stages; the forward-only model and tracker sub-stage measurements below those totals explain their composition.

The JSON file contains every measured frame and the corresponding aggregate statistics.
