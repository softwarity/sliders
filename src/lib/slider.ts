import { Directionality } from '@angular/cdk/bidi';
import { Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  ViewEncapsulation,
  afterNextRender,
  booleanAttribute,
  computed,
  forwardRef,
  inject,
  input,
  model,
  numberAttribute,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { map, startWith } from 'rxjs';
import { parseColor, toHex } from './color';
import { paletteColorAt, paletteGradient } from './palette';
import type { PaletteStop } from './palette';
import { SliderColorPicker } from './slider-color-picker';
import { SlidersIntl } from './sliders-intl';
import { SLIDERS_DEFAULT_OPTIONS } from './sliders-options';
import type { SliderColorPickerMode, SliderOrientation, SliderSize, SliderValueIndicator } from './sliders-options';
import { clamp, moveHandle, nearestHandle, snap } from './values';
import type { SliderCollision } from './values';

/** The value of a slider: one number, several, or the stops of a palette. */
export type SliderValue = number | number[] | PaletteStop[];

/** A palette color asked for, when `colorPicker` is `none`. */
export interface SliderColorRequest {
  /** Index of the handle (among the stops that are not fixed). */
  index: number;
  stop: PaletteStop;
  /** Sets the stop's color. */
  setColor(color: string): void;
}

/** Track thickness, handle height and track corner of each size (dp). */
const SIZES: Record<SliderSize, { track: number; handle: number; radius: number }> = {
  xs: { track: 16, handle: 44, radius: 8 },
  s: { track: 24, handle: 44, radius: 8 },
  m: { track: 40, handle: 52, radius: 12 },
  l: { track: 56, handle: 68, radius: 16 },
  xl: { track: 96, handle: 108, radius: 28 },
};
/** Half the handle (4dp) plus the space on each side of it (6dp). */
const HANDLE_GAP = 8;
/** Movement (px) below which a press is a click, not a drag. */
const DRAG_THRESHOLD = 3;
/** Distance (px) from the track past which a dragged handle is taken off, when editable. */
const REMOVE_DISTANCE = 48;
/** More stop indicators than this would be a solid line: none are drawn. */
const MAX_TICKS = 100;

interface Segment {
  start: number;
  end: number;
  active: boolean;
  startRadius: number;
  endRadius: number;
}

/**
 * Material Design 3 slider with any number of handles: standard, range, centered (an anchor in the
 * middle), or many handles that block, push, or push and pull each other. Bound to an array of
 * `{ position, color }`, it edits a palette: a gradient in OKLCH between the stops.
 *
 * ```html
 * <slider [(value)]="volume" />
 * <slider [(value)]="range" collision="push" />
 * <slider [min]="-50" [max]="50" [anchors]="[0]" [(value)]="balance" />
 * <slider [(value)]="palette" editable size="m" />
 * ```
 */
@Component({
  selector: 'slider',
  exportAs: 'slider',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => Slider), multi: true }],
  host: {
    'class': 'slider',
    '[class.slider-vertical]': 'vertical()',
    '[class.slider-palette]': 'isPalette()',
    '[class.slider-gradient]': 'gradient() !== null',
    '[class.slider-disabled]': 'isDisabled()',
    '[class.slider-dragging]': 'dragging() !== null',
    '[class.slider-size-xs]': 'size() === "xs"',
    '[class.slider-size-s]': 'size() === "s"',
    '[class.slider-size-m]': 'size() === "m"',
    '[class.slider-size-l]': 'size() === "l"',
    '[class.slider-size-xl]': 'size() === "xl"',
    '[style.--_sl-track.px]': 'dims().track',
    '[style.--_sl-handle.px]': 'dims().handle',
    '[style.--_sl-radius.px]': 'dims().radius',
    '[attr.aria-disabled]': 'isDisabled() || null',
  },
  template: `
    <div #track class="slider-area" (pointerdown)="onAreaPointerDown($event)"
      (pointermove)="onPointerMove($event)" (pointerup)="onPointerUp($event)" (pointercancel)="onPointerUp($event)">
      @for (s of segments(); track $index) {
        <div class="slider-segment" [class.slider-segment-active]="s.active" [style]="s.style"></div>
      }
      @for (t of stopMarks(); track $index) {
        <span class="slider-stop" [class.slider-stop-active]="t.active" [style]="t.style"></span>
      }
      @for (h of handleViews(); track h.key) {
        <div class="slider-handle" role="slider"
          [class.slider-handle-active]="h.active"
          [class.slider-handle-removing]="h.removing"
          [style]="h.style"
          [attr.tabindex]="isDisabled() ? -1 : 0"
          [attr.aria-label]="h.label"
          [attr.aria-valuemin]="min()"
          [attr.aria-valuemax]="max()"
          [attr.aria-valuenow]="h.value"
          [attr.aria-valuetext]="h.valueText"
          [attr.aria-orientation]="vertical() ? 'vertical' : null"
          [attr.aria-disabled]="isDisabled() || null"
          (keydown)="onKeydown($event, h.index)"
          (focus)="focused.set(h.index)"
          (blur)="onHandleBlur()">
          @if (h.color) {
            <span class="slider-swatch" [style.background]="h.color" aria-hidden="true"></span>
          }
          @if (h.showValue) {
            <span class="slider-value" aria-hidden="true">{{ h.text }}</span>
          }
        </div>
      }
    </div>
  `,
  styleUrl: './slider.scss',
})
export class Slider implements ControlValueAccessor {
  private readonly defaults = inject(SLIDERS_DEFAULT_OPTIONS, { optional: true }) ?? {};
  private readonly intl = inject(SlidersIntl);
  private readonly dir = inject(Directionality);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly overlay = inject(Overlay);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  /**
   * One number (one handle), several (one handle each), or palette stops `{ position, color,
   * fixed? }`: a handle per stop that is not fixed. Model: `[(value)]`; also `ngModel` and forms.
   */
  readonly value = model<SliderValue | null>(null);
  readonly min = input(0, { transform: numberAttribute });
  readonly max = input(100, { transform: numberAttribute });
  /** Values snap to this step; 0 for a continuous slider. */
  readonly step = input(1, { transform: numberAttribute });
  /**
   * Fixed points that cannot be dragged: the active track runs from the lowest to the highest of
   * the handles and anchors. `[anchors]="[0]"` in a -50..50 slider makes a centered slider.
   */
  readonly anchors = input<readonly number[]>([]);
  /** A dragged handle stops at its neighbors, pushes them, or pushes and pulls them all. */
  readonly collision = input<SliderCollision>(this.defaults.collision ?? 'block');
  /** Smallest distance kept between two handles. */
  readonly minDistance = input(0, { transform: numberAttribute });
  /** Track thickness: XS (16dp, the baseline slider) to XL (96dp), the M3 Expressive sizes. */
  readonly size = input<SliderSize>(this.defaults.size ?? 'xs');
  readonly orientation = input<SliderOrientation>('horizontal');
  /** Shows a stop indicator at each step. */
  readonly ticks = input(false, { transform: booleanAttribute });
  /** Value above the handle: while it is dragged or focused, always, or never. */
  readonly valueIndicator = input<SliderValueIndicator>(this.defaults.valueIndicator ?? 'auto');
  /** Text of a value, in the value indicator and for screen readers. */
  readonly displayWith = input<((value: number) => string) | null>(null);
  /** Click the track to add a handle (a stop, in a palette); drag one off the track or press Delete to remove it. */
  readonly editable = input(false, { transform: booleanAttribute });
  readonly minHandles = input<number | null, unknown>(null, { transform: (v: unknown) => (v == null || v === '' ? null : numberAttribute(v)) });
  readonly maxHandles = input(Infinity, { transform: numberAttribute });
  /** Who picks the color of a stop: the slider's own picker, or the page through `colorRequest`. */
  readonly colorPicker = input<SliderColorPickerMode>(this.defaults.colorPicker ?? 'builtin');
  /** A CSS background painted along the track instead of the active and inactive colors (a hue scale…). */
  readonly trackBackground = input<string | null>(null);
  /** Accessible name of each handle. */
  readonly handleLabels = input<readonly string[] | null>(null);
  readonly disabled = input(false, { transform: booleanAttribute });

