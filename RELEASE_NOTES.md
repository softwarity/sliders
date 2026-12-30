# Release Notes

## NEXT RELEASE

---

## 2.1.1

### Security
- **Published without a stored token** - the package now reaches npm through trusted publishing: npm accepts it only from this repository's release job, once approved, with its provenance. Nothing changes in how it is used.

---

## 2.1.0

### Features

- **`removeDistance`** on `slider`, `range-slider` and `palette-slider`: how far off the track (px) a dragged handle goes before it is removed (32 by default); also in `provideSlidersOptions`.

---

## 2.0.0

### Breaking changes

- **`slider` handles are free**: each moves on its own and may pass the others, without blocking, pushing nor flexing; handle i always stays `value[i]` (the value is never sorted), so each handle can mean something of its own (a maximum age and a look-back, in either order). A handle added comes last. `collision` and `minDistance` are gone from `slider`.
- **Ranges are `range-slider`**: a range of two handles (`<slider [(value)]="[25, 75]">`) becomes `<range-slider [(value)]="[[25, 75]]">`, whose ends never cross and whose body moves both. See "From 1.x to 2.0" in the README.
- `provideSlidersOptions({ collision })` now sets `palette-slider` only.

### Features

- **`noFill`** on `slider`: no active track, the handles alone tell the values.
- **`handleClasses`** on `slider`: a CSS class per handle, by index, on the handle and its value indicator, to color each one from your stylesheet (`--slider-handle-color`, `--slider-focus-indicator-color`, `--slider-value-indicator-container-color`, `--slider-value-indicator-label-color`). **`handleColors`** sets the handle color directly.
- Handles that overlap: the last one taken is drawn on top.

---

## 1.2.0

### Changes

- **`palette-slider` without value indicator by default**: a stop's position says little, its swatch says it; `valueIndicator="auto"` brings the bubble back.

---

## 1.1.0

### Features

- **Stop indicators apart from the step**: `ticks` takes an interval (`[ticks]="10"` with a step of 5) or a list of values (`[ticks]="[0, 20, 50, 100]"`); `true` still marks each step.
- **Dense stops thinned, not dropped**: past 100 intervals, `ticks` (`true` or a number) marks a multiple of the interval instead of nothing, with a dev-mode warning.
- **Non-linear tracks**: `scale` on `slider` and `range-slider` spreads the values on a log scale or through a function of yours (or `{ forward, inverse }`): a retention from 1 day to 10 years, to the day at the start; values, steps and stops stay in values, the drag and Page Up / Down follow the track, and `flex` keeps its proportions along it.
- **A list of values**: `values` on `slider` and `range-slider` sets the values allowed, one per evenly spaced notch: a retention in 50 notches, 1–30 days, then months, then years, given in days; or a formula of the notch.
- **Gradient fill**: `activeTrackBackground` on `slider` and `range-slider` lays a CSS background (a gradient…) over the active track only; the fill shows the part it covers, so each value keeps its color, on any `scale`.

### Documentation

- **Theme tokens**: a table of what each token colors and its Material 3 default; the `--slider-*` variables can be set on the component itself.
- **Testing**: driving a slider in jsdom through its `role="slider"` handles and their ARIA values.
- **`valueIndicator` in compact layouts** and **one-way `(valueChange)`**: when to use `never`, and taking the number out of the union.

---

## 1.0.0

### Features

- **Material Design 3 slider with any number of handles**: standard, range, centered or multi; anchors (fixed, invisible points) generalize the centered slider.
- **Collisions**: a dragged handle blocks at its neighbors, pushes them, or flexes them all like an elastic held at the ends and anchors.
- **Several ranges**: `range-slider`, ranges set by their ends and moved by their body, added and removed.
- **M3 and M3 Expressive**: sizes XS to XL, vertical orientation, stop indicators, value indicator.
- **Palettes**: `palette-slider`, `{ position, color }` stops on a track that shows their gradient mixed in OKLCH; stops added and removed; a built-in OKLCH color picker, or the page's own through `colorRequest`.
- **Helpers**: `paletteGradient()`, `paletteColorAt()`, `paletteColors()`.
- **Forms, keyboard and theme**: `ControlValueAccessor`, an ARIA slider per handle, `mat.theme()` by default, `sliders.overrides()` and `--slider-*` tokens.
