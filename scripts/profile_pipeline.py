#!/usr/bin/env python3
"""Profile the real-time pipeline by stage on a fixed sample video."""

import argparse
import asyncio
import hashlib
import json
import os
import platform
import statistics
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

import cv2
import numpy as np
import torch
import ultralytics
import onnxruntime
from websockets.asyncio.client import connect
from websockets.asyncio.server import serve

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from api.models import PipelineSettings
from api.processor import FrameProcessor
from api import db
from api.notifications import dispatcher as notification_dispatcher
from src import resolve_fps
from ultralytics import YOLO
from ultralytics.engine.predictor import BasePredictor


DEFAULT_VIDEO = ROOT / "assets" / "sample_traffic.mp4"
DEFAULT_JSON = ROOT / "docs" / "benchmarks" / "throughput-baseline.json"
DEFAULT_MARKDOWN = ROOT / "docs" / "benchmarks" / "throughput-baseline.md"
STAGES = (
    "decode_ms",
    "preprocessing_ms",
    "vehicle_model_ms",
    "accident_model_ms",
    "tracker_update_ms",
    "accident_logic_ms",
    "jpeg_encode_ms",
    "websocket_send_ms",
)


class StageRecorder:
    def __init__(self) -> None:
        self.recording = False
        self.current: dict[str, float] | None = None

    def add(self, stage: str, duration_ms: float) -> None:
        if self.recording and self.current is not None:
            self.current[stage] = self.current.get(stage, 0.0) + duration_ms


def synchronize(device: str) -> None:
    if device == "mps":
        torch.mps.synchronize()


def model_kind(predictor: BasePredictor) -> str:
    path = str(getattr(predictor.model, "pt_path", "") or getattr(predictor.args, "model", ""))
    if "accident" in path.lower():
        return "accident"
    if getattr(predictor.args, "mode", "") == "track":
        return "vehicle"
    if "yolo11n" in path.lower():
        return "vehicle"
    return "accident"


def install_predictor_timers(recorder: StageRecorder, device: str) -> Callable[[], None]:
    originals = {
        "preprocess": BasePredictor.preprocess,
        "inference": BasePredictor.inference,
    }

    def timed(method_name: str, original: Callable[..., Any]) -> Callable[..., Any]:
        def wrapper(predictor: BasePredictor, *args: Any, **kwargs: Any) -> Any:
            kind = model_kind(predictor)
            synchronize(device)
            started = time.perf_counter()
            result = original(predictor, *args, **kwargs)
            synchronize(device)
            duration_ms = (time.perf_counter() - started) * 1000
            if method_name == "preprocess":
                recorder.add("preprocessing_ms", duration_ms)
            else:
                recorder.add(f"{kind}_model_ms", duration_ms)
            return result

        return wrapper

    BasePredictor.preprocess = timed("preprocess", originals["preprocess"])
    BasePredictor.inference = timed("inference", originals["inference"])

    def restore() -> None:
        BasePredictor.preprocess = originals["preprocess"]
        BasePredictor.inference = originals["inference"]

    return restore


def instrument_tracker(processor: FrameProcessor, recorder: StageRecorder, device: str) -> None:
    predictor = getattr(processor.tracker.model, "predictor", None)
    if predictor is None:
        return
    for tracker in getattr(predictor, "trackers", []):
        if getattr(tracker, "_pipeline_profile_wrapped", False):
            continue
        original_update = tracker.update

        def timed_update(*args: Any, _original: Callable[..., Any] = original_update, **kwargs: Any) -> Any:
            synchronize(device)
            started = time.perf_counter()
            result = _original(*args, **kwargs)
            synchronize(device)
            recorder.add("tracker_update_ms", (time.perf_counter() - started) * 1000)
            return result

        tracker.update = timed_update
        tracker._pipeline_profile_wrapped = True


def export_onnx_models() -> dict[str, str]:
    exports: dict[str, str] = {}
    for name in ("accident_yolo11s", "yolo11n"):
        onnx_path = ROOT / "models" / f"{name}.onnx"
        if onnx_path.is_file():
            exports[name] = str(onnx_path)
            continue
        weights_path = ROOT / "models" / f"{name}.pt"
        model = YOLO(str(weights_path))
        result = model.export(format="onnx", imgsz=640, device="cpu", dynamic=False, half=False)
        exported = Path(str(result))
        if not exported.is_file():
            raise RuntimeError(f"ONNX export for {name} did not create a file: {result}")
        if exported.resolve() != onnx_path.resolve():
            exported.replace(onnx_path)
        exports[name] = str(onnx_path)
    return exports


