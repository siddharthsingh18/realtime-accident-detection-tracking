# Pipeline Throughput Profile: 480 Input

- Generated: 2026-11-30T22:21:35.347796+00:00
- Source: `assets/sample_traffic.mp4` (30.00 FPS, 356 frames, 1280x720)
- Measured frames per profile: 300 after 10 warm-up frames
- WebSocket send is measured over a local loopback WebSocket; it does not represent browser rendering.
- ONNX Runtime provider names are recorded per model; MPS runs use CoreML when available.
- Environment: `macOS-27.0-arm64-arm-64bit-Mach-O`, PyTorch 2.14.1, Ultralytics 8.4.215

| Device | Backend | Actual providers | Total FPS | Stage (ms mean / p50 / p95) |
|---|---|---|---:|---|
| cpu | pytorch (480) | `PyTorch; PyTorch` | 21.63 | decode: 0.20/0.18/0.28; preprocessing: 0.65/0.62/0.83; vehicle_model: 12.63/12.38/14.21; accident_model: 22.29/21.84/25.04; tracker_update: 2.99/2.97/3.39; accident_logic: 0.01/0.00/0.00; jpeg_encode: 1.44/1.42/1.62; websocket_send: 2.73/2.71/3.12; vehicle total: 16.62/16.35/18.40; accident total: 22.93/22.50/25.70; render total: 3.53/2.30/3.00; process wall: 43.30/41.63/46.62 |
| mps | pytorch (480) | `PyTorch; PyTorch` | 26.40 | decode: 0.26/0.19/0.45; preprocessing: 1.91/1.76/2.87; vehicle_model: 8.62/7.04/13.75; accident_model: 12.87/9.27/24.12; tracker_update: 3.17/2.95/4.31; accident_logic: 0.01/0.00/0.10; jpeg_encode: 1.45/1.34/2.13; websocket_send: 2.73/2.60/3.49; vehicle total: 16.86/15.15/25.32; accident total: 15.04/11.60/27.71; render total: 2.73/2.50/4.51; process wall: 34.87/29.76/55.54 |

The stage measurements are individual instrumented timings and may overlap: preprocessing is part of the model calls, while tracker update is part of the end-to-end vehicle stage. Do not sum the stage columns to estimate wall time.

Measured dominant pipeline stage: cpu/pytorch: accident_stage_total; mps/pytorch: vehicle_stage_total. This compares non-overlapping top-level processor stages; the forward-only model and tracker sub-stage measurements below those totals explain their composition.

The JSON file contains every measured frame and the corresponding aggregate statistics.
