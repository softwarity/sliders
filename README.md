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

Material Design 3 sliders for Angular, with as many handles as needed: standard, centered or multi, each handle free; ranges whose ends never cross, several on one track; anchors, five sizes and vertical. And a palette editor: OKLCH gradients, stops added and removed, a built-in color picker.

**[Live Demo](https://softwarity.github.io/sliders/)**

<p align="center">
  <a href="https://softwarity.github.io/sliders/">
    <img src="assets/palette.png" alt="Palette slider coloring a relief map" width="800">
  </a>
</p>

## Features

- **Any number of handles** — one value or many, each handle free: it may pass the others, and handle i always stays `value[i]`; a class or a color per handle
- **Anchors** — fixed, invisible points the active track starts from: `[anchors]="[0]"` makes a centered slider; `noFill` for no active track at all
- **Ranges** — `range-slider`: ends that never cross, drag an end to set a range, its body to move it, the free track to add one; ranges block or push each other
- **M3 and M3 Expressive** — the baseline XS slider, and the S, M, L and XL sizes; horizontal or vertical; stop indicators; value indicator
- **Palettes** — `palette-slider`: `{ position, color }` stops on a track that shows their gradient mixed in OKLCH; fixed stops (start, end, a middle white) are anchors with a color
- **Editable** — click the track to add a handle, a range or a stop, drag it off or press Delete to remove it; handles at one place share a split bar, and the first move takes the one going that way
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
  range = signal([[25, 75]]);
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
<range-slider [(value)]="range" />
<slider [min]="-50" [max]="50" [anchors]="[0]" [(value)]="balance" />
<range-slider [(value)]="hours" editable />
<palette-slider [(value)]="palette" editable size="m" />
```

Three components on one core: `slider` for numbers (one free handle per number), `range-slider` for ranges, `palette-slider` for color stops. In `slider`, the active track runs from the lowest to the highest point, handles and anchors together (from the start with one handle alone); `noFill` leaves it all inactive.

### Scales

`scale` spreads the values along the track: `'log'` for durations, distances, frequencies or prices; any increasing or decreasing function for the rest (`Math.sqrt`, a piecewise function); `{ forward, inverse }` to give its exact inverse. It gives more room to some values: the value stays a plain number from `min` to `max` on its `step`, only its place on the track changes. Values, `step`, `ticks` and the keys stay in values; Page Up / Page Down and the drag follow the track. `slider` and `range-slider`.

```html
<slider scale="log" [min]="1" [max]="3650" [ticks]="[1, 7, 30, 90, 365, 3650]" [displayWith]="duration" [(value)]="retention" />
<slider [scale]="fine" [min]="0" [max]="1000" [(value)]="distance" />
```

```typescript
// A retention in days: to the day at the start, looser further on.
duration = (days: number) => (days < 30 ? `${days} d` : days < 365 ? `${Math.round(days / 30.4)} mo` : `${+(days / 365).toFixed(1)} y`);
// Piecewise: 0–100 on the first half of the track, 100–1000 on the second.
fine = (v: number) => (v <= 100 ? v : 100 + (v - 100) / 9);
// With its exact inverse, instead of the search the slider does without one.
cube: SliderScale = { forward: v => v ** 3, inverse: Math.cbrt };
```

### Values

`values` lists the values allowed, one per notch: the notches are evenly spaced and each gives its own value, for steps that change along the way. `min`, `max`, `step` and `scale` are then unused; the arrow keys go to the next value, `ticks` marks each one, a value given in comes to the nearest. `slider` and `range-slider`.

```html
<slider [values]="retentions" ticks [displayWith]="duration" [(value)]="retention" />
```

```typescript
// 50 notches, in days: 1 to 30 days, 2 to 11 months, a year, 2 to 10 years.
retentions = [
  ...Array.from({ length: 30 }, (_, i) => i + 1),
  ...Array.from({ length: 10 }, (_, i) => (i + 2) * 30),
  365,
  ...Array.from({ length: 9 }, (_, i) => (i + 2) * 365),
];
// A formula of the notch works the same: squares = Array.from({ length: 101 }, (_, i) => i ** 2);
```

### Free handles

The handles of a `slider` are free: each moves on its own and may pass the others, and handle i always stays `value[i]` (the value is never sorted), so each handle can mean something of its own. A new handle comes last. Ends that must not cross are a range: `range-slider`.

### Collisions

The ranges of `range-slider` and the stops of `palette-slider` keep their order: a dragged one meets the others.

| `collision` | A dragged range or stop… |
|---|---|
| `block` | stops against its neighbors |
| `push` | pushes the neighbors it meets; they come back as it returns, until the drag ends |
| `flex` | `palette-slider` only: flexes them, the others stretch on one side and squeeze on the other, each keeping its share of the space, like an elastic held at both ends and at each fixed stop |

### A style per handle

`handleClasses` puts a class on each handle, by index, and on its value indicator; your stylesheet colors them. The handles being free, a class follows its handle when they cross:

```html
<!-- value[0]: the maximum age, value[1]: the look-back; in either order -->
<slider noFill [handleClasses]="['max-age', 'look-back']" [handleLabels]="['Maximum age', 'Look-back']" [(value)]="window" />
```

```css
/* In a global stylesheet (or ::ng-deep): the handles are inside the slider. */
.max-age {
  --slider-handle-color: #d32f2f;                  /* the handle */
  --slider-focus-indicator-color: #ef9a9a;         /* its focus ring */
  --slider-value-indicator-container-color: #d32f2f; /* its value bubble */
  --slider-value-indicator-label-color: #ffffff;   /* the text in it */
}
```

`handleColors` is the shortcut for the handle color alone: `[handleColors]="['#d32f2f', '#1976d2']"`. A disabled slider grays them all.

### API — `slider`

| Input | Type | Default | Description |
|---|---|---|---|
| `value` | `number \| number[]` | `null` | Model: `[(value)]`; also `ngModel` and form controls. |
| `min`, `max`, `step` | `number` | 0, 100, 1 | Range and step; a step of 0 is continuous. |
| `anchors` | `number[]` | `[]` | Fixed, invisible points the active track starts from. |
| `noFill` | `boolean` | `false` | No active track: the whole track stays inactive, the handles alone tell the values. |
| `scale` | `'linear' \| 'log' \| SliderScale` | `'linear'` | How values spread along the track: evenly, on a log scale (`min` > 0), or through a function of yours. |
| `values` | `number[]` | — | The values allowed, one per notch, evenly spaced (`min`, `max`, `step` and `scale` then unused): days, then months, then years… |
| `size` | `'xs' \| 's' \| 'm' \| 'l' \| 'xl'` | `'xs'` | Track thickness 16, 24, 40, 56 or 96dp (XS: baseline M3; the others: M3 Expressive). |
| `orientation` | `'horizontal' \| 'vertical'` | `'horizontal'` | Vertical sliders are 240px tall (`--slider-length`). |
| `ticks` | `boolean \| number \| number[]` | `false` | Stop indicators, apart from the step: at each step (`true`), every N from `min`, or at the given values. Past 100 intervals, `true` or a number marks a multiple of it instead, with a dev-mode warning. |
| `valueIndicator` | `'auto' \| 'always' \| 'never'` | `'auto'` | The value above the handle: while dragged or focused from the keyboard. The 44px bubble covers what sits above the slider; when the value is already shown beside it, use `never` (with `displayWith` for the value read aloud). |
| `displayWith` | `(value: number) => string` | — | Text of a value. |
| `editable` | `boolean` | `false` | Click the track to add a handle; drag one off or press Delete to remove it. |
| `minHandles`, `maxHandles` | `number` | 1, ∞ | Limits of an editable slider. |
| `removeDistance` | `number` | 32 | How far off the track (px) a dragged handle goes before it is removed on release. |
| `trackBackground` | `string` | — | A CSS background along the whole track, instead of the active and inactive colors (a hue scale…). |
| `activeTrackBackground` | `string` | — | A CSS background for the active track only (a gradient…), laid over the whole track: the fill shows the part it covers, so each value keeps its color. |
| `handleLabels` | `string[]` | — | Accessible name of each handle. |
| `handleClasses` | `string[]` | — | A CSS class per handle, by index, on the handle and its value indicator. |
| `handleColors` | `string[]` | — | A color per handle, by index (`--slider-handle-color`). |
| `disabled` | `boolean` | `false` | |

`(changeEnd)` tells when a drag or a key ends; `addHandle(value)` and `removeHandle(index)` edit from code.

`(valueChange)` emits `number | number[] | null`. With a one-way value (a `computed`), take the number out:

```html
<slider [value]="distance()" (valueChange)="setDistance($any($event))" />
```

### API — `range-slider`

Several ranges on one track: drag an end to set a range, drag its body (or focus it and use the arrows) to move it; ends never cross. Shares `min`, `max`, `step`, `scale`, `values`, `size`, `orientation`, `ticks`, `valueIndicator`, `displayWith`, `removeDistance`, `disabled` with `slider`.

| Input | Type | Default | Description |
|---|---|---|---|
| `value` | `[number, number][]` | `null` | The ranges. Model: `[(value)]`; also forms. |
| `collision` | `'block' \| 'push'` | `'block'` | A dragged range, or end, stops at its neighbors or pushes them. |
| `minDistance` | `number` | 0 | Smallest distance between two ends. |
| `editable` | `boolean` | `false` | Click the free track to add a range; drag a body off or press Delete to remove it. |
| `newRangeWidth` | `number` | a tenth of the track | Width of a range added by a click. |
| `minRanges`, `maxRanges` | `number` | 1, ∞ | Limits of an editable range slider. |
| `activeTrackBackground` | `string` | — | A CSS background for the ranges only, laid over the whole track: each range shows the part it covers. |

`(changeEnd)`, `addRange(value)`, `removeRange(index)`.

### API — `palette-slider`

Color stops `{ position, color, fixed? }` on a track that shows their gradient; a handle per stop that is not fixed, fixed stops are its anchors. Shares `min`, `max`, `step`, `size`, `orientation`, `ticks`, `displayWith`, `handleLabels`, `minHandles`, `maxHandles`, `removeDistance`, `disabled` with `slider`, plus:

| Input / output | Type | Default | Description |
|---|---|---|---|
| `value` | `PaletteStop[]` | `null` | Model: `[(value)]`; also forms. |
| `collision` | `'block' \| 'push' \| 'flex'` | `'block'` | How a dragged stop meets the others (see Collisions); the fixed stops hold the elastic. |
| `minDistance` | `number` | 0 | Smallest distance kept between two stops. |
| `editable` | `boolean` | `false` | Click the track to add a stop with the palette's color there; drag one off or press Delete to remove it. |
| `valueIndicator` | `'auto' \| 'always' \| 'never'` | `'never'` | No bubble by default: a stop's position says little, its swatch says it. |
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
  provideSlidersOptions({ size: 'm', collision: 'push', removeDistance: 48 }), // collision: palette-slider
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

Each token is also a CSS variable, `--slider-<token>`, which can be set on any ancestor or on the component itself:

```css
slider.distance { --slider-active-track-color: #006a6a; }
```

| Token | Colors or sets | Default |
|---|---|---|
| `active-track-color` | Active track | `--mat-sys-primary` |
| `inactive-track-color` | Inactive track | `--mat-sys-secondary-container` |
| `handle-color` | Handles | `--mat-sys-primary` |
| `palette-handle-color` | Handles of `palette-slider` | `--mat-sys-on-surface` |
| `stop-indicator-color` | Stops on the inactive track | `--mat-sys-on-secondary-container` |
| `stop-indicator-color-selected` | Stops on the active track | `--mat-sys-on-primary` |
| `value-indicator-container-color` | Value indicator bubble | `--mat-sys-inverse-surface` |
| `value-indicator-label-color` | Value indicator text | `--mat-sys-inverse-on-surface` |
| `value-indicator-label-font` | Value indicator font | `--mat-sys-label-large` |
| `focus-indicator-color` | Focus ring | `--mat-sys-secondary` |
| `swatch-outline-color` | Outline of the palette swatches | `--mat-sys-surface` |
| `color-picker-container-color` | Color picker background | `--mat-sys-surface-container-high` |
| `color-picker-container-shape` | Color picker corners | `--mat-sys-corner-large` (16px) |
| `length` | Length of vertical sliders | 240px |

## From 1.x to 2.0

`slider` lost its collisions: its handles are free, they pass each other and the value is never sorted.

- A range made of two handles, `<slider [(value)]="range" [minDistance]="10" />` with `range = [25, 75]`, becomes `<range-slider [(value)]="range" [minDistance]="10" />` with `range = [[25, 75]]`: ends that never cross, and a body that moves both.
- `collision` and `minDistance` on `slider` are gone; `collision="push"` or `"flex"` between handles has no replacement there (`range-slider` blocks or pushes ranges, `palette-slider` keeps the three).
- A handle added on an editable `slider` comes last, instead of in order.
- `provideSlidersOptions({ collision })` now sets `palette-slider` only.

## Testing

Each handle is an element with `role="slider"` inside the component. jsdom has no layout, so in unit tests drive it from the keyboard (ArrowRight, Home, End, PageUp…) and read `aria-valuenow` / `aria-valuetext`; pointer drags need a real browser.

```typescript
const handle = fixture.nativeElement.querySelector('[role="slider"]');
handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
await fixture.whenStable();
expect(handle.getAttribute('aria-valuenow')).toBe('55');
expect(handle.getAttribute('aria-valuetext')).toBe('55 km');  // displayWith
```

## License

Apache-2.0