  /** A drag or a keyboard change ended: the value it left. */
  readonly changeEnd = output<SliderValue | null>();
  /** The color of a stop is asked for (`colorPicker="none"`). */
  readonly colorRequest = output<SliderColorRequest>();

  private readonly trackRef = viewChild.required<ElementRef<HTMLElement>>('track');

  protected readonly texts = toSignal(this.intl.changes.pipe(startWith(null), map(() => ({ ...this.intl }))), { requireSync: true });
  private readonly rtl = computed(() => this.dir.valueSignal() === 'rtl');
  private readonly formDisabled = signal(false);
  readonly isDisabled = computed(() => this.disabled() || this.formDisabled());
  readonly vertical = computed(() => this.orientation() === 'vertical');
  protected readonly dims = computed(() => SIZES[this.size()] ?? SIZES.xs);
  /** Length of the track, in pixels. */
  private readonly length = signal(0);
  protected readonly focused = signal<number | null>(null);
  protected readonly dragging = signal<number | null>(null);
  /** The dragged handle is off the track: let go, it is removed. */
  private readonly removing = signal(false);

  readonly isPalette = computed(() => {
    const value = this.value();
    return Array.isArray(value) && value.length > 0 && typeof value[0] === 'object';
  });

  /** Stops of the palette, sorted. */
  readonly stops = computed<PaletteStop[]>(() => (this.isPalette() ? [...(this.value() as PaletteStop[])].sort((a, b) => a.position - b.position) : []));

