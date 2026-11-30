# Pipeline Throughput Profile: 416 Input

- Generated: 2026-11-30T22:22:07.965689+00:00
- Source: `assets/sample_traffic.mp4` (30.00 FPS, 356 frames, 1280x720)
- Measured frames per profile: 300 after 10 warm-up frames
- WebSocket send is measured over a local loopback WebSocket; it does not represent browser rendering.
- ONNX Runtime provider names are recorded per model; MPS runs use CoreML when available.
- Environment: `macOS-27.0-arm64-arm-64bit-Mach-O`, PyTorch 2.14.1, Ultralytics 8.4.215

| Device | Backend | Actual providers | Total FPS | Stage (ms mean / p50 / p95) |
|---|---|---|---:|---|
| cpu | pytorch (416) | `PyTorch; PyTorch` | 23.56 | decode: 0.21/0.18/0.36; preprocessing: 0.94/0.84/1.36; vehicle_model: 10.58/9.91/14.14; accident_model: 20.14/18.95/26.78; tracker_update: 3.14/3.01/4.12; accident_logic: 0.00/0.00/0.00; jpeg_encode: 1.46/1.42/1.75; websocket_send: 2.76/2.68/3.35; vehicle total: 14.89/14.10/19.01; accident total: 20.93/19.60/27.51; render total: 3.42/2.30/3.21; process wall: 39.46/36.37/49.43 |
| mps | pytorch (416) | `PyTorch; PyTorch` | 29.02 | decode: 0.23/0.20/0.36; preprocessing: 2.00/1.86/3.09; vehicle_model: 7.79/6.36/12.54; accident_model: 11.02/7.73/21.20; tracker_update: 3.01/2.93/3.70; accident_logic: 0.01/0.00/0.10; jpeg_encode: 1.39/1.34/1.67; websocket_send: 2.60/2.59/3.08; vehicle total: 15.97/13.90/22.62; accident total: 12.96/9.50/24.81; render total: 2.48/2.40/3.30; process wall: 31.61/25.65/50.71 |

The stage measurements are individual instrumented timings and may overlap: preprocessing is part of the model calls, while tracker update is part of the end-to-end vehicle stage. Do not sum the stage columns to estimate wall time.

Measured dominant pipeline stage: cpu/pytorch: accident_stage_total; mps/pytorch: vehicle_stage_total. This compares non-overlapping top-level processor stages; the forward-only model and tracker sub-stage measurements below those totals explain their composition.

The JSON file contains every measured frame and the corresponding aggregate statistics.
