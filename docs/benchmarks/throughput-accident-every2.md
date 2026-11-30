# Accident Model Every 2 Frames

- Generated: 2026-11-30T22:39:49.043866+00:00
- Source: `assets/sample_traffic.mp4` (30.00 FPS, 356 frames, 1280x720)
- Measured frames per profile: 300 after 10 warm-up frames
- WebSocket send is measured over a local loopback WebSocket; it does not represent browser rendering.
- ONNX Runtime provider names are recorded per model; MPS runs use CoreML when available.
- Environment: `macOS-27.0-arm64-arm-64bit-Mach-O`, PyTorch 2.14.1, Ultralytics 8.4.215

| Device | Backend | Actual providers | Total FPS | Stage (ms mean / p50 / p95) |
|---|---|---|---:|---|
| cpu | pytorch (640, half=False, accident_every=2, close_pair_px=0.0, jpeg=80, preview_w=0) | `PyTorch; PyTorch` | 15.80 | decode: 0.27/0.22/0.41; preprocessing: 0.74/0.79/1.20; vehicle_model: 23.41/22.10/30.08; accident_model: 24.89/20.82/58.35; tracker_update: 4.17/4.06/5.18; accident_logic: 0.01/0.00/0.10; jpeg_encode: 2.03/1.98/2.49; websocket_send: 3.86/3.84/4.53; vehicle total: 28.97/27.50/36.64; accident total: 25.37/21.35/59.33; render total: 4.51/3.50/4.30; process wall: 59.13/67.79/97.74 |
- cpu/pytorch (imgsz=640, half=False, accident_every=2) outputs: 535 tracked-vehicle observations across 299 frames; 150 frames with zones and 157 confirmed-zone observations; mean preview JPEG 108656 bytes.
| mps | pytorch (640, half=False, accident_every=2, close_pair_px=0.0, jpeg=80, preview_w=0) | `PyTorch; PyTorch` | 25.64 | decode: 0.24/0.19/0.41; preprocessing: 1.81/1.83/2.89; vehicle_model: 11.96/11.81/15.01; accident_model: 10.64/5.49/25.34; tracker_update: 3.33/3.15/4.35; accident_logic: 0.01/0.00/0.10; jpeg_encode: 1.56/1.49/1.92; websocket_send: 2.92/2.88/3.39; vehicle total: 20.81/20.40/24.71; accident total: 11.95/6.15/28.81; render total: 2.81/2.80/3.40; process wall: 35.82/31.44/55.60 |
- mps/pytorch (imgsz=640, half=False, accident_every=2) outputs: 535 tracked-vehicle observations across 299 frames; 150 frames with zones and 157 confirmed-zone observations; mean preview JPEG 108656 bytes.

The stage measurements are individual instrumented timings and may overlap: preprocessing is part of the model calls, while tracker update is part of the end-to-end vehicle stage. Do not sum the stage columns to estimate wall time.

Measured dominant pipeline stage: cpu/pytorch: vehicle_stage_total; mps/pytorch: vehicle_stage_total. This compares non-overlapping top-level processor stages; the forward-only model and tracker sub-stage measurements below those totals explain their composition.

The JSON file contains every measured frame and the corresponding aggregate statistics.
