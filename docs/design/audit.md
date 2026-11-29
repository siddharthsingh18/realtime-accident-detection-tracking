# Visual & UX Design Audit: Autonomous Vision Surveillance Platform

**Date:** 2026-11-29  
**Audit Target:** Frontend Web Console (`web/`)  
**Scope:** Design Language, Tokens, Hierarchy, Page Layouts, Micro-Interactions, Accessibility, Responsive Behavior  
**Baseline Screenshots Saved:** `docs/design/before/` (72 captures across 1440px, 1024px, 390px in Dark & Light themes)

---

## Executive Summary

The platform possesses rich tactical functionality (BoT-SORT tracking, dual YOLOv8 inference, multi-camera live feeds, interactive GIS, kinematics estimation, and review queue), but its visual presentation currently suffers from "feature accretion". Disparate pages use ad-hoc Tailwind classes, inconsistent spacing scales, uncalibrated border glows, arbitrary font sizes, and unharmonized form controls. 

Furthermore, while the **Dark theme** provides good high-tech mood, it has decorative color pollution (excessive cyan/purple/amber/rose glows used decoratively rather than semantically). The **Light theme** exhibits widespread contrast degradation due to hardcoded dark backgrounds (`bg-slate-900`, `border-slate-800`) and unstyled panels. Responsive viewports on tablet (1024px) and mobile (390px) display horizontal overflow and crushed toolbars.

---

## Ranked Audit by Visual & UX Impact

| Rank | Severity | Domain | Key Problem | Impacted Pages |
| :---: | :---: | :--- | :--- | :--- |
| **P0** | **Critical** | **Design Tokens & Theme Inversion** | Hardcoded slate/dark classes break light theme contrast; no single token truth for spacing, typography, radii, elevation. | Global / All Pages |
| **P0** | **Critical** | **Color Discipline & Semantic Integrity** | Neon cyan, electric blue, purple, amber, and red used decoratively; red/amber must be strictly reserved for incidents/warnings. | AppShell, LiveWall, MapView, Settings |
| **P1** | **High** | **Mobile & Tablet Responsiveness (390px / 1024px)** | Sidebar crushes viewport to 334px on mobile; toolbars wrap awkwardly; tables and feeds clip horizontally. | LiveWall, FocusView, ReviewQueue, Cameras |
| **P1** | **High** | **Incident Queue UX (Master-Detail)** | Desktop forces full page transitions (`/incidents/:id`) rather than rapid triage split-pane; no visible `<Kbd>` keycaps for verdicts. | ReviewQueue, IncidentDetail |
| **P1** | **High** | **Live Wall Layout & Tile Hierarchy** | Abrupt tile layout shifts without FLIP animation; cluttered header controls; unstyled live FPS and status badges. | LiveWall |
| **P2** | **Medium** | **Form Primitives & Elevation** | Inconsistent inputs, switches, buttons, and slider styling; disparate card borders and glow radii; no sticky unsaved bar. | CamerasView, SettingsView, AnalyzeView |
| **P2** | **Medium** | **Analytics & Telemetry Visualization** | Recharts default styling; lack of animated number counters; absence of hour-of-day/day-of-week incident heatmap matrix. | AnalyticsView, FocusView |
| **P2** | **Medium** | **Hero Moments & Loading States** | Bare text fallback on suspense ("Loading Incident Console..."); no orchestrated boot sequence; basic command palette. | Global, AppShell, CommandPalette |

---

## Detailed Page-by-Page Audit

### 1. Global Shell & Navigation (`AppShell.tsx`, Header, Sidebar, Status Bar)
- **Problem 1.1 (Color Pollution in Header):** Top bar features an overwhelming array of 9 competing items: FX toggle, ⌘K trigger, Help trigger, Bell with pinging badge, Mute toggle, Mock toggle, Language button, Theme switch, and Live ring.
- **Problem 1.2 (Light Theme Inversion Flaws):** The bottom status bar hardcodes `bg-slate-900/90 text-slate-400 border-slate-800`, creating a jarring black bar at the bottom of an otherwise white page in light mode.
- **Problem 1.3 (Sidebar Active Indicator):** Active route uses static neon glow and cyan border rather than an animated sliding indicator (`layoutId`) that smoothly glides between menu options.
- **Problem 1.4 (Mobile 390px Failure):** The sidebar remains an icon-only column (`w-14`), forcing page content into the remaining width with horizontal scrolling, instead of transitioning to an ergonomic mobile navigation bar or slide-out drawer.
- **Problem 1.5 (Suspense Fallback):** Route transitions render a plain unstyled `div` with text *"Loading Incident Console..."* instead of content-shaped skeleton screens.

