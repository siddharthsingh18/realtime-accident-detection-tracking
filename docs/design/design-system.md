# RAD Surveillance Design System

> **Mission Control Design System & Component Guidelines**  
> Single source of truth for the Real-time Accident Detection and Tracking interface.

---

## 1. Design Direction & Aesthetic Principles

- **Mission Control Archetype**: Calm, dense, readable, and confident. Built for continuous multi-hour monitoring without fatigue.
- **Dark Theme as the Hero**: Grounded in deep slate/obsidian tones (`#020617` / `#0b0f19`) with high-contrast text and luminous telemetry accents.
- **Light Theme as a First-Class Citizen**: Not an inverted afterthought. Balanced high-contrast slate ink (`#0f172a` / `#1e293b`) on warm neutral paper (`#f8fafc` / `#f1f5f9`).
- **Strict Color Discipline**: One single primary accent (`cyan` in dark mode, `sky-600` in light mode). Semantic colors (`critical`, `warning`, `success`) are reserved **strictly for status**. Decorative use of red or amber is prohibited.

---

## 2. Tokens Reference (`web/src/styles/tokens.css`)

### 2.1 Spacing Scale (4px Base Grid)

| Token | Pixels | Rem | Typical Usage |
|---|---|---|---|
| `--space-1` | 4px | 0.25rem | Micro-padding, icon gaps, pill badge borders |
| `--space-2` | 8px | 0.5rem | Button padding, table cell vertical gaps |
| `--space-3` | 12px | 0.75rem | Card inner spacing, form control spacing |
| `--space-4` | 16px | 1.0rem | Standard container padding, grid gaps |
| `--space-5` | 20px | 1.25rem | Header padding, section separators |
| `--space-6` | 24px | 1.5rem | Page padding, major component gutter |
| `--space-8` | 32px | 2.0rem | Page canvas outer margins |
| `--space-12` | 48px | 3.0rem | Modal dialog spacing |
| `--space-16` | 64px | 4.0rem | Empty state vertical spacing |

---

### 2.2 Typography Scale

All telemetry, timestamps, tracking IDs, coordinates, and metrics **must** use `font-mono` with `tabular-nums` so numbers do not jitter during live stream updates.

| Level | Size | Line Height | Tracking | Font Family | Usage |
|---|---|---|---|---|---|
| `2xs` | 10px | 14px | `0.05em` | Monospace / UI Sans | Badges, status pills, table metadata, micro-HUD |
| `xs` | 11px / 12px | 16px | `0.025em` | UI Sans / Monospace | Navigation links, form labels, tooltips |
| `sm` | 13px / 14px | 20px | `0.015em` | UI Sans | Body text, table data cells, button labels |
| `base` | 15px / 16px | 24px | `normal` | UI Sans | Primary readouts, modal intros |
| `lg` | 18px | 26px | `-0.01em` | Display Sans | Section headers, card titles |
| `xl` | 22px | 28px | `-0.02em` | Display Sans | Page titles, KPI card metric numerals |
| `2xl` | 28px | 34px | `-0.03em` | Display Sans | Hero telemetry numbers, primary headline |

---

### 2.3 Elevation & Surface Layering

Layering uses a 4-level elevation system combining subtle semi-transparent background tints, fine 1px border strokes, and calibrated box shadows:

- **Level 1 (Subtle / Canvas)**:
  - Surface: `rgba(15, 23, 42, 0.4)`
  - Border: `1px solid rgba(148, 163, 184, 0.08)`
  - Shadow: `0 1px 2px rgba(0, 0, 0, 0.2)`
- **Level 2 (Cards / Tiles)**:
  - Surface: `rgba(15, 23, 42, 0.75)` with `backdrop-filter: blur(12px)`
  - Border: `1px solid rgba(148, 163, 184, 0.12)`
  - Shadow: `0 4px 16px rgba(0, 0, 0, 0.3)`
- **Level 3 (Panels / Drawers / Flyouts)**:
  - Surface: `rgba(15, 23, 42, 0.9)` with `backdrop-filter: blur(16px)`
  - Border: `1px solid rgba(148, 163, 184, 0.18)`
  - Shadow: `0 8px 32px rgba(0, 0, 0, 0.45)`
- **Level 4 (Modals / Command Palette / Toasts)**:
  - Surface: `rgba(2, 6, 23, 0.98)` with `backdrop-filter: blur(24px)`
  - Border: `1px solid rgba(0, 240, 255, 0.3)`
  - Shadow: `0 16px 48px rgba(0, 0, 0, 0.6), 0 0 20px rgba(0, 240, 255, 0.15)`