  /** Positions of the handles, sorted. */
  readonly handles = computed<number[]>(() => {
    if (this.isPalette()) {
      return this.stops().filter(s => !s.fixed).map(s => s.position);
    }
    const value = this.value();
    if (value === null || value === undefined) {
      return [this.min()];
    }
    return (Array.isArray(value) ? [...(value as number[])] : [value as number]).sort((a, b) => a - b);
  });

  /** Fixed points: the anchors, and the fixed stops of a palette. */
  private readonly fixedPoints = computed<number[]>(() => [
    ...this.anchors(),
    ...this.stops().filter(s => s.fixed).map(s => s.position),
  ]);

  /** The background painted along the track, when there is one (palette, `trackBackground`). */
  protected readonly gradient = computed<string | null>(() => {
    const custom = this.trackBackground();
    if (custom) {
      return custom;
    }
    if (!this.isPalette()) {
      return null;
    }
    const direction = this.vertical() ? 'to top' : this.rtl() ? 'to left' : 'to right';
    return paletteGradient(this.stops(), { min: this.min(), max: this.max(), direction });
  });

  private fraction(value: number): number {
    const range = this.max() - this.min();
    return range > 0 ? clamp((value - this.min()) / range, 0, 1) : 0;
  }

  /** Physical offset (px) of a distance from the start of the track. */
  private physical(offset: number, size = 0): number {
    const length = this.length();
    if (this.vertical()) {
      return length - offset - size;
    }
    return this.rtl() ? length - offset - size : offset;
  }

  /** Handles drawn: without the one being taken off. */
  private readonly drawnHandles = computed(() => {
    const handles = this.handles();
    const removed = this.removing() ? this.dragging() : null;
    return handles.filter((_, i) => i !== removed);
  });

