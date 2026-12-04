# Accident Detection & Vehicle Tracking System

<div align="center"> 
  <img src="assets/banner.png" width="750" alt="banner" style="border-radius: 10px;"> 
</div>

<br>

[![Python](https://img.shields.io/badge/Python-3.14%2B-blue.svg)](https://www.python.org/)
[![YOLO](https://img.shields.io/badge/YOLO-Ultralytics-00FFFF.svg)](https://github.com/ultralytics/ultralytics)
[![OpenCV](https://img.shields.io/badge/OpenCV-Computer%20Vision-red.svg)](https://opencv.org/)
[![BoT-SORT](https://img.shields.io/badge/Tracker-BoT--SORT-orange.svg)](https://github.com/NirAharon/BoT-SORT)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115%2B-009688.svg)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-18.3-61DAFB.svg)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6.svg)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-5.4-646CFF.svg)](https://vitejs.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

An intelligent, real-time traffic monitoring and incident surveillance system built using **Ultralytics YOLO**, **BoT-SORT tracking**, **FastAPI**, **React 18 + TypeScript**, and **OpenCV**. The platform orchestrates dual deep learning inference, multi-object trajectory tracking, a multi-frame confirmation state machine, ground-plane Time-to-Collision (TTC) / deceleration gating, and an operator-grade Incident Command Console.

<p align="center">
  <b>Scenario 1: Vehicle Collision Dynamics & Alert Trigger</b><br/>
  <img src="assets/demo_1.gif" alt="Accident Detection Demo 1" width="750"/>
</p>

<p align="center">
  <b>Scenario 2: Multi-Vehicle Incident & Traffic Collision Surveillance</b><br/>
  <img src="assets/demo_2.gif" alt="Accident Detection Demo 2" width="750"/>
</p>

---

## Key Capabilities

- **Dual Deep Learning Inference**: Concurrent execution of YOLO11n for road transport object detection and custom accident detection (`pytorch` or `onnx` runtime, optional SAHI sliced inference). The accident model architecture is reported only when checkpoint metadata identifies it.
- **Persistent Vehicle Tracking**: BoT-SORT multi-object tracking assigning stable track IDs with velocity estimation, motion trails, and optional ReID.
- **Ground-Plane Kinematic Collision Gating & Static-Wreck Filtering**: Perspective homography calibration translating pixel bounding boxes into real-world coordinates ($m$, $m/s$, $km/h$), tracking pairwise closing speed, Time-to-Collision ($TTC = d / v_{\text{closing}}$), peak deceleration ($m/s^2$), speed drop before vs. after contact, and optional static-wreck false-alarm suppression (`static_filter`).
- **Queued Traffic Suppression Rule**: Prevents false alarms when bumper-to-bumper vehicles in slow-moving traffic overlap without kinematic crash signatures.
- **Multi-Frame State Machine**: `TENTATIVE -> ACTIVE -> MAINTAINED -> removed` lifecycle absorbing momentary occlusion and transient detector noise.
- **Live Road CCTV & Public Camera Ingestion**: SSRF-hardened RTSP/HTTP(S) stream ingestion, optional TfL JamCams and Caltrans CWWP2 importers, honest `feed_kind` labeling (`live_stream`, `looping_clip`, `snapshot`, `local_file`), looping-clip reset/dedupe, snapshot single-frame mode, and secret URL redaction.
- **High-Performance Incident Command Console**: React 18 + Vite frontend with scoped Zustand subscriptions, event-driven vector overlay canvas, 3-tier GPU effects throttling, sub-frame telemetry HUD, interactive GIS map, and 60-second in-memory ring-buffer scrubber.
- **Incident Audit, Dossiers & Multi-Channel Alerts**: Virtualized review queue with single-key operator verdicts (`T`/`F`/`U`), J/K navigation, A4 PDF/JSON/CAP 1.2 XML/ZIP evidence dossiers, and optional Telegram/Slack/SMTP/Webhook dispatch (disabled by default for external feeds).

---

## System Architecture & Workflow

```mermaid
flowchart TD
    A["Video Input / CCTV / RTSP Stream"] --> B["Frame Acquisition & Decoder Lock"]
    B --> C["Pretrained YOLO11n Vehicle Detector"]
    B --> D["Custom-Trained Accident Detector"]
    
    C --> E["BoT-SORT Multi-Object Tracker"]
    E --> F["Vehicle Trajectories & State History"]
    
    F --> G["Camera Homography Calibration<br/>(Ground-Plane Meters & Speeds)"]
    G --> H["Kinematic Collision Gate<br/>(TTC, Deceleration, Speed Drop)"]
    D --> I["Accident Class Integrity Filter"]
    
    H --> J["Candidate Collision Merging"]
    I --> J
    
    J --> K["Confirmation State Machine<br/>(TENTATIVE ➔ ACTIVE ➔ MAINTAINED)"]
    K --> L{"Confirmed Active Incident?<br/>Hits in Window ≥ confirm_hits"}
    L -- No --> M["Retain as TENTATIVE / Drop if lost > grace"]
    L -- Yes --> N["Confirmed Incident Zone<br/>(ACTIVE / MAINTAINED)"]
    
    F --> O["Spatial Containment & IoU Matching"]
    N --> O
    
    O --> P["Suppress Normal Vehicle Labels inside Hazard Zone"]
    P --> Q["Trigger Audio/Visual Emergency Alert"]
    Q --> R["Annotated Video Stream + Sub-frame Telemetry WebSocket"]
```

---

## Repository Structure

```text
realtime-accident-detection-tracking/
├── config.yaml              # Master configuration (presets, models, tracker, kinematics, gates, dossier)
├── .env.example             # Environment template (API_TOKEN, CORS, notifications, TfL/feed guardrails)
├── main.py                  # CLI batch processing entry point
├── app.py                   # Streamlit web dashboard fallback (legacy)
├── requirements.txt         # Python backend dependencies
├── pyproject.toml           # Python packaging and test configuration
├── README.md                # Comprehensive project documentation
├── LICENSE                  # MIT License
│
├── api/                     # FastAPI REST, SSE & WebSocket backend
│   ├── main.py              # FastAPI application entry point, auth, CORS, WebSockets
│   ├── models.py            # Pydantic v2 schemas (telemetry, cameras, feed_kind, dossiers, eval)
│   ├── db.py                # SQLite persistence for cameras, incidents, verdicts & audit logs
│   ├── processor.py         # Reusable FrameProcessor extracting pipeline from main.py
│   ├── session_manager.py   # Session lifecycle, 4-session concurrency cap, SSRF & URL redaction
│   ├── public_cameras.py    # TfL JamCams / Caltrans CWWP2 importers, SSRF validator, caching & backoff
│   ├── dossier.py           # On-demand A4 PDF, JSON, CAP 1.2 XML & ZIP evidence dossier builder
│   ├── evidence.py          # Pre/post-roll clip & snapshot capture with external-feed safety gates
│   ├── compare.py           # Side-by-side profile A/B simulation runner
│   ├── sse.py               # Server-Sent Events (SSE) alert stream manager
│   ├── range_response.py    # HTTP 206 Partial Content / Range header streaming
│   ├── routes_*.py          # Modular routers (cameras, compare, demos, eval, incidents, notifications)
│   └── notifications/       # Telegram, Slack, SMTP email & generic webhook dispatchers
│
├── web/                     # Modern React 18 + TypeScript + Vite frontend
│   ├── src/
│   │   ├── api/             # API client, alert SSE stream & WebSocket streaming manager
│   │   ├── components/      # VectorOverlayCanvas, VideoStage, PublicCameraImportModal, FeedKindBadge...
│   │   ├── components/3d/   # HeroTrafficScene (lazy-loaded Three.js WebGL spatial scene)
│   │   ├── components/dev/  # PerformanceOverlay (dev-only diagnostic HUD)
│   │   ├── mock/            # Recorded mock telemetry sequence & standalone runner
│   │   ├── pages/           # LiveWall, FocusView, MapView, AnalyzeView, ReviewQueue, IncidentDetail,
│   │   │                    # AnalyticsView, CompareView, CamerasView, SettingsView, EvaluationView, Dashboard
│   │   ├── store/           # Zustand store with fine-grained scoped selectors
│   │   ├── utils/           # Bounded frame ring buffer, perfMonitor, audio synthesizer, notifications
│   │   └── test/            # Vitest + React Testing Library suites (18 test files, 82 tests)
│   ├── scripts/             # Playwright benchmark, GIS verification & screenshot capture runners
│   ├── package.json
│   └── vite.config.ts
│
├── models/                  # Model weights directory
│   ├── accident_yolo11s.pt  # Custom accident weights (architecture confirmed from checkpoint metadata)
│   └── yolo11n.pt           # Pretrained COCO vehicle detection weights
│
├── src/                     # Core modular computer vision engine
│   ├── __init__.py          # Clean public package API
│   ├── detector.py          # Dual YOLO loader (PyTorch/ONNX), SAHI sliced inference & integrity filter
│   ├── tracker.py           # BoT-SORT tracking integration with persistent IDs
│   ├── accident_logic.py    # State machine, IoU matching, static-wreck filter & vehicle suppression
│   ├── calibration.py       # Ground-plane homography & perspective transformations
│   ├── kinematics.py        # Ground-plane velocity, acceleration, TTC & speed drop calculations
│   └── visualizer.py        # OpenCV annotation overlays, alert banners & HUD telemetry
│
├── scripts/                 # CLI tooling & verification utilities
│   ├── import_public_cameras.py  # Controlled public camera importer/remover (default 5, max 10)
│   ├── seed_demo_cameras.py      # Synthetic demo camera seeder
│   ├── generate_sample_dossier.py # Sample A4 PDF dossier generator
│   ├── evaluate.py / metrics.py  # Offline clip evaluation & Wilson CI reporting
│   ├── calibrate_camera.py       # Interactive homography calibration tool
│   ├── benchmark.py / profile_pipeline.py # Throughput & latency profiling
│   └── export_models.py / verify_parity.py # ONNX export & parity verification
│
├── docs/                    # Documentation & evaluation artifacts
│   ├── data-sources.md      # Official public road-camera terms, attribution & polling guardrails
│   ├── eval-audit.md        # Evaluation dataset inventory, run audit & bundle verification
│   ├── benchmarks/          # Reproducible before/after frontend benchmark data
│   ├── design/              # UI audit, before/after & design system documentation
│   └── screenshots/         # Console screenshots & visual tour
│
└── tests/                   # Automated backend test suite (140 pytest tests across 13 files)
    ├── test_accident_logic.py     # 24 tests for state machine, kinematics, IoU, timeouts
    ├── test_api.py                # 17 tests for FastAPI REST routes, upload & range streaming
    ├── test_api_v2.py             # 10 tests for sessions, cameras & WebSocket flows
    ├── test_calibration.py        # 6 tests for homography & ground-plane projection
    ├── test_detector_device.py    # 5 tests for device selection & detector initialization
    ├── test_dossier.py            # 9 tests for PDF, JSON, CAP XML & ZIP dossier generation
    ├── test_kinematics.py         # 8 tests for velocity smoothing, TTC & deceleration
    ├── test_live_streams.py       # 32 tests for SSRF DNS/IP checks, URL redaction, feed_kind & CLI cap
    ├── test_metrics.py            # 10 tests for evaluation & benchmark scoring
    ├── test_notifications.py      # 7 tests for multi-channel dispatch & cooldowns
    ├── test_rtsp_reliability.py   # 2 tests for RTSP reconnect & stream resilience
    ├── test_static_wreck_filter.py# 7 tests for stationary-wreck false-alarm suppression
    └── test_video_playback.py     # 3 tests for video decoding & playback handling
```

---

## Incident Command Console & Operator Experience

<p align="center">
  <img src="docs/screenshots/live_wall.png" alt="Incident Command Console - Live Wall" width="750"/>
</p>

The platform features an operator-grade **Incident Command Console** designed for keyboard-first CCTV surveillance, rapid alert verification, and auditability:

- **Live Wall (`/`)**: 1, 2, or 4-tile grid supporting multi-camera operations. Features "Alerts First" dynamic sorting that floats cameras with confirmed hazards to the top, `FeedKindBadge` indicators for non-live feeds (`Looping Clip` / `Snapshot`), attribution footers, and one-click camera isolation.
- **Focus View (`/camera/:id`)**: Tactical single-camera console featuring sub-frame vector rendering (motion trails, ghost vehicle outlines, speed vectors, hazard brackets), hover inspector popover, and a **60-second in-memory timeline scrubber** capped at 300 frames / 60 MB RAM with instantaneous return to LIVE.
- **Analyze (`/analyze`) & Dashboard (`/dashboard`)**: Offline video upload & batch inspection workspace with lazy-loaded 3D spatial sensor hero scene (`HeroTrafficScene`) and operational KPI overview.
- **Incident Review Queue (`/incidents`)**: Virtualized review queue with single-key operator verdicts (`T` for True Accident, `F` for False Alarm, `U` for Unsure), J/K keyboard navigation, multi-field filtering, 10-second undo window, and CSV export.
- **Incident Detail View (`/incidents/:id`)**: Synchronized H.264 clip player with custom frame-stepping, 0.25x–2.0x playback rates, loop event window (5s pre-roll to 5s post-roll), evidence ZIP package downloader, kinematic telemetry charts, and immutable audit logs.
- **Traffic Analytics (`/analytics`)**: Hourly and daily volume histograms, origin breakdown, and operator-reviewed verdict outcomes with strict honesty caveats (looping-clip and snapshot feeds are excluded from analytics aggregates).
- **A/B Pipeline Comparison (`/compare`) & Evaluation (`/evaluation`)**: Side-by-side simulation runner testing two parameter profiles against identical footage, plus offline evaluation audit viewer.
- **CCTV Network, ROI Editor & Public Camera Importer (`/cameras`)**: Coordinate grid placement map, interactive ignore-region polygon editor to discard nuisance detections server-side, and a **Public Camera Import Modal** for TfL JamCams and Caltrans CWWP2 feeds.
- **Settings (`/settings`)**: Runtime presets, inference backend, session-only `API_TOKEN` storage, notification channel configuration, and model warmup controls.
- **Power Tools**: Global Command Palette (`⌘K`), Keyboard Help Map (`?`), WebAudio synthesized alarm chimes, and dual-language UI (English & Hindi).

### Console Screenshot Gallery

| Live Surveillance Wall | Single Camera Focus View |
|:---:|:---:|
| ![Live Wall](docs/screenshots/live_wall.png) | ![Focus View](docs/screenshots/focus_view.png) |
| **Incident Review Queue** | **Incident Detail & Evidence Player** |
| ![Review Queue](docs/screenshots/review_queue.png) | ![Incident Detail](docs/screenshots/incident_detail.png) |
| **Operator Verdict Analytics** | **Ignore-Region Polygon Editor** |
| ![Analytics](docs/screenshots/analytics_view.png) | ![Cameras](docs/screenshots/cameras_view.png) |
| **GIS Situational Map (Dark Mode)** | **GIS Situational Map (Light Mode)** |
| ![GIS Map Dark](docs/screenshots/map_view_dark.png) | ![GIS Map Light](docs/screenshots/map_view_light.png) |
| **Live Incident Geo-Beacon Alert** | **Incident Evidence Dossier (A4 PDF)** |
| ![GIS Incident Alert](docs/screenshots/map_view_incident_alert.png) | ![Dossier Preview](docs/screenshots/dossier_sample_preview.png) |

---

## Incident Evidence Dossier & Structured Exports

The system provides on-demand generation of comprehensive, legally compliant incident dossiers for municipal safety teams, insurance adjudicators, and traffic investigators:

- **A4 Branded PDF Evidence Report** (`GET /api/incidents/{id}/dossier.pdf`):
  - Formatted for print and archival with incident ID, camera metadata, GPS coordinates, and timestamp with UTC time zone.
  - **Three-Phase Visual Evidence**: Side-by-side photographic snapshots capturing Phase 1 (Pre-impact at $T - 5\text{s}$), Phase 2 (Moment of confirmation at $T_0$), and Phase 3 (Post-impact at $T + 5\text{s}$).
  - **Collision Dynamics Charts**: Dual vector Matplotlib graphs plotting vehicle speed-over-time and deceleration-over-time leading up to impact.
  - **Physical Kinematics Matrix**: Time-to-Collision (TTC), closing speed, peak deceleration, and relative speed drop ($\Delta v$).
  - **Operator Review Log**: Recorded verdict (`True Accident`, `False Alarm`, `Unsure`), investigator notes, and audit timestamps.
  - **Location & Spatial Block**: Coordinate schematic card showing geographic coordinates and camera heading.
  - **Cached On-Demand Generation**: Reports are generated asynchronously and cached on disk (`data/incidents/{id}_dossier.pdf`). The cache is automatically invalidated when an operator updates or amends the verdict.
- **Structured JSON Dossier** (`GET /api/incidents/{id}/dossier.json`):
  - Machine-readable export adhering to Schema v1.0.0 with ISO 8601 timestamps and metric units.
- **OASIS CAP 1.2 XML Alert** (`GET /api/incidents/{id}/dossier.cap.xml`):
  - Standardized Common Alerting Protocol (CAP v1.2) XML payload for interoperability testing.
- **Unified Evidence Archive (.zip)** (`GET /api/incidents/{id}/bundle.zip`):
  - Single-archive bundle packing the PDF dossier, JSON export, CAP XML, three JPEG snapshots, and the synchronized H.264 MP4 clip.

### Privacy & Regulatory Compliance Notice

> [!CAUTION]
> **Privacy-by-Default Policy**: In accordance with municipal surveillance regulations and data privacy frameworks (e.g. GDPR, CCPA), facial features and vehicle license plates are **not** cropped, magnified, or featured by default in generated dossiers.
>
> An opt-in configuration toggle is provided in `config.yaml`:
> ```yaml
> dossier:
>   include_license_plates_and_faces: false  # Default false (privacy preserved)
>   pre_roll_seconds: 5.0                    # Configurable pre-impact buffer
>   post_roll_seconds: 5.0                   # Configurable post-impact buffer
>   attach_to_notifications: false           # Optional PDF email attachment
> ```
> Every generated report carries a mandatory disclaimer: *"Automatically generated detection evidence. Requires human verification."*

### Privacy & External Road-Camera Policy

- **Public cameras depict public roadways**: external feeds (such as TfL JamCams or DOT cameras) can show vehicles and people in public spaces.
- **No individual identification**: this system does not identify people, perform facial recognition, or enable license-plate reading (ALPR/LPR).
- **No republication**: external road-camera footage must not be redistributed or republished. Inspect source terms in [docs/data-sources.md](docs/data-sources.md) before enabling any data persistence.
- **Safe defaults for external feeds**:
  - Outbound notifications (Telegram, Slack, email, webhooks) are **disabled by default** (`EXTERNAL_FEED_ALLOW_ALERTS=false`). When explicitly enabled per camera or via environment configuration, alerts are labeled `"DEMO FEED - real camera, automated detection, unverified"`.
  - Saving evidence clips, snapshots, or dossier PDFs to disk from external feeds is **disabled by default** (`EXTERNAL_FEED_SAVE_EVIDENCE=false`) unless explicitly allowed per source via `EXTERNAL_FEED_ALLOW_EVIDENCE_SOURCES`. Any saved frames under `data/incidents/` remain excluded from git via `.gitignore`.
  - Looping clips and single-frame snapshot feeds are never labeled as live video streams; cameras remain **Idle - open to start analysis** until opened by an operator (up to 4 concurrent sessions).

---

## Interactive GIS Map & Spatial Situational Awareness

The console includes an interactive GIS map view (`/map`) designed for city-wide and multi-corridor surveillance operations:

- **Geo-Referenced Camera Markers**: Live indicators showing camera status (`Incident` [pulsing red beacon], `Online/Streaming` [emerald cyan], `Idle/Offline` [slate]).
- **Field-of-View (FOV) Directional Cones**: Rendered on the map for cameras with a known orientation `heading` (0–360°), providing operators with immediate orientation context.
- **Marker Clustering**: Automatically groups dense camera deployments at zoom levels $\le 12$, maintaining smooth rendering and decluttering the map.
- **Live Incident Pan & Ease**: When a verified collision is detected via WebSocket telemetry, the camera marker flashes red and the map eases smoothly to the incident without interrupting operator pan/zoom interactions.
- **Historical Incident Markers & Time Filtering**: Toggle between `1 h`, `24 h`, and `7 d` historical windows. Severity-coded markers with dual icon + color cues indicate confirmed collisions.
- **Incident Density Heatmap**: Optional heatmap layer highlighting high-risk intersections and collision clusters over the selected time window.
- **Interactive Camera Placement**: Operators can configure or fine-tune camera latitude, longitude, and heading directly in the Cameras console with an interactive Leaflet map pin and coordinate inputs with strict bounds validation (-90..90, -180..180, 0..360°).
- **Zero-Footprint Lazy Loading**: Leaflet and its CSS are dynamically loaded on-demand via `React.lazy()`. The initial bundle size increases by **0 bytes**, and background rendering loops pause when navigating away or switching tabs.
- **Provider fallback and privacy**: Tile errors require three consecutive failed tile loads before switching from the selected provider to OpenStreetMap and then the offline grid. A switch is session-sticky, and a dismissible notice identifies the failed and active providers. Offline grid mode sends no tile requests.

### Tile providers, usage policy, and privacy

> [!IMPORTANT]
> The shared free CARTO and OpenStreetMap tile servers are intended for development and light use and have usage policies, quotas, and availability limits. OpenStreetMap's [tile policy](https://operations.osmfoundation.org/policies/tiles/) requires the official `https://tile.openstreetmap.org/{z}/{x}/{y}.png` URL, visible attribution, and compliant caching. CARTO's [basemap terms and plans](https://carto.com/basemaps/) currently describe keyed tile access and plan limits. A production deployment needs its own contracted tile provider or a self-hosted tile server; check the selected provider's current terms and capacity.
>
> Each external tile request sends the viewer's IP address and normal browser request metadata to the tile provider. The offline Grid mode renders locally and makes no tile network requests.

The map uses OpenStreetMap by default. CARTO Dark, Mapbox style tiles, and MapTiler raster tiles are marked **experimental** until verified with valid provider credentials. Mapbox style tiles use 512-pixel tiles with a Leaflet zoom offset of -1; MapTiler uses its documented 256-pixel XYZ raster endpoint. MapTiler and Mapbox URLs/attribution are configured separately rather than treated as generic XYZ templates. The custom provider accepts only HTTPS URL templates containing `{z}`, `{x}`, and `{y}`. Provider attribution remains displayed on the map.

| Provider | Configuration / tile format | Verification status |
| --- | --- | --- |
| OpenStreetMap | `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, 256 px XYZ | Sample XYZ image request verified (HTTP 200, `image/png`) |
| CARTO Dark | `https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}{r}.png?key=...`, 256 px; retina suffix supported | Experimental; no real CARTO key was available for verification. The previous keyless `dark_all` URL rendered an “API KEY REQUIRED” image with HTTP 200. |
| Mapbox | Styles raster endpoint, 512 px and zoom offset -1 | Experimental; no real Mapbox token was available |
| MapTiler | `maps/{mapId}/256/{z}/{x}/{y}.png?key=...`, 256 px XYZ | Experimental; no real MapTiler key was available |
| Offline grid | Local map background; no tile endpoint | No network requests by design |

Map settings retain the provider selection and a custom tile URL in the current browser session. Custom URLs are masked in the settings field; choosing **Remember on this device** stores the URL in local storage instead. The map dialog explains this before saving.

#### Frontend key handling

Vite embeds **every `VITE_*` environment variable in the public frontend bundle**. Only use provider keys specifically safe for browser exposure, restrict them by site/domain and provider-side URL policy, and never put secret/server-side keys in a `VITE_*` variable. Optional map settings are listed in [`.env.example`](./.env.example); put frontend values in `web/.env`.

### Controlled Public Camera Import & Removal CLI

For importing a bounded set of public road cameras outside the UI (after reviewing [docs/data-sources.md](docs/data-sources.md)):

```bash
# Import up to 5 TfL JamCam feeds (default 5, hard maximum 10; all stay idle until opened)
python scripts/import_public_cameras.py import --provider tfl --limit 5 --mode video

# Import up to 5 Caltrans CWWP2 feeds for a district (e.g., D7)
python scripts/import_public_cameras.py import --provider caltrans --district D7 --limit 5

# Remove previously imported public cameras (by provider or specific --id)
python scripts/import_public_cameras.py remove --provider all
```

### Synthetic Demo Data Seeding Script

For testing and local development, a dedicated script seeds realistic demo cameras across coordinates:

```bash
# Seed 4 synthetic cameras with coordinates and headings around New Delhi
python scripts/seed_demo_cameras.py

# Remove seeded demo cameras
python scripts/seed_demo_cameras.py --remove
```

### Verified GIS Performance & Memory Benchmark

Measured concurrently using Playwright with LiveWall multi-camera streaming active in a parallel tab:

| Metric | Map Closed (LiveWall Only) | Map Open Concurrently | Delta / Impact |
|---|---|---|---|
| **LiveWall Video Canvas FPS** | 16.2 FPS | **14.9 FPS** | Negligible (<8% variation) |
| **JS Heap Memory** | 14.5 MB | **27.5 MB** | +13.0 MB (Full Leaflet canvas + layers) |
| **Leaflet Bundle Overhead** | — | **43.5 kB (gzip)** | Isolated in split chunk (`0 bytes` to initial app bundle) |
| **Background Tab Throttling** | — | **0 FPS (Paused)** | Canvas loops halted on hidden tab |

---

## Kinematic Collision Gating & Ground-Plane Physics

In addition to deep learning appearance features, the system computes physical ground-plane collision dynamics (`src/kinematics.py`) when camera calibration is provided:

1. **Velocity & Acceleration Smoothing**:
   - Computes ground-plane positions in meters $(x_m, y_m)$ using camera homography (`src/calibration.py`).
   - Applies a sliding exponential moving average to filter out bounding-box jitter, yielding stable ground-plane velocity ($m/s$, $km/h$) and acceleration ($m/s^2$).
2. **Closing Speed & Time-to-Collision (TTC)**:
   - For every vehicle pair within proximity, calculates closing velocity $v_{\text{closing}}$ along their connecting line:
     $$\text{TTC} = \frac{d}{v_{\text{closing}}} \quad (\text{for } v_{\text{closing}} > \epsilon)$$
3. **Pre- vs. Post-Impact Speed Drop**:
   - Measures peak deceleration around candidate contact and verifies whether the pair experienced a significant relative speed drop ($\Delta v$).
4. **Queued Traffic Suppression Rule**:
   - Vehicles that were already stationary or crawling before bounding box overlap ($v < v_{\text{stopped}}$) are excluded from triggering collision alerts in `require` mode.
5. **Configurable Gate Modes**:
   - `mode: "require"`: Alerts only trigger if deep learning detections are confirmed by kinematic evidence.
   - `mode: "boost"`: Kinematics increase alert confidence without blocking visual detections on uncalibrated cameras.

---

## Frontend Streaming Performance Architecture

To maintain high responsiveness during concurrent multi-camera live streaming, the frontend was overhauled with performance optimizations:

- **Fine-Grained Scoped Zustand Selectors**: Replaced unscoped store subscriptions with targeted selectors and `useShallow`. Root layout elements (`AppShell`) only re-render 2.4 times/sec (on clock ticks), decoupling DOM reconciliation from the 15–30 FPS telemetry stream.
- **Handshake Schema Validation**: Full Zod recursive parsing runs only once upon WebSocket handshake. Streaming frames in production run a fast $O(1)$ structural validation check (`isValidStructuralTelemetry`), dropping malformed packets safely without throwing or incurring 10ms CPU penalties per frame.
- **Immediate Bitmap Disposal & Backlog Pruning**: Every `ImageBitmap` is freed immediately via `bmp.close()` after rendering to prevent GPU memory accumulation. Intermediate frames are dropped when client decoding lags behind the stream.
- **On-Demand Vector Overlay Rendering**: Canvas rendering is scheduled only on new telemetry or active hazard zone pulsing, and automatically pauses via `IntersectionObserver` when off-screen and via `visibilitychange` when the tab is hidden.
- **GPU Compositing Overhaul**: Replaced live `blur-[120px]` and `blur-[140px]` Gaussian blur filters in ambient glowing background blobs with pre-blurred CSS radial gradients. Removed `backdrop-blur` from dynamic video overlay panels.
- **Three-Tier Effects Quality**: User-selectable effects mode (`High`, `Low`, `Off`), defaulting automatically to `Low` on low-power devices (`navigator.hardwareConcurrency <= 4` or `prefers-reduced-motion`).
- **Dev Performance Monitor**: Dev diagnostic overlay (`Ctrl+Shift+P` / `?perf=true`) displaying renders/sec, long tasks (>50ms), JS frame execution time, heap size, and canvas FPS.

### Verified Benchmark Comparison

| Metric | Configuration | Baseline | Optimized | Delta |
|---|---|---|---|---|
| **AppShell Renders / sec** | LiveWall (4 feeds) | 76.5 / s | **2.5 / s** | **-96.7%** |
| **Long Tasks per 10s (>50ms)** | LiveWall (4 feeds) | 18.4 / 10s | **0.0 / 10s** | **-100.0%** (zero stalls) |
| **Main-Thread JS Time / Frame** | LiveWall (4 feeds) | 41.5 ms | **<1.0 ms** | **-97.6%** |
| **Steady-State JS Heap** | LiveWall (4 feeds) | 215.0 MB | **29.2 MB** | **-86.4%** |
| **Video Canvas Draw FPS** | LiveWall (4 feeds) | 9.2 FPS (laggy) | **12.9 FPS** (fluid) | **Consistent pacing** |

---

## Quick Start

The package metadata declares Python **3.14 or newer**. The project has not been validated against earlier Python versions; verify the model-runtime dependencies on the target OS and accelerator before deployment.

### 1. Clone & Set Up Environment

```bash
git clone https://github.com/<your-username>/realtime-accident-detection-tracking.git
cd realtime-accident-detection-tracking

# Create and activate Python virtual environment
python -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate

# Install backend dependencies
pip install -r requirements.txt
```

### Backend operation and deployment boundaries

- Set `API_TOKEN` to a long, unique value outside local development. It protects HTTP endpoints, including the alert stream and WebSocket-ticket endpoint. WebSocket connections use short-lived, single-use tickets issued with the authenticated HTTP token; do not put bearer tokens in URLs.
- Set `CORS_ORIGINS` to the exact trusted frontend origins. The local-development defaults are not a production allowlist. Terminate TLS at a trusted reverse proxy and restrict direct access to the API service.
- `/api/health` is a lightweight liveness check. `/api/health/ready` reports whether model initialization has completed. Use **Initialize models** in Settings (or `POST /api/models/warmup`) during deployment warmup; status polling itself does not load models.
- Session state, the four-session concurrency limit, and WebSocket tickets are process-local. Run one API worker per instance; multiple Uvicorn workers do not share sessions or capacity. Horizontal scaling requires shared session/ticket state and coordinated inference capacity.
- Evidence files and incident records are deployment data. Choose and document access controls, retention, backup, and deletion policies for the deployment; this repository does not enforce a universal retention period.

The current checked-in evaluation report is a **smoke test only**: the test split has 2 clips (one crash and one normal clip), and the source MP4 files are not included in this checkout. This is not evidence of production accuracy or reliability. Use an authorized, larger, representative, independently held-out dataset and report false alarms per camera-hour, detection delay, and confidence intervals before making operational claims. Do not tune against the held-out split. The dataset needs night, rain, dense traffic, parked or towed vehicle, and queued traffic coverage.

### 2. Launch FastAPI Backend & React Console

**Terminal 1 — FastAPI Backend**:
```bash
uvicorn api.main:app --env-file .env --host 0.0.0.0 --port 8080 --reload
```

**Terminal 2 — React 18 + Vite Frontend**:
```bash
cd web
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

To run the frontend in **standalone mock mode** (no backend or Python installation required):
```bash
cd web
npm run dev:mock
```

### 3. CLI Batch Inference

```bash
# Process video file and export annotated output:
python main.py --source assets/sample_traffic.mp4 --output outputs/output_scenario1.mp4

# Run with interactive OpenCV display window:
python main.py --source assets/sample_traffic.mp4 --show

# Run on live webcam (Device Index 0):
python main.py --source 0 --show
```

---

## Configuration (`config.yaml`)

```yaml
# Hardware Device: "cuda", "cpu", or "auto"
device: "auto"

# Shipped parameter presets. Select in evaluation with --preset.
default_preset: "baseline"
presets:
  baseline:
    accident_conf: 0.40
    confirm_seconds: 0.17
    confirm_hits: 5
  conservative:
    accident_conf: 0.50
    confirm_seconds: 0.20
    confirm_hits: 6

# Inference Runtime Backend: "pytorch" (default) or "onnx"
inference:
  backend: "pytorch"
  imgsz: 640                              # Inference image size: 640 (default), 480, or 416
  half_precision: false                  # MPS/PyTorch only; disabled by default until accuracy is verified
  accident_inference_interval: 1         # Run the accident model every N frames
  accident_min_vehicle_distance_px: 0.0  # 0 disables proximity gating

preview:
  jpeg_quality: 80
  max_width: 0                           # 0 preserves source resolution
  async_queue: false                     # Bounded async preview queue (off by default)

performance:
  min_analyzed_fps: 8.0                  # Warn operators when live analysis falls below this rate
  sahi:
    enabled: false                       # Enable Sliced Aided Hyper Inference
    slice_size: 640
    overlap_ratio: 0.20
    merge_iou_threshold: 0.50
    slice_every_n_frames: 3

models:
  accident:
    weights: "models/accident_yolo11s.pt"
    conf_threshold: 0.50
    iou_threshold: 0.45
  vehicle:
    weights: "models/yolo11n.pt"
    conf_threshold: 0.35
    iou_threshold: 0.50
    classes: [1, 2, 3, 5, 7]             # bicycle, car, motorcycle, bus, truck

tracker:
  type: "botsort.yaml"
  max_history: 30
  with_reid: false                       # Appearance ReID embeddings

logic:
  persistence_seconds: 0.50              # Hold confirmed accident box across temporary loss
  confirm_seconds: 0.20                  # Detection window required to confirm ACTIVE
  tentative_grace_seconds: 0.07
  confirm_hits: 6                        # Hits required within confirm_window
  confirm_window: 8                      # Window size in frames
  tentative_grace: 2                     # Lost frames before discarding a TENTATIVE zone
  persistence_frames: 15
  containment_threshold: 0.50            # Vehicle suppression containment ratio
  iou_match_threshold: 0.30
  smoothing_alpha: 0.70
  suppress_vehicle_labels: true
  use_collision_heuristic: true

accident:
  kinematic_gate:
    enabled: false                       # Ground-plane Time-to-Collision & deceleration gating
    mode: "require"                      # "require" or "boost"
    min_ttc_before_contact_s: 2.0
    min_decel_mps2: 4.0
    min_relative_speed_drop_mps: 3.0
    lookback_window_s: 1.0
    stationary_speed_mps: 1.2
  static_filter:
    enabled: false                       # Optional static-wreck false-alarm filter
    mode: "suppress"                     # "suppress" or "flag_only"
    min_observed_s: 3.0
    max_speed_threshold: 3.0             # km/h (calibrated cameras)
    max_speed_threshold_px_s: 12.0       # px/s fallback (uncalibrated cameras)
    require_no_prior_contact: true

visualization:
  show_tracking_ids: true
  show_confidence: true
  show_alert_banner: true
  show_hud_stats: true
  line_thickness: 2

dossier:
  pre_roll_seconds: 5.0
  post_roll_seconds: 5.0
  include_license_plates_and_faces: false
  attach_to_notifications: false
```

---

## Running Tests & Quality Verification

### Python Backend Test Suite (140 tests across 13 files)
```bash
pytest tests/ -v
```

### React Frontend Test Suite (82 tests across 18 test files)
```bash
cd web && npm test -- --run
```

### TypeScript Compilation, Lint & Production Build
```bash
cd web && npm run typecheck
cd web && npm run lint
cd web && npm run build
```

### Automated Multi-Feed Playwright Performance & GIS Benchmarks
```bash
# Streaming performance benchmark
node web/scripts/run_benchmarks.js

# GIS Situational Map benchmark and verification
node web/scripts/verify_gis_map.js

# Generate sample incident evidence dossier PDF and preview image
python scripts/generate_sample_dossier.py
```

---

## Known Limitations

1. **Stationary Camera Assumption**: Ground-plane homography calibration and 2D bounding box kinematics assume a static overhead CCTV perspective. Moving cameras (dashcams, drones) require dynamic egomotion compensation.
2. **Appearance ReID Overhead**: Enabling BoT-SORT ReID (`with_reid: true`) requires deep feature extraction per detected vehicle, adding ~10–15 ms per frame on CPU.
3. **Threshold Tuning**: Kinematic and state machine thresholds should be tuned on a validation set representative of the target camera angle, focal length, and typical road speed limit before deploying in production `require` mode.
4. **Tile Provider Limits**: Shared CARTO and OpenStreetMap servers are for development and light use under their respective policies. Production needs a provider plan suited to deployment or a self-hosted tile server.
5. **Coordinate Reference System**: Spatial coordinates use standard WGS-84 (`EPSG:4326`) latitude/longitude mapped to Web Mercator (`EPSG:3857`). Highly specialized local state plane projections require re-projection to standard lat/lng before ingestion.
6. **Experimental Alerting Protocol**: The OASIS CAP 1.2 XML export format is experimental and has not been certified or validated against real municipal Computer-Aided Dispatch (CAD) or 911/112 public safety answering points.
7. **Human Verification Requirement**: Dossiers compile automated computer-vision detections and physical kinematics, but legally require human operator review before official submission.
8. **Public Road CCTV Usage Terms & Rate Limits**: Optional public camera imports use **TfL JamCams** (*Powered by TfL Open Data*, subject to [TfL Transport Data Service Terms](https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service)) and **Caltrans CWWP2** ([documentation & terms](https://cwwp2.dot.ca.gov/documentation/cctv/cctv.htm)). Respect each provider's refresh interval (default snapshot polling is capped at 60 s for DOT feeds; do not poll faster than the provider's documented cadence), and set `ALLOW_PRIVATE_STREAM_HOSTS=true` only when connecting authorized RFC1918 LAN RTSP cameras.

## Presentation Generation Brief

Use the following prompt to create an 8–9 slide presentation introducing this project:

```text
Create an 8–9 slide presentation about the “Real-Time Accident Detection and Vehicle Tracking System,” based on this repository.

Audience: software engineering students, faculty, and technical evaluators.
Goal: explain the problem, system design, detection workflow, operator interface, evaluation limits, and future work.
Tone: clear, technically credible, and presentation-ready. Avoid unsupported claims about accuracy or real-world deployment.

Design direction:
- Use a modern traffic operations center aesthetic: dark navy backgrounds, charcoal panels, white text, and restrained cyan, amber, and red accents.
- Use a consistent 16:9 layout, strong headings, readable body text, and concise bullets.
- Prefer diagrams, interface screenshots, and visual explanations over dense paragraphs.
- Use icons and simple vector graphics where useful. Do not invent performance numbers, datasets, or validation results.
- Use repository screenshots and assets where available. Label mockups or illustrative diagrams clearly.
- Keep each slide focused on one main idea, with roughly 3–5 concise bullets.

Create these 9 slides:

1. Title — Real-Time Accident Detection and Vehicle Tracking
   Subtitle: An operator-focused traffic incident monitoring system.
   Include placeholders for presenter name, course/team, and date. Use a traffic camera or command-center visual.

2. The Problem
   Explain the challenge of monitoring many traffic video feeds, identifying collisions quickly, and distinguishing incidents from normal traffic behavior.
   Show multiple camera feeds leading to an operator, with a possible incident alert highlighted. Do not claim the system eliminates human review.

3. Project Objectives and Scope
   Summarize the goals: detect possible accidents, track vehicles across frames, confirm incidents over multiple frames, surface alerts, and support operator review.
   Clarify that this is a prototype and broader validation is required before operational claims.

4. System Architecture
   Diagram this flow: video input → frame acquisition → vehicle detection and accident detection → vehicle tracking → collision/kinematic logic → multi-frame confirmation → API and WebSocket → operator console.
   Identify relevant technologies where appropriate: YOLO/Ultralytics, BoT-SORT, OpenCV, FastAPI, React, and TypeScript. Visually distinguish processing from the interface.

5. Detection and Tracking Workflow
   Explain how frames are analyzed, vehicles receive persistent track IDs, candidate accident detections are matched with tracked vehicles, and a state machine confirms or removes incident candidates over time.
   Use a step-by-step diagram. Explain that temporal confirmation can filter transient detections but does not guarantee correctness.

6. Collision Reasoning and Alerting
   Describe optional ground-plane calibration and kinematic features such as speed, deceleration, relative speed, and time-to-collision.
   Explain that configured gates can boost or require supporting collision evidence, and that thresholds depend on camera calibration and validation.
   Show a conceptual vehicle trajectory diagram. Label any example values as illustrative, not measured project results.

7. Operator Console and Review
   Present the live camera wall, single-camera focus view, incident review queue, incident details, analytics, and camera/ignore-region configuration.
   Use actual repository screenshots if available; otherwise create clearly labeled illustrative mockups. Emphasize that operators review incidents and record verdicts.

8. Evaluation, Limitations, and Responsible Use
   State only evaluation facts documented in the repository. The checked-in evaluation report is described as a smoke test using two clips; source MP4 files are not included in this checkout.
   Explain that this does not establish production accuracy or reliability. Describe the need for representative, independent validation across lighting, weather, camera angles, and traffic conditions. Include false alarms per camera-hour and detection delay as useful measures.
   Mention human review and deployment security/privacy considerations such as authentication, trusted CORS origins, TLS, access control, and data retention policies.

9. Conclusion and Next Steps
   Recap the processing pipeline and operator workflow.
   Recommend expanding independent evaluation data, measuring false alarms and detection delay, tuning thresholds per camera, validating model/runtime behavior on target hardware, and testing operational security and retention controls.
   End with this takeaway: “Automated detection can help prioritize attention; validated performance and human review remain essential.”

For an 8-slide version, combine slides 2 and 3 into “Problem and Objectives.” Keep the remaining slides and preserve the limitations and evaluation caveats.
```

---

## License

This repository is licensed under the **MIT License**. See the [`LICENSE`](LICENSE) file for complete details.
