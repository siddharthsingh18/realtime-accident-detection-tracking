# Pipeline Throughput Baseline

- Generated: 2026-11-30T22:19:45.355479+00:00
- Source: `assets/sample_traffic.mp4` (30.00 FPS, 356 frames, 1280x720)
- Measured frames per profile: 300 after 10 warm-up frames
- WebSocket send is measured over a local loopback WebSocket; it does not represent browser rendering.
- ONNX Runtime provider names are recorded per model; MPS runs use CoreML when available.
- Environment: `macOS-27.0-arm64-arm-64bit-Mach-O`, PyTorch 2.14.1, Ultralytics 8.4.215

| Device | Backend | Actual providers | Total FPS | Stage (ms mean / p50 / p95) |
|---|---|---|---:|---|
| cpu | pytorch | `PyTorch; PyTorch` | 13.84 | decode: 0.21/0.19/0.32; preprocessing: 0.84/0.75/1.12; vehicle_model: 18.88/17.61/24.10; accident_model: 41.33/37.94/64.15; tracker_update: 3.14/3.02/3.90; accident_logic: 0.00/0.00/0.00; jpeg_encode: 1.49/1.43/1.92; websocket_send: 2.85/2.77/3.55; vehicle total: 23.19/21.70/29.21; accident total: 42.13/38.70/64.93; render total: 3.65/2.70/3.40; process wall: 69.20/63.11/97.19 |
| mps | pytorch | `PyTorch; PyTorch` | 26.42 | decode: 0.25/0.19/0.38; preprocessing: 1.87/1.77/2.51; vehicle_model: 8.61/7.21/12.62; accident_model: 13.87/10.57/23.15; tracker_update: 2.91/2.83/3.41; accident_logic: 0.00/0.00/0.00; jpeg_encode: 1.35/1.30/1.56; websocket_send: 2.58/2.55/2.99; vehicle total: 16.35/15.00/21.11; accident total: 15.96/12.75/26.60; render total: 2.49/2.45/3.01; process wall: 35.01/29.89/51.13 |
| cpu | onnx | `CPUExecutionProvider; CPUExecutionProvider` | 10.80 | decode: 0.35/0.29/0.55; preprocessing: 2.34/1.93/4.77; vehicle_model: 20.28/18.93/26.89; accident_model: 53.91/51.48/70.04; tracker_update: 4.56/4.23/6.66; accident_logic: 0.01/0.00/0.10; jpeg_encode: 2.33/2.44/2.85; websocket_send: 4.13/4.13/4.71; vehicle total: 27.20/25.40/37.04; accident total: 55.93/53.20/72.92; render total: 4.37/4.20/5.70; process wall: 88.10/84.40/107.95 |
| mps | onnx | `CoreMLExecutionProvider,CPUExecutionProvider; CoreMLExecutionProvider,CPUExecutionProvider` | 26.17 | decode: 0.22/0.19/0.39; preprocessing: 2.13/2.10/2.67; vehicle_model: 6.92/6.74/8.77; accident_model: 15.52/15.91/20.29; tracker_update: 3.08/3.00/3.81; accident_logic: 0.00/0.00/0.00; jpeg_encode: 1.41/1.39/1.58; websocket_send: 2.73/2.68/3.10; vehicle total: 14.77/14.65/17.51; accident total: 17.67/17.65/22.90; render total: 2.59/2.50/3.20; process wall: 35.24/35.12/43.60 |

The stage measurements are individual instrumented timings and may overlap: preprocessing is part of the model calls, while tracker update is part of the end-to-end vehicle stage. Do not sum the stage columns to estimate wall time.

Measured dominant pipeline stage: cpu/pytorch: accident_stage_total; mps/pytorch: vehicle_stage_total; cpu/onnx: accident_stage_total; mps/onnx: accident_stage_total. This compares non-overlapping top-level processor stages; the forward-only model and tracker sub-stage measurements below those totals explain their composition.

The JSON file contains every measured frame and the corresponding aggregate statistics.