### 2. Live Surveillance Grid Wall (`LiveWall.tsx`)
- **Problem 2.1 (Toolbar Density):** "SURVEILLANCE GRID WALL", "Priority Sort: ALERTS", "Concurrency: 1/2/4", and "Grid: 1/2/4" are packed into an ad-hoc flex wrap bar with inconsistent button padding.
- **Problem 2.2 (Tile HUD Micro-Typography):** Camera name, FPS counter, detection badges, and incident status lack a unified typography scale; live FPS uses proportional rather than tabular monospace numerals.
- **Problem 2.3 (Alert Reordering Jumps):** When active alerts occur, cards reorder with jarring DOM repositioning without smooth FLIP (First, Last, Invert, Play) transition physics.
- **Problem 2.4 (Empty State):** When no cameras are connected, the card is visually acceptable but lacks seamless alignment with the broader design token elevation system.

### 3. Focus View (`FocusView.tsx`)
- **Problem 3.1 (Scrubber Timeline):** Timeline slider is a basic HTML range input with inconsistent styling between Webkit and Firefox; lacks visual tick marks for tentative, confirmed, and cleared incidents along the scrub bar.
- **Problem 3.2 (Missing Keycap Signage):** Keyboard shortcuts (Space to toggle, Left/Right for frame step, J/K/L for velocity) are not visually signified with tactile `<Kbd>` badges.
- **Problem 3.3 (Raw Telemetry Presentation):** Speed and deceleration readouts in the telemetry rail are raw numbers without mini sparklines or trend velocity indicators.
- **Problem 3.4 (Vehicle Track List):** Detected vehicles are listed with generic text badges rather than color-coded persistent track identities with motion directional arrows.

### 4. Incident Queue & Review (`ReviewQueue.tsx`, `IncidentDetail.tsx`)
- **Problem 4.1 (Fragmented Workflow):** On wide screens (1440px), clicking an incident navigates away to a dedicated full page (`/incidents/:id`), requiring constant browser back-and-forth instead of a high-efficiency Master-Detail split pane.
- **Problem 4.2 (Action Button Contrast & Keycaps):** Quick verdict buttons ("Accident" vs "False Alarm") have plain button styles; neither displays the keycap shortcuts (`<Kbd>T</Kbd>`, `<Kbd>F</Kbd>`) directly on the button face.
- **Problem 4.3 (Filter Bar Visual Noise):** Filter dropdowns and search inputs use inconsistent borders and lack active filter count badges or clear-all shortcuts.
- **Problem 4.4 (Optimistic Status Transitions):** Review status changes don't animate smoothly; list items re-render abruptly when verdict is marked.

### 5. Tactical Map (`MapView.tsx`)
- **Problem 5.1 (Color-Alone Status Encoding):** Camera markers and incident locations rely exclusively on red/amber/cyan color differences without complementary geometric shape encoding (violates WCAG 1.4.1 Use of Color).
- **Problem 5.2 (Popup & Drawer Hierarchy):** The camera inspection drawer and incident cards on the map lack consistent elevation shadows, backdrop blur, and clear close/minimize affordances.
- **Problem 5.3 (Mobile Map Collision):** On 390px viewports, provider switcher buttons, attribution lines, and floating camera chips overlap and obscure the central map area.

### 6. Traffic Intel & Analytics (`AnalyticsView.tsx`)
- **Problem 6.1 (Static KPI Cards):** Metric cards show static integers without smooth animated number tweening upon initial load or query refresh.
- **Problem 6.2 (Chart Gridlines & Tooltips):** Recharts components use default dark grey gridlines and unstyled tooltip rectangles that fail contrast checks in light mode.
- **Problem 6.3 (Missing Temporal Heatmap):** The platform tracks peak collision hours but lacks an Hour-of-Day vs Day-of-Week 2D heatmap matrix to visualize temporal risk patterns.
- **Problem 6.4 (Empty & Sparse State):** When filtered by cameras with few events, charts render awkward zero-height flat lines rather than designed sparse-data placeholders.

### 7. Camera Configuration (`CamerasView.tsx`)
- **Problem 7.1 (Input Style Discrepancies):** RTSP URL input, camera name input, FPS input, and dropdowns use disparate padding, border colors, and focus rings.
- **Problem 7.2 (ROI Polygon Editor Handles):** Calibration polygon points on the camera canvas are small (6px radius) and difficult to drag with precision on laptops and tablets; lacks Snap-to-Grid and Undo/Redo capability.
- **Problem 7.3 (Unsaved State Visibility):** When modifying camera parameters or calibration matrices, changes are saved via disjointed card buttons rather than a floating sticky save bar.

### 8. System Settings (`SettingsView.tsx`)
- **Problem 8.1 (Incoherent Card Lighting):** Settings sections use conflicting glow colors (cyan, purple, amber) creating a noisy, disco-like ambiance that undermines a mission-control aesthetic.
- **Problem 8.2 (Slider & Toggle Inconsistencies):** Pipeline threshold sliders lack tabular numerical outputs, track fill progress indicators, and keyboard step adjustment hints.

### 9. Developer Tools (`AnalyzeView.tsx`, `CompareView.tsx`, `EvaluationView.tsx`)
- **Problem 9.1 (Visual Parity Disconnect):** The video upload dropzone in Analyze, the video diff slider in Compare, and the benchmark tables in Evaluation appear visually detached from the main surveillance pages.
- **Problem 9.2 (Lab Tool Signage):** Missing unified "Developer Tool / Lab" header badges to signify that these modules are experimental decision-support tools.

