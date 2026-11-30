# Evaluation Audit

## Dataset inventory

`eval/clips` currently contains **0 physical clip files**. The metadata files agree on 5 filenames:

| Metric | Count |
|---|---:|
| Physical clips | 0 |
| Labels.csv rows | 5 |
| Splits.csv rows | 5 |
| Crash clips | 3 |
| Normal clips | 2 |
| Dev clips | 3 |
| Test clips | 2 |
| Day | 5 |
| CCTV | 5 |
| Dense traffic | 2 |
| Distant | 1 |

Missing physical clips:

- `sample1_crash.mp4`
- `sample2_crash.mp4`
- `sample1_normal_pre.mp4`
- `sample2_normal_pre.mp4`
- `sample1_crash_test.mp4`

There are no extra or missing label/split names: all 5 label rows have a split row and there are no label/split rows without the other metadata. Because the MP4 files are absent, none of the recorded reports can be reproduced as a valid end-to-end run from this checkout.

## Existing run audit

The table below uses the saved `report.json` and `clips.csv` data. Values marked as `all`/`dev`/`test` refer to the split fields present in that saved report. Precision and recall 95% values are Wilson confidence intervals.

| Run | Accident conf | Confirm | Kinematic gate | Static filter | Split | TP | FP | FN | TN | Precision [95% CI] | Recall [95% CI] |
|---|---:|---|---|---|---|---:|---:|---:|---:|---|---|
| `eval_20261125_180448_pytorch_imgsz640` | 0.40 | 0.17 s | off | off | dev | 1 | 0 | 1 | 1 | 1.000 [0.2065, 1.0000] | 0.500 [0.0945, 0.9055] |
| `eval_20261125_180616_pytorch_imgsz960` | 0.40 | 0.17 s | off | off | dev | 1 | 1 | 1 | 0 | 0.500 [0.0945, 0.9055] | 0.500 [0.0945, 0.9055] |
| `eval_20261125_180808_pytorch_imgsz1280` | 0.40 | 0.17 s | off | off | dev | 0 | 0 | 2 | 1 | 0.000 [0.0000, 0.0000] | 0.000 [0.0000, 0.6576] |
| `eval_20261125_181137_pytorch_imgsz640_sahi` | 0.40 | 0.17 s | off | off | dev | 0 | 0 | 2 | 1 | 0.000 [0.0000, 0.0000] | 0.000 [0.0000, 0.6576] |
| `eval_20261125_181450_pytorch_imgsz640_reid` | 0.40 | 0.17 s | off | off | dev | 1 | 0 | 1 | 1 | 1.000 [0.2065, 1.0000] | 0.500 [0.0945, 0.9055] |
| `eval_20261125_181610_pytorch_imgsz640_hits6` | 0.40 | 0.20 s / 6 hits | off | off | dev | 2 | 0 | 0 | 1 | 1.000 [0.3424, 1.0000] | 1.000 [0.3424, 1.0000] |
| `eval_20261125_181726_pytorch_imgsz640_conf50_hits6` | 0.50 | 0.20 s / 6 hits | off | off | dev | 2 | 0 | 0 | 1 | 1.000 [0.3424, 1.0000] | 1.000 [0.3424, 1.0000] |
| `eval_20261125_181842_pytorch_imgsz640` | 0.40 | 0.17 s / 5 hits | off | off | test | 1 | 0 | 0 | 1 | 1.000 [0.2065, 1.0000] | 1.000 [0.2065, 1.0000] |
| `eval_20261125_181911_pytorch_imgsz640_conf40_hits6` | 0.40 | 0.20 s / 6 hits | off | off | test | 1 | 0 | 0 | 1 | 1.000 [0.2065, 1.0000] | 1.000 [0.2065, 1.0000] |
| `eval_20261125_181938_pytorch_imgsz640_conf50_hits6` | 0.50 | 0.20 s / 6 hits | off | off | test | 1 | 0 | 0 | 1 | 1.000 [0.2065, 1.0000] | 1.000 [0.2065, 1.0000] |
| `eval_20261126_161711_pytorch_imgsz640` | 0.40 | 0.17 s | off | off | dev | 1 | 0 | 1 | 1 | 1.000 [0.2065, 1.0000] | 0.500 [0.0945, 0.9055] |
| `eval_20261126_161821_pytorch_imgsz640_static_flag_only` | 0.40 | 0.17 s | off | flag_only | dev | 1 | 0 | 1 | 1 | 1.000 [0.2065, 1.0000] | 0.500 [0.0945, 0.9055] |
| `eval_20261126_161929_pytorch_imgsz640_static_suppress` | 0.40 | 0.17 s | off | suppress | dev | 1 | 0 | 1 | 1 | 1.000 [0.2065, 1.0000] | 0.500 [0.0945, 0.9055] |
| `eval_20261126_162040_pytorch_imgsz640_static_suppress` | 0.40 | 0.17 s | off | suppress | test | 1 | 0 | 0 | 1 | 1.000 [0.2065, 1.0000] | 1.000 [0.2065, 1.0000] |

## Threshold-change justification

Run `eval_20261125_181726_pytorch_imgsz640_conf50_hits6` used **accident_conf 0.50**, **confirm_seconds 0.20**, and **6 hits** on the **dev split**. It reported 2 TP, 0 FP, 0 FN, 1 TN, precision 1.000 [0.3424, 1.0000], and recall 1.000 [0.3424, 1.0000].

The settings were chosen on the dev split, not the test split. The test split was only then reported by separate run `eval_20261125_181938_pytorch_imgsz640_conf50_hits6`, with 1 TP, 0 FP, 0 FN, 1 TN.

However, the evidence is weak: dev has 3 clips and test has 2 clips, the physical MP4 files are missing, and the wide confidence intervals do not establish that the threshold change generalizes. Therefore:

- `baseline` remains the shipped default.
- `conservative` remains available for controlled evaluation.
- No claim of general accuracy is justified.

## Required additional clips

The dataset should include at least 20 crash and 20 normal clips, with explicit coverage of:

- night
- rain
- dense traffic
- parked or towed vehicles
- queues or stop-and-go traffic
- daytime, distant CCTV, and other existing conditions

## Bundle verification

Before manual chunk splitting:

- Main bundle: 544.40 KB (165.71 KB gzip)
- HeroTrafficScene: 807.40 KB (217.68 KB gzip)
- Charts chunk: 442.83 KB (126.14 KB gzip)

After manual chunk splitting:

- Main bundle: 401.90 KB (120.22 KB gzip)
- Three.js vendor: 803.38 KB (216.42 KB gzip)
- Charts vendor: 612.30 KB (178.53 KB gzip)
- Map vendor: 149.76 KB (43.34 KB gzip)
- Lazy HeroTrafficScene implementation: 5.14 KB (2.07 KB gzip)

The 3D scene is imported only by `AnalyzeView` through `React.lazy`. It is not imported or rendered by Live Wall or Focus View.

## Final verification

- Backend tests: 89 passed
- Frontend tests: 76 passed
- Frontend typecheck: passed
- Frontend lint: passed with no warnings
- Frontend production build: passed