def actual_providers(processor: FrameProcessor, backend_name: str, device: str) -> list[list[str]]:
    if backend_name == "pytorch":
        return [["PyTorch"], ["PyTorch"]]
    models = (
        processor.detector.accident_model,
        processor.tracker.model,
    )
    providers = []
    for model in models:
        backend = getattr(getattr(model, "predictor", None), "model", None)
        session = getattr(backend, "session", None)
        providers.append(session.get_providers() if session is not None else [])
    return providers


def summarize(samples: list[dict[str, Any]]) -> dict[str, dict[str, float]]:
    summary: dict[str, dict[str, float]] = {}
    aggregate_stages = STAGES + (
        "vehicle_stage_total_ms",
        "accident_stage_total_ms",
        "render_stage_total_ms",
        "process_wall_ms",
    )
    for stage in aggregate_stages:
        values = [float(row[stage]) for row in samples]
        summary[stage] = {
            "mean": statistics.fmean(values),
            "p50": statistics.median(values),
            "p95": float(np.percentile(values, 95)),
        }
    return summary


async def run_profile(
    device: str,
    backend: str,
    imgsz: int,
    half_precision: bool,
    accident_interval: int,
    vehicle_distance_px: float,
    jpeg_quality: int,
    preview_max_width: int,
    video_path: Path,
    measured_frames: int,
    warmup_frames: int,
) -> dict[str, Any]:
    if device == "mps" and not torch.backends.mps.is_available():
        raise RuntimeError("MPS requested but unavailable")

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"Could not open sample video: {video_path}")

    fps = resolve_fps(cap.get(cv2.CAP_PROP_FPS))
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    if total_frames < warmup_frames + measured_frames:
        cap.release()
        raise ValueError(
            f"Need {warmup_frames + measured_frames} frames, but {video_path.name} has {total_frames}"
        )

    settings = PipelineSettings(
        device=device,
        inference_backend=backend,
        imgsz=imgsz,
        half_precision=half_precision,
        accident_inference_interval=accident_interval,
        accident_min_vehicle_distance_px=vehicle_distance_px,
        preview_jpeg_quality=jpeg_quality,
        preview_max_width=preview_max_width,
        accident_conf=0.40,
        vehicle_conf=0.35,
    )
    processor = FrameProcessor(
        settings=settings,
        fps=fps,
        total_frames=total_frames,
        camera_id="cam_profile",
        session_id=f"profile_{backend}_{device}",
    )
    processor.ring_buffer.capture_snapshot = lambda *_args, **_kwargs: ""
    processor.ring_buffer.schedule_clip_capture = lambda *_args, **_kwargs: None
    recorder = StageRecorder()
    restore_predictors = install_predictor_timers(recorder, device)
    original_imencode = cv2.imencode
    original_insert_incident = db.insert_incident
    original_update_cleared = db.update_incident_cleared
    original_get_dispatcher = notification_dispatcher.get_dispatcher

    class NoopDispatcher:
        def dispatch_async(self, *_args: Any, **_kwargs: Any) -> None:
            return None

    db.insert_incident = lambda *_args, **_kwargs: None
    db.update_incident_cleared = lambda *_args, **_kwargs: None
    notification_dispatcher.get_dispatcher = lambda: NoopDispatcher()

    def timed_imencode(*args: Any, **kwargs: Any) -> Any:
        started = time.perf_counter()
        result = original_imencode(*args, **kwargs)
        recorder.add("jpeg_encode_ms", (time.perf_counter() - started) * 1000)
        return result

    cv2.imencode = timed_imencode
    samples: list[dict[str, Any]] = []
    measured_started: float | None = None
    measured_elapsed = 0.0
    completed_frames = 0
    provider_lists: list[list[str]] = []

    async def discard_messages(connection: Any) -> None:
        async for _ in connection:
            pass

    try:
        async with serve(discard_messages, "127.0.0.1", 0) as server:
            port = server.sockets[0].getsockname()[1]
            async with connect(f"ws://127.0.0.1:{port}") as websocket:
                for frame_idx in range(warmup_frames + measured_frames):
                    recorder.current = {stage: 0.0 for stage in STAGES}
                    recorder.recording = frame_idx >= warmup_frames
                    if frame_idx == warmup_frames:
                        measured_started = time.perf_counter()

                    decode_started = time.perf_counter()
                    ret, frame = cap.read()
                    decode_ms = (time.perf_counter() - decode_started) * 1000
                    if not ret or frame is None:
                        raise RuntimeError(f"Sample video ended at frame {frame_idx}")
                    recorder.add("decode_ms", decode_ms)

                    process_started = time.perf_counter()
                    jpeg_bytes, telemetry, _ = await asyncio.to_thread(
                        processor.process,
                        frame,
                        int(frame_idx / fps * 1000),
                        frame_idx,
                        fps,
                        frame_idx / fps,
                    )
                    process_wall_ms = (time.perf_counter() - process_started) * 1000
                    recorder.add("accident_logic_ms", telemetry.inference_ms.logic)
                    recorder.current["vehicle_stage_total_ms"] = telemetry.inference_ms.vehicle
                    recorder.current["accident_stage_total_ms"] = telemetry.inference_ms.accident
                    recorder.current["render_stage_total_ms"] = telemetry.inference_ms.render

                    tracker_started = time.perf_counter()
                    send_payload = telemetry.model_dump_json()
                    await websocket.send(send_payload)
                    await websocket.send(jpeg_bytes)
                    websocket_send_ms = (time.perf_counter() - tracker_started) * 1000
                    recorder.add("websocket_send_ms", websocket_send_ms)
                    recorder.current["process_wall_ms"] = process_wall_ms
                    recorder.current["video_frame_idx"] = frame_idx
                    recorder.current["output_signature"] = {
                        "vehicle_count": telemetry.vehicles_in_frame,
                        "preview_width": telemetry.frame_size.w,
                        "preview_height": telemetry.frame_size.h,
                        "zones": [
                            {
                                "status": zone.status,
                                "bbox": [round(value, 2) for value in zone.bbox],
                                "confidence": round(zone.conf, 4),
                            }
                            for zone in telemetry.zones
                        ],
                    }
                    recorder.current["jpeg_bytes"] = len(jpeg_bytes)

                    if frame_idx == warmup_frames:
                        provider_lists = actual_providers(processor, backend, device)
                    if recorder.recording:
                        samples.append(recorder.current.copy())
                        completed_frames += 1
                    instrument_tracker(processor, recorder, device)
        if measured_started is not None:
            measured_elapsed = time.perf_counter() - measured_started

    finally:
        recorder.recording = False
        cv2.imencode = original_imencode
        db.insert_incident = original_insert_incident
        db.update_incident_cleared = original_update_cleared
        notification_dispatcher.get_dispatcher = original_get_dispatcher
        restore_predictors()
        cap.release()

    return {
        "device": device,
        "backend": backend,
        "imgsz": imgsz,
        "half_precision": half_precision,
        "accident_inference_interval": accident_interval,
        "accident_min_vehicle_distance_px": vehicle_distance_px,
        "preview_jpeg_quality": jpeg_quality,
        "preview_max_width": preview_max_width,
        "providers": provider_lists,
        "video": str(video_path.relative_to(ROOT)),
        "source_fps": fps,
        "source_total_frames": total_frames,
        "warmup_frames": warmup_frames,
        "measured_frames": completed_frames,
        "measured_elapsed_seconds": measured_elapsed,
        "effective_pipeline_fps": completed_frames / measured_elapsed if measured_elapsed else 0.0,
        "output_summary": {
            "frames_with_vehicles": sum(
                sample["output_signature"]["vehicle_count"] > 0 for sample in samples
            ),
            "vehicle_detections": sum(
                sample["output_signature"]["vehicle_count"] for sample in samples
            ),
            "frames_with_zones": sum(
                bool(sample["output_signature"]["zones"]) for sample in samples
            ),
            "confirmed_zone_observations": sum(
                zone["status"] in ("ACTIVE", "MAINTAINED")
                for sample in samples
                for zone in sample["output_signature"]["zones"]
            ),
            "mean_jpeg_bytes": statistics.fmean(
                sample["jpeg_bytes"] for sample in samples
            ),
        },
        "summary_ms": summarize(samples),
        "per_frame": samples,
    }


