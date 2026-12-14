# Release Notes

## NEXT RELEASE

### Features

- **Stop indicators apart from the step**: `ticks` takes an interval (`[ticks]="10"` with a step of 5) or a list of values (`[ticks]="[0, 20, 50, 100]"`); `true` still marks each step.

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