---

### 2.4 Semantic Status Tokens

| Status | Dark Text | Dark Border | Dark Glow | Light Text | Light Border |
|---|---|---|---|---|---|
| **Critical** | `#fda4af` (Rose 300) | `rgba(244,63,94,0.4)` | `0 0 20px rgba(244,63,94,0.3)` | `#be123c` (Rose 700) | `rgba(190,18,60,0.3)` |
| **Warning** | `#fde047` (Yellow 300) | `rgba(234,179,8,0.4)` | `0 0 20px rgba(234,179,8,0.25)` | `#a16207` (Yellow 700) | `rgba(161,98,7,0.3)` |
| **Success** | `#86efac` (Emerald 300) | `rgba(34,197,94,0.4)` | `0 0 20px rgba(34,197,94,0.25)` | `#15803d` (Emerald 700) | `rgba(21,128,61,0.3)` |
| **Info** | `#67e8f9` (Cyan 300) | `rgba(6,182,212,0.4)` | `0 0 20px rgba(6,182,212,0.25)` | `#0284c7` (Sky 600) | `rgba(2,132,199,0.3)` |

---

### 2.5 Motion Tokens

All UI animations animate **only** `transform` and `opacity` to avoid layout reflows and retain strict 60 FPS video performance.

| Token | Duration | Cubic Bézier Easing | Usage |
|---|---|---|---|
| `--motion-duration-fast` | 120ms | `cubic-bezier(0.4, 0, 0.2, 1)` | Hover transitions, button clicks |
| `--motion-duration-normal` | 200ms | `cubic-bezier(0, 0, 0.2, 1)` | Menu opens, drawer slides, active nav glide |
| `--motion-duration-slow` | 320ms | `cubic-bezier(0.16, 1, 0.3, 1)` | FLIP grid repositioning, modal transitions |
| `--motion-duration-deliberate` | 500ms | `cubic-bezier(0.16, 1, 0.3, 1)` | Boot sequence, incident edge glow fade |

*Reduced Motion*: When `(prefers-reduced-motion: reduce)` is enabled, all duration tokens resolve to `0ms` and `transform` translations are neutralized.

---

## 3. Core UI Primitives (`web/src/components/ui/`)

1. **`Button`**:
   - Variants: `primary`, `secondary`, `ghost`, `danger`, `icon`.
   - Four interactive states: Idle, Hover, Active (`active:scale-[0.98]`), Focused (`focus-visible:ring-2 focus-visible:ring-cyan-500`).
2. **`Input` & `Select`**:
   - Dark translucent slate background, subtle border, distinct cyan focus glow.
   - Built-in label, helper text, and error hint support.
3. **`Switch`**:
   - Accessible ARIA toggle switch with smooth spring thumb motion.
4. **`Tabs`**:
   - Monospace uppercase tab pills with Framer Motion gliding active pill indicator.
5. **`Tooltip`**:
   - Instant keyboard-accessible micro-hints (`top`, `bottom`, `left`, `right`).
6. **`Badge` & `StatusPill`**:
   - Compact status pills with optional pulsing dot and live state indicators.
7. **`Skeleton` (`SkeletonCard`, `SkeletonVideo`, `SkeletonRow`)**:
   - Zero-layout-shift shimmer placeholders replacing raw "Loading..." strings.
8. **`EmptyState`**:
   - Clean tactical illustration, bold title, concise description, and primary CTA.
9. **`Kbd`**:
   - High-contrast keyboard keycaps (`?`, `Space`, `Cmd+K`, `T`, `F`, `U`).

---

## 4. Engineering Rules for Contributors

1. **Never use ad-hoc hex colors in JSX**: Use tokens from `tokens.css` or Tailwind semantic classes (`var(--accent-primary)`, `var(--text-primary)`, `var(--border-subtle)`).
2. **Never animate layout properties**: Never animate `width`, `height`, `margin`, `padding`, or `top/left`. Animate only `transform` and `opacity`.
3. **Always use tabular figures for metrics**: Wrap live numbers in `font-mono tabular-nums`.
4. **Always maintain 4 states on interactive elements**: Ensure every button and link defines `hover:`, `active:`, and `:focus-visible` styles.
5. **Zero dead-ends**: Every empty list, search filter result, and error state must provide an actionable recovery path.