def render_markdown(report: dict[str, Any]) -> str:
    lines = [
        f"# {report.get('title', 'Pipeline Throughput Profile')}",
        "",
        f"- Generated: {report['generated_at']}",
        f"- Source: `{report['video']['path']}` ({report['video']['fps']:.2f} FPS, "
        f"{report['video']['frame_count']} frames, {report['video']['width']}x{report['video']['height']})",
        f"- Measured frames per profile: {report['measured_frames']} after "
        f"{report['warmup_frames']} warm-up frames",
        "- WebSocket send is measured over a local loopback WebSocket; it does not represent browser rendering.",
        "- ONNX Runtime provider names are recorded per model; MPS runs use CoreML when available.",
        f"- Environment: `{report['environment']['platform']}`, PyTorch {report['environment']['torch']}, "
        f"Ultralytics {report['environment']['ultralytics']}",
        "",
        "| Device | Backend | Actual providers | Total FPS | Stage (ms mean / p50 / p95) |",
        "|---|---|---|---:|---|",
    ]
    for profile in report["profiles"]:
        if "error" in profile:
            lines.append(
                f"| {profile['device']} | {profile['backend']} | unavailable | — | {profile['error']} |"
            )
            continue
        provider_text = "; ".join(
            ",".join(providers) if providers else "not initialized"
            for providers in profile["providers"]
        )
        stages = []
        for stage in STAGES:
            values = profile["summary_ms"][stage]
            stages.append(f"{stage.removesuffix('_ms')}: {values['mean']:.2f}/{values['p50']:.2f}/{values['p95']:.2f}")
        for stage, label in (
            ("vehicle_stage_total_ms", "vehicle total"),
            ("accident_stage_total_ms", "accident total"),
            ("render_stage_total_ms", "render total"),
            ("process_wall_ms", "process wall"),
        ):
            values = profile["summary_ms"][stage]
            stages.append(
                f"{label}: {values['mean']:.2f}/{values['p50']:.2f}/{values['p95']:.2f}"
            )
        lines.append(
            f"| {profile['device']} | {profile['backend']} ({profile.get('imgsz', 640)}, "
            f"half={profile.get('half_precision', False)}, accident_every="
            f"{profile.get('accident_inference_interval', 1)}, close_pair_px="
            f"{profile.get('accident_min_vehicle_distance_px', 0)}, jpeg="
            f"{profile.get('preview_jpeg_quality', 80)}, preview_w="
            f"{profile.get('preview_max_width', 0)}) | `{provider_text}` | "
            f"{profile['effective_pipeline_fps']:.2f} | {'; '.join(stages)} |"
        )
        output = profile["output_summary"]
        lines.append(
            f"- {profile['device']}/{profile['backend']} (imgsz={profile.get('imgsz', 640)}, "
            f"half={profile.get('half_precision', False)}, accident_every="
            f"{profile.get('accident_inference_interval', 1)}) outputs: "
            f"{output['vehicle_detections']} tracked-vehicle observations across "
            f"{output['frames_with_vehicles']} frames; {output['frames_with_zones']} frames "
            f"with zones and {output['confirmed_zone_observations']} confirmed-zone observations; "
            f"mean preview JPEG {output['mean_jpeg_bytes']:.0f} bytes."
        )
        candidate_stages = (
            "vehicle_stage_total_ms",
            "accident_stage_total_ms",
            "accident_logic_ms",
            "render_stage_total_ms",
        )
        bottleneck = max(
            candidate_stages,
            key=lambda stage: profile["summary_ms"][stage]["mean"],
        )
        profile["measured_bottleneck"] = bottleneck
    bottleneck_summary = "; ".join(
        f"{profile['device']}/{profile['backend']}: {profile['measured_bottleneck'].removesuffix('_ms')}"
        for profile in report["profiles"]
        if "measured_bottleneck" in profile
    )
    lines.extend(
        [
            "",
            "The stage measurements are individual instrumented timings and may overlap: preprocessing is part of "
            "the model calls, while tracker update is part of the end-to-end vehicle stage. Do not sum the stage "
            "columns to estimate wall time.",
            "",
            f"Measured dominant pipeline stage: {bottleneck_summary}. This compares non-overlapping top-level "
            "processor stages; the forward-only model and tracker sub-stage measurements below those totals "
            "explain their composition.",
            "",
            "The JSON file contains every measured frame and the corresponding aggregate statistics.",
            "",
        ]
    )
    return "\n".join(lines)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--video", type=Path, default=DEFAULT_VIDEO)
    parser.add_argument("--frames", type=int, default=300, help="Measured frames after warm-up")
    parser.add_argument("--warmup", type=int, default=10)
    parser.add_argument("--imgsz", type=int, choices=(416, 480, 640), default=640)
    parser.add_argument("--half-precision", action="store_true")
    parser.add_argument("--accident-interval", type=int, default=1)
    parser.add_argument("--vehicle-distance-px", type=float, default=0.0)
    parser.add_argument("--jpeg-quality", type=int, default=80)
    parser.add_argument("--preview-max-width", type=int, default=0)
    parser.add_argument("--devices", nargs="+", choices=("cpu", "mps"), default=("cpu", "mps"))
    parser.add_argument("--backends", nargs="+", choices=("pytorch", "onnx"), default=("pytorch", "onnx"))
    parser.add_argument("--json", type=Path, default=DEFAULT_JSON)
    parser.add_argument("--markdown", type=Path, default=DEFAULT_MARKDOWN)
    parser.add_argument("--title", default="Pipeline Throughput Profile")
    parser.add_argument("--skip-onnx-export", action="store_true")
    return parser.parse_args()


