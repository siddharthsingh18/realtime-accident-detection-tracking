# Preview Width 960

- Generated: 2026-11-30T22:43:30.422728+00:00
- Source: `assets/sample_traffic.mp4` (30.00 FPS, 356 frames, 1280x720)
- Measured frames per profile: 300 after 10 warm-up frames
- WebSocket send is measured over a local loopback WebSocket; it does not represent browser rendering.
- ONNX Runtime provider names are recorded per model; MPS runs use CoreML when available.
- Environment: `macOS-27.0-arm64-arm-64bit-Mach-O`, PyTorch 2.14.1, Ultralytics 8.4.215

| Device | Backend | Actual providers | Total FPS | Stage (ms mean / p50 / p95) |
|---|---|---|---:|---|
| cpu | pytorch (640, half=False, accident_every=1, close_pair_px=0.0, jpeg=80, preview_w=960) | `PyTorch; PyTorch` | 7.11 | decode: 0.49/0.29/0.69; preprocessing: 1.56/1.37/2.62; vehicle_model: 38.37/38.41/59.77; accident_model: 76.53/78.45/116.85; tracker_update: 5.41/5.32/7.56; accident_logic: 0.02/0.00/0.10; jpeg_encode: 1.53/1.47/2.00; websocket_send: 3.20/3.04/4.08; vehicle total: 45.99/47.40/70.02; accident total: 77.94/79.60/118.56; render total: 12.13/9.70/13.21; process wall: 136.84/140.37/201.38 |
- cpu/pytorch (imgsz=640, half=False, accident_every=1) outputs: 535 tracked-vehicle observations across 299 frames; 150 frames with zones and 179 confirmed-zone observations; mean preview JPEG 69473 bytes.
| mps | pytorch (640, half=False, accident_every=1, close_pair_px=0.0, jpeg=80, preview_w=960) | `PyTorch; PyTorch` | 17.35 | decode: 0.36/0.23/0.70; preprocessing: 2.56/2.27/3.97; vehicle_model: 12.60/11.02/23.34; accident_model: 20.94/19.09/33.27; tracker_update: 4.02/3.24/8.81; accident_logic: 0.02/0.00/0.10; jpeg_encode: 1.07/0.90/1.99; websocket_send: 2.21/1.93/4.04; vehicle total: 23.16/20.00/43.77; accident total: 23.90/22.00/39.12; render total: 7.65/6.20/15.52; process wall: 55.04/48.16/99.56 |
- mps/pytorch (imgsz=640, half=False, accident_every=1) outputs: 535 tracked-vehicle observations across 299 frames; 150 frames with zones and 179 confirmed-zone observations; mean preview JPEG 69473 bytes.

The stage measurements are individual instrumented timings and may overlap: preprocessing is part of the model calls, while tracker update is part of the end-to-end vehicle stage. Do not sum the stage columns to estimate wall time.

Measured dominant pipeline stage: cpu/pytorch: accident_stage_total; mps/pytorch: accident_stage_total. This compares non-overlapping top-level processor stages; the forward-only model and tracker sub-stage measurements below those totals explain their composition.

The JSON file contains every measured frame and the corresponding aggregate statistics.