### 10. Command Palette (`⌘K`) & Shortcut Help (`?`)
- **Problem 10.1 (Palette Organization):** Command list is a flat list without categorized section headers (Navigation, Surveillance Nodes, Quick Overlays, Hardware Settings).
- **Problem 10.2 (Keyboard Sheet):** The help modal is a basic dialog lacking structured tabular keybinding cheatsheets.

---

## Contrast & Accessibility Compliance Checks (WCAG 2.1 AA)

| Element | Foreground | Background | Current Ratio | WCAG AA Req | Status | Planned Fix |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| Primary text (Dark) | `#F8FAFC` (slate-50) | `#030712` (gray-950) | 18.5:1 | 4.5:1 | PASS | Keep as high-contrast hero text |
| Secondary text (Dark) | `#64748B` (slate-500) | `#0B1120` (surface) | 3.8:1 | 4.5:1 | **FAIL** | Elevate to `#94A3B8` (slate-400, 6.2:1) |
| Monospace telemetry | `#38BDF8` (sky-400) | `#0B1120` (surface) | 7.9:1 | 4.5:1 | PASS | Standardize across all number readouts |
| Light mode footer text | `#94A3B8` (slate-400) | `#0F172A` (slate-900) | 3.2:1 | 4.5:1 | **FAIL** | Invert footer cleanly to tokenized light surface |
| Light mode muted labels | `#94A3B8` (slate-400) | `#FFFFFF` (white) | 2.6:1 | 4.5:1 | **FAIL** | Darken to `#64748B` (slate-500, 4.6:1) |
| Danger badge text | `#EF4444` (red-500) | `#450A0A` (red-950) | 3.9:1 | 4.5:1 | **FAIL** | Brighten text to `#FCA5A5` (red-300, 7.8:1) |
| Warning badge text | `#F59E0B` (amber-500) | `#451A03` (amber-950) | 4.1:1 | 4.5:1 | **FAIL** | Brighten text to `#FCD34D` (amber-300, 8.4:1) |

---

## Action Plan: Steps 1 through 8

1. **Step 1: Design Tokens & Consolidated Primitives**
   - Centralize single source of truth in `web/src/styles/tokens.css` (4px spacing scale, 7-step type scale with tabular mono numbers, 4 elevation levels, semantic color tokens, and motion tokens).
   - Build/consolidate reusable core primitives: `Button`, `Input`, `Select`, `Switch`, `Tabs`, `Tooltip`, `Badge`/`StatusPill`, `Card`, `Panel`, `Table`, `Drawer`, `Dialog`, `Toast`, `Skeleton`, `EmptyState`, and `Kbd`.
2. **Step 2: Unified Page Frame & Grouped Sidebar Hierarchy**
   - Slim top bar with breadcrumbs and global telemetry status cluster.
   - Refined grouped sidebar with smooth animated active sliding indicator, collapsed mode tooltips, system health footer, and full mobile bottom navigation/drawer.
3. **Step 3: Page-by-Page Upgrades**
   - **Live Wall:** Smooth FLIP animated reordering, HUD corner brackets, layout switcher (1/2/4/9), non-intrusive incident pulse.
   - **Focus View:** Monospace telemetry, speed/acceleration sparklines, refined tick-mark timeline scrubber, tactile `<Kbd>` hints.
   - **Incident Queue:** High-velocity Master-Detail desktop split pane with optimistic updates, filter chips, and visible `<Kbd>T</Kbd>` / `<Kbd>F</Kbd>` shortcuts.
   - **Tactical Map:** Dual shape + color markers, smooth clustering, unified slide-in detail card.
   - **Traffic Intel:** Animated KPI counters, consistent accessible chart theme, 2D hour-by-day incident heatmap.
   - **Cameras & Settings:** Unified form controls, sticky unsaved changes bar, enhanced ROI polygon editor with snap & undo/redo.
   - **Developer Tools:** Clean "Lab" watermark and shared primitive styling.
4. **Step 4: Hero Moments**
   - First-load 1.2s mission control boot sequence (skippable, disabled on reduced-motion or low effects).
   - Short incident moment (<2s edge glow ramp, toast entry, Spring badge increment, calm resolution).
   - Redesigned Command Palette with categorized results and comprehensive `?` keybinding modal.
5. **Step 5: Micro-Interactions, Feedback & States**
   - Content-shaped Skeleton loaders, designed empty states with actions, retryable error states, dismissable stacking toasts.
6. **Step 6: Responsive & Accessible**
   - True mobile layouts (360px-390px), touch targets >=44px, full keyboard accessibility, visible focus rings, ARIA roles, and screen-reader announcements.
7. **Step 7: Performance Budget**
   - Strict CSS transform/opacity animations, zero layout thrashing, code splitting, measured FPS and bundle metrics.
8. **Step 8: Verification & Documentation**
   - Full test run, typecheck, build, capturing after screenshots in `docs/design/after/`, side-by-side comparison in `docs/design/before-after.md`, and comprehensive `docs/design/design-system.md`.