  protected readonly segments = computed(() => {
    const length = this.length();
    if (!length) {
      return [];
    }
    const gradient = this.gradient();
    const handles = this.drawnHandles().map(v => this.fraction(v) * length);
    const anchors = this.fixedPoints().map(v => this.fraction(v) * length);
    const points = [...handles, ...anchors];
    // Active track: from the lowest to the highest point; from the start with one handle alone.
    let activeLo = 0;
    let activeHi = 0;
    if (!gradient && points.length) {
      activeLo = points.length === 1 && !anchors.length ? 0 : Math.min(...points);
      activeHi = Math.max(...points);
    }
    // Where the track breaks: at each handle (with a gap), and where it turns active or inactive.
    const breaks: { at: number; gap: boolean }[] = [{ at: 0, gap: false }, { at: length, gap: false }];
    handles.forEach(at => breaks.push({ at, gap: true }));
    if (!gradient) {
      breaks.push({ at: activeLo, gap: false }, { at: activeHi, gap: false });
    }
    breaks.sort((a, b) => a.at - b.at);
    const merged: { at: number; gap: boolean }[] = [];
    for (const b of breaks) {
      const last = merged[merged.length - 1];
      if (last && Math.abs(last.at - b.at) < 0.5) {
        last.gap = last.gap || b.gap;
      } else {
        merged.push({ ...b });
      }
    }
    const radius = this.dims().radius;
    const out: Segment[] = [];
    for (let i = 0; i < merged.length - 1; i++) {
      const a = merged[i];
      const b = merged[i + 1];
      const start = a.at + (a.gap ? HANDLE_GAP : 0);
      const end = b.at - (b.gap ? HANDLE_GAP : 0);
      if (end - start < 0.5) {
        continue;
      }
      const middle = (start + end) / 2;
      out.push({
        start,
        end,
        active: !gradient && middle > activeLo && middle < activeHi,
        // The ends of the track are round, the sides of a handle nearly square, a change of color flat.
        startRadius: i === 0 && !a.gap ? radius : a.gap ? 2 : 0,
        endRadius: i === merged.length - 2 && !b.gap ? radius : b.gap ? 2 : 0,
      });
    }
    return out.map(s => this.segmentStyle(s, gradient));
  });

  private segmentStyle(s: Segment, gradient: string | null) {
    const size = s.end - s.start;
    const pos = this.physical(s.start, size);
    const length = this.length();
    // Radii of the start and end sides, on the physical sides they fall on.
    const startSide = this.vertical() ? 'bottom' : this.rtl() ? 'right' : 'left';
    const endSide = this.vertical() ? 'top' : this.rtl() ? 'left' : 'right';
    const corners: Record<string, string> = {};
    const setSide = (side: string, r: number) => {
      const keys = side === 'left' ? ['top-left', 'bottom-left'] : side === 'right' ? ['top-right', 'bottom-right'] : side === 'top' ? ['top-left', 'top-right'] : ['bottom-left', 'bottom-right'];
      keys.forEach(k => (corners[`border-${k}-radius`] = `${r}px`));
    };
    setSide(startSide, s.startRadius);
    setSide(endSide, s.endRadius);
    const style: Record<string, string> = { ...corners };
    if (this.vertical()) {
      style['top'] = `${pos}px`;
      style['height'] = `${size}px`;
    } else {
      style['left'] = `${pos}px`;
      style['width'] = `${size}px`;
    }
    if (gradient) {
      // Every segment shows its own part of one gradient spread over the whole track.
      style['background-image'] = gradient;
      style['background-size'] = this.vertical() ? `100% ${length}px` : `${length}px 100%`;
      style['background-position'] = this.vertical() ? `0 ${-pos}px` : `${-pos}px 0`;
    }
    return { active: s.active, style };
  }

