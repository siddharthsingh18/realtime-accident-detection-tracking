# Throughput Option Measurements

These are throughput and output-stability measurements on `assets/sample_traffic.mp4`, not accuracy measurements. Each profile uses 10 warm-up frames followed by 300 measured frames. The source is 30 FPS, 1280x720. ONNX/CoreML values are from the earlier baseline profile; lower input sizes were measured with both PyTorch models using the same requested `imgsz`.

## Current matched-option run

The following profiles were run separately, one after another, on CPU and MPS. Treat the FPS as per-run observations, not causal speedup estimates: profiler stage times drifted substantially over the sequence (for example, CPU vehicle/accident stage means changed from 34/59 ms in the first profile to 71/118 ms in the JPEG-50 profile). This indicates changing machine load or thermal state, so the sequence does not support a reliable relative-throughput conclusion for JPEG quality or preview width.

| Option | CPU FPS | MPS FPS | CPU zones / confirmed observations | MPS zones / confirmed observations | Mean JPEG bytes |
|---|---:|---:|---:|---:|---:|
| 640, full precision, accident every frame (baseline) | 9.69 | 21.60 | 150 / 179 | 150 / 179 | 109,406 |
| Accident model every 2 frames | 15.80 | 25.64 | 150 / 157 | 150 / 157 | 108,656 |
| Accident model every 4 frames | 18.18 | 34.56 | 110 / 35 | 110 / 35 | 104,151 |
| Run accident model only for a vehicle pair within 160 px | 17.37 | 19.61 | 88 / 68 | 88 / 68 | 105,511 |
| JPEG quality 50 | 4.98 | 13.72 | 150 / 179 | 150 / 179 | 70,049 |
| Preview width 960 px | 7.11 | 17.35 | 150 / 179 | 150 / 179 | 69,473 |

`zones / confirmed observations` are only the profiler's output counts on one unlabeled video. They are not true positives, recall, or accuracy. The cadence and proximity gates reduced confirmed-zone output on that sample; those options are not recommended without a labeled dev evaluation. Lower JPEG byte counts for quality 50 and width 960 are measured, but their speed effect is not established by this noisy sequence. Full per-frame data and stage timings are in the matching `throughput-*.json` files.

The first current 640 profile shows the CPU accident stage as the main bottleneck (59.3 ms mean). On MPS the vehicle stage is slightly larger than the accident stage (20.0 ms vs 19.3 ms); these are top-level stages, while the detailed model and tracker timings are nested and should not be summed.

A bounded latest-frame preview queue is now available behind `preview.async_queue` / `async_preview_queue` and remains disabled by default. It moves preview JPEG encoding and WebSocket sending off the inference path and discards a stale queued preview when the consumer falls behind. This queue was not included in the profiles above and has no measured throughput result yet.

## Earlier input-size profiles

| Input size | CPU FPS | CPU change vs 640 | MPS FPS | MPS change vs 640 |
|---:|---:|---:|---:|---:|
| 640 | 13.84 | baseline | 26.42 | baseline |
| 480 | 21.63 | +56.3% | 26.40 | -0.1% |
| 416 | 23.56 | +70.2% | 29.02 | +9.8% |

These are from a separate, earlier run: its 640 baseline was 13.84 FPS CPU / 26.42 FPS MPS, unlike the current 9.69 / 21.60 FPS profile above. The percentages are only within that earlier run and must not be compared to the current option sequence. These reductions affect both the vehicle and accident models. The available labeled evaluation clips are missing, so detection cost and recall for the smaller inputs are unknown. Keep 640 as the shipped default.

## Earlier MPS half-precision profile

In a separate earlier run, Ultralytics `quantize=16` at 640 measured 25.31 FPS in full precision and 33.69 FPS in half precision on the same MPS machine and sample (+33.1%). Per-frame vehicle counts matched for all 300 frames. Zone presence differed on 1 frame, zone status counts differed on 20 frames, and exact zone signatures differed on 151 frames; confirmed-zone presence happened on the same frames in this unlabeled sample. These differences are not evidence of equivalent accuracy. Half precision remains disabled by default and is only accepted for PyTorch on MPS.

## Earlier runtime comparison

The earlier 640 baseline measured PyTorch at 13.84 FPS on CPU and 26.42 FPS on MPS. ONNX Runtime measured 10.80 FPS on CPU and 26.17 FPS on MPS using the CoreML provider. CoreML worked but did not outperform PyTorch MPS in that run.

## Evaluation limitation and decision

`eval/clips/` is absent although the evaluation metadata lists five clips (three crash, two normal; three dev, two test). Therefore no dev accuracy-cost comparison or test run was performed. Neither lower input size nor half precision is recommended for deployment until clips are restored and the dev split is evaluated. The full per-frame profiles are in the adjacent JSON files; the baseline is in [throughput-baseline.md](./throughput-baseline.md).

Keep the shipped settings at 640, full precision, accident inference every frame, no proximity gate, JPEG quality 80, and original preview width until the dataset is restored. Upload processing is offline and analyzes every frame; no test-split or detection-accuracy claims are made here.
