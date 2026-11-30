# Accident Model Every 4 Frames

- Generated: 2026-11-30T22:40:17.413641+00:00
- Source: `assets/sample_traffic.mp4` (30.00 FPS, 356 frames, 1280x720)
- Measured frames per profile: 300 after 10 warm-up frames
- WebSocket send is measured over a local loopback WebSocket; it does not represent browser rendering.
- ONNX Runtime provider names are recorded per model; MPS runs use CoreML when available.
- Environment: `macOS-27.0-arm64-arm-64bit-Mach-O`, PyTorch 2.14.1, Ultralytics 8.4.215

| Device | Backend | Actual providers | Total FPS | Stage (ms mean / p50 / p95) |
|---|---|---|---:|---|
| cpu | pytorch (640, half=False, accident_every=4, close_pair_px=0.0, jpeg=80, preview_w=0) | `PyTorch; PyTorch` | 18.18 | decode: 0.26/0.22/0.48; preprocessing: 0.71/0.58/1.38; vehicle_model: 26.10/23.20/39.54; accident_model: 13.89/0.00/63.91; tracker_update: 4.45/4.14/6.37; accident_logic: 0.01/0.00/0.10; jpeg_encode: 2.10/1.93/2.88; websocket_send: 3.84/3.56/5.35; vehicle total: 32.10/28.60/47.64; accident total: 14.16/0.00/64.98; render total: 4.33/3.20/4.81; process wall: 50.88/36.38/113.09 |
- cpu/pytorch (imgsz=640, half=False, accident_every=4) outputs: 535 tracked-vehicle observations across 299 frames; 110 frames with zones and 35 confirmed-zone observations; mean preview JPEG 104151 bytes.
| mps | pytorch (640, half=False, accident_every=4, close_pair_px=0.0, jpeg=80, preview_w=0) | `PyTorch; PyTorch` | 34.56 | decode: 0.24/0.20/0.40; preprocessing: 1.41/1.27/2.68; vehicle_model: 10.05/7.97/17.31; accident_model: 4.11/0.00/24.07; tracker_update: 3.34/3.09/4.66; accident_logic: 0.02/0.00/0.10; jpeg_encode: 1.51/1.44/2.19; websocket_send: 2.81/2.63/4.18; vehicle total: 18.46/15.80/27.61; accident total: 4.68/0.00/27.10; render total: 2.50/2.30/4.20; process wall: 25.88/22.46/55.55 |
- mps/pytorch (imgsz=640, half=False, accident_every=4) outputs: 535 tracked-vehicle observations across 299 frames; 110 frames with zones and 35 confirmed-zone observations; mean preview JPEG 104151 bytes.

The stage measurements are individual instrumented timings and may overlap: preprocessing is part of the model calls, while tracker update is part of the end-to-end vehicle stage. Do not sum the stage columns to estimate wall time.

Measured dominant pipeline stage: cpu/pytorch: vehicle_stage_total; mps/pytorch: vehicle_stage_total. This compares non-overlapping top-level processor stages; the forward-only model and tracker sub-stage measurements below those totals explain their composition.

The JSON file contains every measured frame and the corresponding aggregate statistics.