  protected readonly stopMarks = computed(() => {
    const length = this.length();
    const min = this.min();
    const max = this.max();
    const step = this.step();
    const out: { active: boolean; style: Record<string, string> }[] = [];
    if (!length || this.gradient()) {
      return out;
    }
    const segments = this.segments();
    const activeAt = (offset: number) => segments.some(s => s.active && this.covers(s.style, offset));
    const add = (offset: number) => {
      const at = this.physical(offset);
      out.push({ active: activeAt(offset), style: this.vertical() ? { top: `${at}px` } : { left: `${at}px` } });
    };
    if (this.ticks() && step > 0 && (max - min) / step <= MAX_TICKS) {
      const inset = 6;
      for (let v = min; v <= max + 1e-9; v += step) {
        add(clamp(this.fraction(v) * length, inset, length - inset));
      }
    } else {
      // End stops on the inactive track, for its contrast with the background.
      const inset = 6;
      if (!activeAt(inset)) {
        add(inset);
      }
      if (!activeAt(length - inset)) {
        add(length - inset);
      }
    }
    // A handle hides the stop under it.
    const handles = this.drawnHandles().map(v => this.fraction(v) * length);
    return out.filter(t => {
      const physicalAt = parseFloat(t.style['left'] ?? t.style['top']);
      return !handles.some(h => Math.abs(this.physical(h) - physicalAt) < HANDLE_GAP + 2);
    });
  });

  /** Whether a segment style (physical) covers a distance from the start of the track. */
  private covers(style: Record<string, string>, offset: number): boolean {
    const at = this.physical(offset);
    const start = parseFloat(style['left'] ?? style['top']);
    const size = parseFloat(style['width'] ?? style['height']);
    return at >= start && at <= start + size;
  }

  protected readonly handleViews = computed(() => {
    const length = this.length();
    const handles = this.handles();
    const stops = this.stops().filter(s => !s.fixed);
    const labels = this.handleLabels();
    const texts = this.texts();
    const palette = this.isPalette();
    const indicator = this.valueIndicator();
    const dragging = this.dragging();
    const focused = this.focused();
    return handles.map((value, index) => {
      const at = this.physical(this.fraction(value) * length);
      const text = this.format(value);
      const color = palette ? (stops[index]?.color ?? null) : null;
      const active = dragging === index || focused === index;
      return {
        key: index,
        index,
        value,
        text,
        color,
        active,
        removing: this.removing() && dragging === index,
        valueText: color ? `${text}, ${color}` : text,
        label: labels?.[index] ?? (palette ? texts.stopLabel(index, handles.length) : texts.handleLabel(index, handles.length)),
        showValue: indicator === 'always' || (indicator === 'auto' && active && (dragging === index || this.keyboardFocus)),
        style: this.vertical() ? { top: `${at}px` } : { left: `${at}px` },
      };
    });
  });

  private format(value: number): string {
    const display = this.displayWith();
    if (display) {
      return display(value);
    }
    const step = this.step();
    const decimals = step > 0 ? (String(step).split('.')[1] ?? '').length : 2;
    return String(+value.toFixed(decimals));
  }

  private onChange: (value: SliderValue | null) => void = () => {};
  private onTouched: () => void = () => {};
  private drag: { index: number; pointerId: number; start: number[]; startX: number; startY: number; moved: boolean; onSwatch: boolean } | null = null;
  private keyboardFocus = false;
  private pickerRef: OverlayRef | null = null;
  private pickerIndex: number | null = null;