async def main() -> None:
    args = parse_args()
    video_path = args.video.resolve()
    if args.frames < 300:
        raise ValueError("--frames must be at least 300")
    if not video_path.is_file():
        raise FileNotFoundError(f"Profile video does not exist: {video_path}")

    exports: dict[str, str] = {}
    if "onnx" in args.backends and not args.skip_onnx_export:
        exports = export_onnx_models()

    video_hash = hashlib.sha256(video_path.read_bytes()).hexdigest()
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"Could not open video: {video_path}")
    video_meta = {
        "path": str(video_path.relative_to(ROOT)) if video_path.is_relative_to(ROOT) else str(video_path),
        "sha256": video_hash,
        "fps": resolve_fps(cap.get(cv2.CAP_PROP_FPS)),
        "frame_count": int(cap.get(cv2.CAP_PROP_FRAME_COUNT)),
        "width": int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)),
        "height": int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)),
    }
    cap.release()

    profiles: list[dict[str, Any]] = []
    for backend in args.backends:
        if backend == "onnx" and not exports:
            missing = [
                ROOT / "models" / "accident_yolo11s.onnx",
                ROOT / "models" / "yolo11n.onnx",
            ]
            if not all(path.is_file() for path in missing):
                profiles.extend(
                    {
                        "device": device,
                        "backend": backend,
                        "error": "ONNX model exports are missing and export was skipped",
                    }
                    for device in args.devices
                )
                continue
        for device in args.devices:
            print(f"Profiling {backend} on {device} ({args.frames} measured frames)...", flush=True)
            try:
                profile = await run_profile(
                    device=device,
                    backend=backend,
                    imgsz=args.imgsz,
                    half_precision=args.half_precision,
                    accident_interval=args.accident_interval,
                    vehicle_distance_px=args.vehicle_distance_px,
                    jpeg_quality=args.jpeg_quality,
                    preview_max_width=args.preview_max_width,
                    video_path=video_path,
                    measured_frames=args.frames,
                    warmup_frames=args.warmup,
                )
            except Exception as exc:
                profile = {
                    "device": device,
                    "backend": backend,
                    "imgsz": args.imgsz,
                    "half_precision": args.half_precision,
                    "accident_inference_interval": args.accident_interval,
                    "accident_min_vehicle_distance_px": args.vehicle_distance_px,
                    "preview_jpeg_quality": args.jpeg_quality,
                    "preview_max_width": args.preview_max_width,
                    "error": f"{type(exc).__name__}: {exc}",
                }
            profiles.append(profile)
            print(
                f"Completed {backend}/{device}: "
                f"{profile.get('effective_pipeline_fps', 0.0):.2f} FPS"
                if "error" not in profile
                else f"Unavailable {backend}/{device}: {profile['error']}",
                flush=True,
            )

    report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "title": args.title,
        "environment": {
            "platform": platform.platform(),
            "torch": torch.__version__,
            "ultralytics": ultralytics.__version__,
            "onnxruntime": onnxruntime.__version__,
        },
        "video": video_meta,
        "warmup_frames": args.warmup,
        "measured_frames": args.frames,
        "onnx_exports": exports,
        "profiles": profiles,
    }
    args.json.parent.mkdir(parents=True, exist_ok=True)
    args.markdown.parent.mkdir(parents=True, exist_ok=True)
    markdown = render_markdown(report)
    args.json.write_text(json.dumps(report, indent=2), encoding="utf-8")
    args.markdown.write_text(markdown, encoding="utf-8")
    print(f"Wrote {args.json} and {args.markdown}")


if __name__ == "__main__":
    asyncio.run(main())
