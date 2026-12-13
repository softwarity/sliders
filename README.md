<p align="center">
  <a href="https://www.softwarity.io/">
    <img src="https://www.softwarity.io/img/softwarity.svg" alt="Softwarity" height="60">
  </a>
</p>

# @softwarity/sliders

<p align="center">
  <a href="https://www.npmjs.com/package/@softwarity/sliders">
    <img src="https://img.shields.io/npm/v/@softwarity/sliders?color=blue&label=npm" alt="npm version">
  </a>
  <a href="https://github.com/softwarity/sliders/blob/main/LICENSE">
    <img src="https://img.shields.io/badge/license-Apache--2.0-blue" alt="license">
  </a>
</p>

Material Design 3 sliders for Angular, with as many handles as needed: standard, range, centered or multi; handles that block, push, move together or flex; several ranges on one track; anchors, five sizes and vertical. And a palette editor: OKLCH gradients, stops added and removed, a built-in color picker.

**[Live Demo](https://softwarity.github.io/sliders/)**

<p align="center">
  <a href="https://softwarity.github.io/sliders/">
    <img src="assets/palette.png" alt="Palette slider coloring a relief map" width="800">
  </a>
</p>

## Features

- **Any number of handles** — one value, a range, or many; the M3 standard, range and centered sliders are combinations of handles and anchors
- **Anchors** — fixed, invisible points the active track starts from: `[anchors]="[0]"` makes a centered slider
- **Collisions** — a dragged handle blocks at its neighbors, pushes them, moves them all (a range set, then moved), or flexes them like an elastic held at the ends and anchors
- **Several ranges** — `range-slider`: drag an end to set a range, its body to move it, the free track to add one
- **M3 and M3 Expressive** — the baseline XS slider, and the S, M, L and XL sizes; horizontal or vertical; stop indicators; value indicator
- **Palettes** — `palette-slider`: `{ position, color }` stops on a track that shows their gradient mixed in OKLCH; fixed stops (start, end, a middle white) are anchors with a color
- **Editable** — click the track to add a handle or a stop, drag it off or press Delete to remove it
- **Color picker** — lightness, chroma and hue sliders whose tracks show the colors they reach, hex input, eyedropper; or your own picker through `(colorRequest)`
- **Palette helpers** — `paletteGradient()`, `paletteColorAt()`, `paletteColors()` for CSS, canvases and charts
- **Forms and accessibility** — `ControlValueAccessor`; each handle is an ARIA slider, full keyboard support
- **Themeable** — follows `mat.theme()`; tokens named after the M3 slider tokens

## Installation

```bash
npm install @softwarity/sliders
```

Requires Angular 22+ and the Angular CDK.

## Usage

```typescript
import { PaletteSlider, RangeSlider, Slider } from '@softwarity/sliders';

@Component({
  imports: [Slider, RangeSlider, PaletteSlider],
  templateUrl: './app.component.html'
})
export class AppComponent {
  volume = signal(40);
  range = signal([25, 75]);
  balance = signal(-10);
  hours = signal([[8, 12], [14, 18]]);
  palette = signal([
    { position: 0, color: '#440154', fixed: true },
    { position: 50, color: '#21918c' },
    { position: 100, color: '#fde725', fixed: true },
  ]);
}
```

```html
<slider [(value)]="volume" />
<slider [(value)]="range" collision="move" />
<slider [min]="-50" [max]="50" [anchors]="[0]" [(value)]="balance" />
<range-slider [(value)]="hours" editable />
<palette-slider [(value)]="palette" editable size="m" />
```

Three components on one core: `slider` for numbers (one handle per number), `range-slider` for several ranges, `palette-slider` for color stops. In `slider`, the active track runs from the lowest to the highest point, handles and anchors together.

### Collisions

| `collision` | A dragged handle… |
|---|---|
| `block` | stops against its neighbors |
| `push` | pushes the neighbors it meets; they come back as it returns, until the drag ends |
| `move` | moves them all: the handles move together, gaps kept, piling up at both ends — a range set by its ends, then moved |
| `flex` | flexes them: the others stretch on one side and squeeze on the other, each keeping its share of the space, like an elastic held at both ends and at each anchor |

### API — `slider`

| Input | Type | Default | Description |
|---|---|---|---|
| `value` | `number \| number[]` | `null` | Model: `[(value)]`; also `ngModel` and form controls. |
| `min`, `max`, `step` | `number` | 0, 100, 1 | Range and step; a step of 0 is continuous. |
| `anchors` | `number[]` | `[]` | Fixed, invisible points the active track starts from; they hold the elastic in `flex` mode. |
| `collision` | `'block' \| 'push' \| 'move' \| 'flex'` | `'block'` | How a dragged handle meets the others. |
| `minDistance` | `number` | 0 | Smallest distance kept between two handles. |
| `size` | `'xs' \| 's' \| 'm' \| 'l' \| 'xl'` | `'xs'` | Track thickness 16, 24, 40, 56 or 96dp (XS: baseline M3; the others: M3 Expressive). |
| `orientation` | `'horizontal' \| 'vertical'` | `'horizontal'` | Vertical sliders are 240px tall (`--slider-length`). |
| `ticks` | `boolean` | `false` | A stop indicator at each step. |
| `valueIndicator` | `'auto' \| 'always' \| 'never'` | `'auto'` | The value above the handle: while dragged or focused from the keyboard. |
| `displayWith` | `(value: number) => string` | — | Text of a value. |
| `editable` | `boolean` | `false` | Click the track to add a handle; drag one off or press Delete to remove it. |
| `minHandles`, `maxHandles` | `number` | 1, ∞ | Limits of an editable slider. |
| `trackBackground` | `string` | — | A CSS background along the track (a hue scale…). |
| `handleLabels` | `string[]` | — | Accessible name of each handle. |
| `disabled` | `boolean` | `false` | |

`(changeEnd)` tells when a drag or a key ends; `addHandle(value)` and `removeHandle(index)` edit from code.

### API — `range-slider`

Several ranges on one track: drag an end to set a range, drag its body (or focus it and use the arrows) to move it; ends never cross. Shares `min`, `max`, `step`, `size`, `orientation`, `ticks`, `valueIndicator`, `displayWith`, `disabled` with `slider`.

| Input | Type | Default | Description |
|---|---|---|---|
| `value` | `[number, number][]` | `null` | The ranges. Model: `[(value)]`; also forms. |
| `collision` | `'block' \| 'push' \| 'move'` | `'block'` | A dragged range stops at its neighbors, pushes them, or all ranges move. |
| `minDistance` | `number` | 0 | Smallest distance between two ends. |
| `editable` | `boolean` | `false` | Click the free track to add a range; drag a body off or press Delete to remove it. |
| `newRangeWidth` | `number` | a tenth of the track | Width of a range added by a click. |
| `minRanges`, `maxRanges` | `number` | 1, ∞ | Limits of an editable range slider. |

`(changeEnd)`, `addRange(value)`, `removeRange(index)`.

### API — `palette-slider`

Color stops `{ position, color, fixed? }` on a track that shows their gradient; a handle per stop that is not fixed, fixed stops are its anchors. Same inputs as `slider` (but `anchors`), plus:

| Input / output | Type | Default | Description |
|---|---|---|---|
| `value` | `PaletteStop[]` | `null` | Model: `[(value)]`; also forms. |
| `editable` | `boolean` | `false` | Click the track to add a stop with the palette's color there; drag one off or press Delete to remove it. |
| `colorPicker` | `'builtin' \| 'none'` | `'builtin'` | A swatch opens the built-in picker, or emits `(colorRequest)`. |
| `(colorRequest)` | `{ index, stop, setColor(color) }` | | With `colorPicker="none"`. |

`(changeEnd)`, `addStop(position)`, `removeStop(index)`, `setColor(index, color)`, `openPicker(index)`.

### Palettes

```typescript
import { paletteGradient, paletteColorAt, paletteColors } from '@softwarity/sliders';

element.style.background = paletteGradient(stops);              // linear-gradient(in oklch to right, …)
paletteGradient(stops, { space: 'srgb', direction: 'to top' });  // sampled sRGB stops, for older browsers
paletteColorAt(stops, 37);                                       // the color at 37
paletteColors(stops, 256);                                       // a lookup table, for a canvas or a chart
```

`<slider-color-picker [(color)]>` is the picker the palette opens, usable on its own.

### Keyboard

| Key | Action |
|---|---|
| Tab | Each handle in turn |
| ← → ↑ ↓ | One step; with Shift, a tenth of the range |
| Page Up / Page Down, Home / End | A tenth of the range; minimum / maximum |
| Delete / Insert | Editable: removes the handle (the range) / adds one after it |
| Enter | Palette: picks the stop's color |

### Defaults, texts and theme

```typescript
providers: [
  provideSlidersOptions({ size: 'm', collision: 'push' }),
  { provide: SlidersIntl, useClass: MySlidersIntl },
]
```

```scss
@use '@softwarity/sliders/sliders-theme' as sliders;

:root {
  @include sliders.overrides((
    active-track-color: #006a6a,
  ));
}
```

Tokens (also CSS variables `--slider-<token>`): `active-track-color`, `inactive-track-color`, `handle-color`, `palette-handle-color`, `stop-indicator-color`, `stop-indicator-color-selected`, `value-indicator-container-color`, `value-indicator-label-color`, `value-indicator-label-font`, `focus-indicator-color`, `swatch-outline-color`, `color-picker-container-color`, `color-picker-container-shape`, `length`.

## License

Apache-2.0