  constructor() {
    afterNextRender(() => {
      const host = this.host.nativeElement;
      const measure = () => this.length.set(this.vertical() ? host.clientHeight : host.clientWidth);
      measure();
      if (typeof ResizeObserver === 'function') {
        const observer = new ResizeObserver(measure);
        observer.observe(host);
        this.destroyRef.onDestroy(() => observer.disconnect());
      }
    });
    // Remember whether focus came from the keyboard: the value then shows, as when dragging.
    const onKey = () => (this.keyboardFocus = true);
    const onPointer = () => (this.keyboardFocus = false);
    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', onKey, true);
      document.addEventListener('pointerdown', onPointer, true);
      this.destroyRef.onDestroy(() => {
        document.removeEventListener('keydown', onKey, true);
        document.removeEventListener('pointerdown', onPointer, true);
        this.closePicker();
      });
    }
  }

  // ------------------------------------------------------------------ forms

  writeValue(value: SliderValue | null): void {
    this.value.set(value);
  }

  registerOnChange(fn: (value: SliderValue | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.formDisabled.set(disabled);
  }

  // ------------------------------------------------------------------ value

  /** Sets the handle positions, keeping the shape of the value (number, array, palette). */
  private commit(handles: number[], colors?: (string | null)[]): void {
    const value = this.value();
    let next: SliderValue;
    if (this.isPalette()) {
      const moving = this.stops().filter(s => !s.fixed);
      const fixed = this.stops().filter(s => s.fixed);
      const stops = handles.map((position, i) => ({ ...(moving[i] ?? {}), position, color: colors?.[i] ?? moving[i]?.color ?? '#000000' }));
      next = [...fixed, ...stops].sort((a, b) => a.position - b.position);
    } else if (Array.isArray(value)) {
      next = handles;
    } else {
      next = handles[0] ?? this.min();
    }
    this.value.set(next);
    this.onChange(next);
  }

  private snapValue(value: number): number {
    return snap(value, this.min(), this.max(), this.step());
  }

  private move(index: number, target: number, start?: number[]): void {
    const handles = this.handles();
    const moved = moveHandle(handles, index, this.snapValue(target), {
      min: this.min(),
      max: this.max(),
      collision: this.collision(),
      gap: this.minDistance(),
      start,
    }).map(v => this.snapValue(v));
    if (moved.some((v, i) => v !== handles[i])) {
      this.commit(moved);
    }
  }

  private canAdd(): boolean {
    return this.editable() && this.handles().length < this.maxHandles();
  }

  private canRemove(): boolean {
    const min = this.minHandles() ?? (this.isPalette() ? 0 : 1);
    return this.editable() && this.handles().length > min;
  }

  /** Adds a handle at `value`; its color is the palette's there. Returns its index. */
  addHandle(value: number): number {
    const position = this.snapValue(value);
    const handles = this.handles();
    const index = handles.filter(v => v <= position).length;
    const next = [...handles.slice(0, index), position, ...handles.slice(index)];
    if (this.isPalette()) {
      const colors = this.stops().filter(s => !s.fixed).map(s => s.color);
      colors.splice(index, 0, paletteColorAt(this.stops(), position) ?? '#808080');
      this.commit(next, colors);
    } else if (!Array.isArray(this.value()) && handles.length >= 1) {
      // A single value becomes several.
      this.value.set(handles);
      this.commit(next);
    } else {
      this.commit(next);
    }
    return index;
  }

  /** Removes handle `index`. */
  removeHandle(index: number): void {
    const handles = this.handles();
    if (index < 0 || index >= handles.length) {
      return;
    }
    if (this.isPalette()) {
      const colors = this.stops().filter(s => !s.fixed).map(s => s.color);
      colors.splice(index, 1);
      this.commit(handles.filter((_, i) => i !== index), colors);
    } else {
      this.commit(handles.filter((_, i) => i !== index));
    }
  }

  /** Sets the color of palette handle `index`. */
  setColor(index: number, color: string): void {
    if (!this.isPalette()) {
      return;
    }
    const colors = this.stops().filter(s => !s.fixed).map(s => s.color);
    colors[index] = color;
    this.commit(this.handles(), colors);
  }

  // ------------------------------------------------------------------ pointer

  /** Distance along the track, from its start, of a pointer position. */
  private offsetOf(event: PointerEvent): number {
    const rect = this.trackRef().nativeElement.getBoundingClientRect();
    if (this.vertical()) {
      return rect.bottom - event.clientY;
    }
    return this.rtl() ? rect.right - event.clientX : event.clientX - rect.left;
  }

  private valueAt(event: PointerEvent): number {
    const length = this.length() || 1;
    return this.min() + clamp(this.offsetOf(event) / length, 0, 1) * (this.max() - this.min());
  }

  protected onAreaPointerDown(event: PointerEvent): void {
    if (this.isDisabled() || event.button !== 0) {
      return;
    }
    const target = event.target as HTMLElement;
    const handleEl = target.closest('.slider-handle') as HTMLElement | null;
    const handleEls = Array.from(this.trackRef().nativeElement.querySelectorAll('.slider-handle'));
    let index = handleEl ? handleEls.indexOf(handleEl) : -1;
    const value = this.valueAt(event);
    if (index < 0) {
      if (this.canAdd()) {
        // Editable: a press on the track adds a handle there, which follows the drag.
        index = this.addHandle(value);
      } else {
        // M3 "select jump": the nearest handle comes to the press.
        index = nearestHandle(this.handles(), value);
        this.move(index, value);
      }
    }
    event.preventDefault();
    try {
      this.trackRef().nativeElement.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointer: the drag works without capture.
    }
    this.drag = {
      index,
      pointerId: event.pointerId,
      start: this.handles(),
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      onSwatch: target.classList.contains('slider-swatch'),
    };
    this.dragging.set(index);
    this.focusHandle(index);
  }

  protected onPointerMove(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < DRAG_THRESHOLD) {
      return;
    }
    drag.moved = true;
    if (this.canRemove()) {
      // Far off the track, across it: the handle is about to be removed.
      const rect = this.trackRef().nativeElement.getBoundingClientRect();
      const away = this.vertical()
        ? Math.max(rect.left - event.clientX, event.clientX - rect.right)
        : Math.max(rect.top - event.clientY, event.clientY - rect.bottom);
      this.removing.set(away > REMOVE_DISTANCE);
      if (this.removing()) {
        return;
      }
    }
    this.move(drag.index, this.valueAt(event), drag.start);
  }

  protected onPointerUp(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    this.drag = null;
    this.dragging.set(null);
    if (this.removing()) {
      this.removing.set(false);
      this.removeHandle(drag.index);
      this.changeEnd.emit(this.value());
      return;
    }
    if (!drag.moved && drag.onSwatch) {
      this.requestColor(drag.index);
      return;
    }
    if (drag.moved) {
      this.changeEnd.emit(this.value());
    }
  }

  private focusHandle(index: number): void {
    const el = this.trackRef().nativeElement.querySelectorAll<HTMLElement>('.slider-handle')[index];
    el?.focus({ preventScroll: true });
  }

  protected onHandleBlur(): void {
    this.focused.set(null);
    this.onTouched();
  }

  // ------------------------------------------------------------------ keyboard

  protected onKeydown(event: KeyboardEvent, index: number): void {
    if (this.isDisabled()) {
      return;
    }
    const range = this.max() - this.min();
    const step = this.step() > 0 ? this.step() : range / 100;
    const big = Math.max(step, step > 0 ? Math.round(range / 10 / step) * step : range / 10);
    const current = this.handles()[index];
    const increase = this.vertical() || !this.rtl() ? 'ArrowRight' : 'ArrowLeft';
    const decrease = this.vertical() || !this.rtl() ? 'ArrowLeft' : 'ArrowRight';
    const amount = event.shiftKey ? big : step;
    let target: number | null = null;
    switch (event.key) {
      case increase:
      case 'ArrowUp': target = current + amount; break;
      case decrease:
      case 'ArrowDown': target = current - amount; break;
      case 'PageUp': target = current + big; break;
      case 'PageDown': target = current - big; break;
      case 'Home': target = this.min(); break;
      case 'End': target = this.max(); break;
      case 'Delete':
      case 'Backspace':
        if (this.canRemove()) {
          event.preventDefault();
          this.removeHandle(index);
          this.changeEnd.emit(this.value());
          const count = this.handles().length;
          if (count) {
            queueMicrotask(() => this.focusHandle(Math.min(index, count - 1)));
          }
        }
        return;
      case 'Insert':
      case '+':
        if (this.canAdd()) {
          event.preventDefault();
          const handles = this.handles();
          const next = index < handles.length - 1 ? handles[index + 1] : this.max();
          const added = this.addHandle((current + next) / 2);
          this.changeEnd.emit(this.value());
          queueMicrotask(() => this.focusHandle(added));
        }
        return;
      case 'Enter':
        if (this.isPalette()) {
          event.preventDefault();
          this.requestColor(index);
        }
        return;
      default:
        return;
    }
    event.preventDefault();
    this.move(index, target);
    this.changeEnd.emit(this.value());
  }

  // ------------------------------------------------------------------ color

  private requestColor(index: number): void {
    const stop = this.stops().filter(s => !s.fixed)[index];
    if (!stop) {
      return;
    }
    if (this.colorPicker() === 'none') {
      this.colorRequest.emit({ index, stop, setColor: color => this.setColor(index, color) });
      return;
    }
    this.openPicker(index);
  }

  /** Opens the color picker of palette handle `index`, below its swatch. */
  openPicker(index: number): void {
    this.closePicker();
    const handle = this.trackRef().nativeElement.querySelectorAll<HTMLElement>('.slider-handle')[index];
    const anchor = handle?.querySelector<HTMLElement>('.slider-swatch') ?? handle;
    if (!anchor) {
      return;
    }
    const positions = this.vertical()
      ? [
          { originX: 'end' as const, originY: 'center' as const, overlayX: 'start' as const, overlayY: 'center' as const, offsetX: 12 },
          { originX: 'start' as const, originY: 'center' as const, overlayX: 'end' as const, overlayY: 'center' as const, offsetX: -12 },
        ]
      : [
          { originX: 'center' as const, originY: 'top' as const, overlayX: 'center' as const, overlayY: 'bottom' as const, offsetY: -12 },
          { originX: 'center' as const, originY: 'bottom' as const, overlayX: 'center' as const, overlayY: 'top' as const, offsetY: 12 },
        ];
    const ref = this.overlay.create({
      positionStrategy: this.overlay.position().flexibleConnectedTo(anchor).withPositions(positions).withPush(true).withViewportMargin(8),
      scrollStrategy: this.overlay.scrollStrategies.reposition(),
      hasBackdrop: true,
      backdropClass: 'cdk-overlay-transparent-backdrop',
      panelClass: 'slider-color-picker-panel',
    });
    this.pickerRef = ref;
    this.pickerIndex = index;
    const picker = ref.attach(new ComponentPortal(SliderColorPicker, null, this.injector));
    const stop = this.stops().filter(s => !s.fixed)[index];
    picker.setInput('color', stop.color);
    picker.setInput('removable', this.canRemove());
    picker.setInput('autofocus', true);
    picker.instance.color.subscribe(color => this.setColor(index, color));
    picker.instance.remove.subscribe(() => {
      this.removeHandle(index);
      this.changeEnd.emit(this.value());
      this.closePicker();
    });
    ref.backdropClick().subscribe(() => this.closePicker(true));
    ref.keydownEvents().subscribe(e => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.closePicker(true);
      }
    });
  }

  private closePicker(refocus = false): void {
    if (!this.pickerRef) {
      return;
    }
    const index = this.pickerIndex;
    this.pickerRef.dispose();
    this.pickerRef = null;
    this.pickerIndex = null;
    this.changeEnd.emit(this.value());
    if (refocus && index !== null) {
      this.focusHandle(index);
    }
  }
}

/** Normalizes a CSS color to `#rrggbb`, or keeps it when it cannot be read. */
export function normalizeColor(color: string): string {
  const parsed = parseColor(color);
  return parsed ? toHex(parsed) : color;
}
