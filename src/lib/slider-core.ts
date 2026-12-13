import { Directionality } from '@angular/cdk/bidi';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  afterNextRender,
  booleanAttribute,
  computed,
  inject,
  input,
  numberAttribute,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { SliderOrientation, SliderSize, SliderValueIndicator } from './sliders-options';
import { clamp } from './values';

/** A handle as the core draws it. */
export interface CoreHandle {
  value: number;
  /** Text of the value indicator. */
  text: string;
  label: string;
  valueText: string;
  /** Palette swatch. */
  color?: string | null;
}

/** An active part of the track; a movable one can be dragged and focused (the body of a range). */
export interface CoreSpan {
  from: number;
  to: number;
  movable?: boolean;
  label?: string;
  valueText?: string;
}

export type CoreTarget =
  | { kind: 'handle'; index: number; onSwatch: boolean }
  | { kind: 'span'; index: number }
  | { kind: 'track' };

export interface CorePress {
  target: CoreTarget;
  value: number;
}

export interface CoreDrag {
  value: number;
  /** Value where the drag started. */
  origin: number;
  /** The pointer is far off the track, across it. */
  away: boolean;
}

export interface CoreRelease {
  target: CoreTarget;
  moved: boolean;
  away: boolean;
}

export interface CoreKey {
  kind: 'handle' | 'span';
  index: number;
  event: KeyboardEvent;
}

const SIZES: Record<SliderSize, { track: number; handle: number; radius: number }> = {
  xs: { track: 16, handle: 44, radius: 8 },
  s: { track: 24, handle: 44, radius: 8 },
  m: { track: 40, handle: 52, radius: 12 },
  l: { track: 56, handle: 68, radius: 16 },
  xl: { track: 96, handle: 108, radius: 28 },
};
/** Half the handle (4dp) plus the space on each side of it (6dp). */
const HANDLE_GAP = 8;
const DRAG_THRESHOLD = 3;
const AWAY_DISTANCE = 32;
/** A press on the track this close to a handle (px) takes the handle. */
const GRAB_DISTANCE = 16;
const MAX_TICKS = 100;
const TICK_INSET = 6;

interface Break {
  at: number;
  gap: boolean;
}

/**
 * The drawing and the gestures of a slider: track, handles, stop and value indicators, pointer and
 * keys. It holds no value: `slider`, `range-slider` and `palette-slider` give it handles and active
 * spans, and answer its events. Internal.
 */
@Component({
  selector: 'slider-core',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: {
    'class': 'slider-core',
    '[class.slider-vertical]': 'vertical()',
    '[class.slider-swatches]': 'hasSwatches()',
    '[class.slider-gradient]': 'gradient() !== null',
    '[class.slider-disabled]': 'disabled()',
    '[class.slider-dragging]': 'dragging() !== null',
    '[style.--_sl-track.px]': 'dims().track',
    '[style.--_sl-handle.px]': 'dims().handle',
    '[style.--_sl-radius.px]': 'dims().radius',
  },
  template: `
    <div #track class="slider-area" (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)" (pointerup)="onPointerUp($event)" (pointercancel)="onPointerUp($event)">
      @for (s of segments(); track $index) {
        @if (s.span !== null) {
          <div class="slider-segment slider-segment-active slider-segment-body" role="slider"
            [style]="s.style"
            [attr.data-span]="s.span"
            [attr.tabindex]="disabled() ? -1 : 0"
            [attr.aria-label]="spans()[s.span].label"
            [attr.aria-valuetext]="spans()[s.span].valueText"
            [attr.aria-valuenow]="spans()[s.span].from"
            [attr.aria-valuemin]="min()"
            [attr.aria-valuemax]="max()"
            [attr.aria-orientation]="vertical() ? 'vertical' : null"
            (keydown)="key.emit({ kind: 'span', index: s.span, event: $event })"></div>
        } @else {
          <div class="slider-segment" [class.slider-segment-active]="s.active" [style]="s.style"></div>
        }
      }
      @for (t of stopMarks(); track $index) {
        <span class="slider-stop" [class.slider-stop-active]="t.active" [style]="t.style"></span>
      }
      @for (h of handleViews(); track $index) {
        <div class="slider-handle" role="slider"
          [class.slider-handle-active]="h.active"
          [class.slider-handle-removing]="h.removing"
          [style]="h.style"
          [attr.data-handle]="h.index"
          [attr.tabindex]="disabled() ? -1 : 0"
          [attr.aria-label]="h.label"
          [attr.aria-valuemin]="min()"
          [attr.aria-valuemax]="max()"
          [attr.aria-valuenow]="h.value"
          [attr.aria-valuetext]="h.valueText"
          [attr.aria-orientation]="vertical() ? 'vertical' : null"
          [attr.aria-disabled]="disabled() || null"
          (keydown)="key.emit({ kind: 'handle', index: h.index, event: $event })"
          (focus)="focused.set(h.index)"
          (blur)="onBlur()">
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
export class SliderCore {
  private readonly dir = inject(Directionality);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly min = input(0, { transform: numberAttribute });
  readonly max = input(100, { transform: numberAttribute });
  readonly step = input(1, { transform: numberAttribute });
  readonly size = input<SliderSize>('xs');
  readonly orientation = input<SliderOrientation>('horizontal');
  readonly ticks = input(false, { transform: booleanAttribute });
  readonly valueIndicator = input<SliderValueIndicator>('auto');
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly handles = input<readonly CoreHandle[]>([]);
  /** Active parts of the track, in values. */
  readonly spans = input<readonly CoreSpan[]>([]);
  /** A background painted along the whole track instead of the active and inactive colors. */
  readonly gradient = input<string | null>(null);
  /** Handle being dragged, as the owner decides (it may add one on a press). */
  readonly dragging = input<number | null>(null);
  /** Handle taken off the track: not drawn. */
  readonly removing = input<number | null>(null);

  readonly press = output<CorePress>();
  readonly drag = output<CoreDrag>();
  readonly release = output<CoreRelease>();
  readonly key = output<CoreKey>();
  readonly touched = output<void>();

  private readonly trackRef = viewChild.required<ElementRef<HTMLElement>>('track');
  private readonly rtl = computed(() => this.dir.valueSignal() === 'rtl');
  readonly vertical = computed(() => this.orientation() === 'vertical');
  protected readonly dims = computed(() => SIZES[this.size()] ?? SIZES.xs);
  protected readonly hasSwatches = computed(() => this.handles().some(h => !!h.color));
  private readonly length = signal(0);
  protected readonly focused = signal<number | null>(null);

  private gesture: { pointerId: number; target: CoreTarget; startX: number; startY: number; origin: number; moved: boolean; away: boolean } | null = null;
  private keyboardFocus = false;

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
    // The value shows when a handle is focused from the keyboard, as when it is dragged.
    if (typeof document !== 'undefined') {
      const onKey = () => (this.keyboardFocus = true);
      const onPointer = () => (this.keyboardFocus = false);
      document.addEventListener('keydown', onKey, true);
      document.addEventListener('pointerdown', onPointer, true);
      this.destroyRef.onDestroy(() => {
        document.removeEventListener('keydown', onKey, true);
        document.removeEventListener('pointerdown', onPointer, true);
      });
    }
  }

  // ------------------------------------------------------------------ geometry

  private fraction(value: number): number {
    const range = this.max() - this.min();
    return range > 0 ? clamp((value - this.min()) / range, 0, 1) : 0;
  }

  /** Physical offset (px) of a distance from the start of the track. */
  private physical(offset: number, size = 0): number {
    const length = this.length();
    return this.vertical() || this.rtl() ? length - offset - size : offset;
  }

  private readonly drawnHandles = computed(() => {
    const removed = this.removing();
    return this.handles().filter((_, i) => i !== removed);
  });

  protected readonly segments = computed(() => {
    const length = this.length();
    if (!length) {
      return [];
    }
    const gradient = this.gradient();
    const px = (v: number) => this.fraction(v) * length;
    const handles = this.drawnHandles().map(h => px(h.value));
    const spans = gradient ? [] : this.spans().map(s => ({ from: px(Math.min(s.from, s.to)), to: px(Math.max(s.from, s.to)), movable: !!s.movable }));
    // The track breaks at each handle (with a gap) and where it turns active or inactive.
    const breaks: Break[] = [{ at: 0, gap: false }, { at: length, gap: false }];
    handles.forEach(at => breaks.push({ at, gap: true }));
    spans.forEach(s => breaks.push({ at: s.from, gap: false }, { at: s.to, gap: false }));
    breaks.sort((a, b) => a.at - b.at);
    const merged: Break[] = [];
    for (const b of breaks) {
      const last = merged[merged.length - 1];
      if (last && Math.abs(last.at - b.at) < 0.5) {
        last.gap = last.gap || b.gap;
      } else {
        merged.push({ ...b });
      }
    }
    const radius = this.dims().radius;
    const out = [];
    for (let i = 0; i < merged.length - 1; i++) {
      const a = merged[i];
      const b = merged[i + 1];
      const start = a.at + (a.gap ? HANDLE_GAP : 0);
      const end = b.at - (b.gap ? HANDLE_GAP : 0);
      if (end - start < 0.5) {
        continue;
      }
      const middle = (start + end) / 2;
      const spanIndex = spans.findIndex(s => middle > s.from && middle < s.to);
      const startRadius = i === 0 && !a.gap ? radius : a.gap ? 2 : 0;
      const endRadius = i === merged.length - 2 && !b.gap ? radius : b.gap ? 2 : 0;
      out.push({
        active: spanIndex >= 0,
        span: spanIndex >= 0 && spans[spanIndex].movable ? spanIndex : null,
        style: this.segmentStyle(start, end, startRadius, endRadius, gradient),
        start,
        end,
      });
    }
    return out;
  });

  private segmentStyle(start: number, end: number, startRadius: number, endRadius: number, gradient: string | null): Record<string, string> {
    const size = end - start;
    const pos = this.physical(start, size);
    const length = this.length();
    const startSide = this.vertical() ? 'bottom' : this.rtl() ? 'right' : 'left';
    const endSide = this.vertical() ? 'top' : this.rtl() ? 'left' : 'right';
    const style: Record<string, string> = {};
    const corners: Record<string, string[]> = {
      left: ['top-left', 'bottom-left'],
      right: ['top-right', 'bottom-right'],
      top: ['top-left', 'top-right'],
      bottom: ['bottom-left', 'bottom-right'],
    };
    corners[startSide].forEach(k => (style[`border-${k}-radius`] = `${startRadius}px`));
    corners[endSide].forEach(k => (style[`border-${k}-radius`] = `${endRadius}px`));
    if (this.vertical()) {
      style['top'] = `${pos}px`;
      style['height'] = `${size}px`;
    } else {
      style['left'] = `${pos}px`;
      style['width'] = `${size}px`;
    }
    if (gradient) {
      // Every segment shows its own part of one background spread over the whole track.
      style['background-image'] = gradient;
      style['background-size'] = this.vertical() ? `100% ${length}px` : `${length}px 100%`;
      style['background-position'] = this.vertical() ? `0 ${-pos}px` : `${-pos}px 0`;
    }
    return style;
  }

  protected readonly stopMarks = computed(() => {
    const length = this.length();
    const out: { active: boolean; style: Record<string, string> }[] = [];
    if (!length || this.gradient()) {
      return out;
    }
    const segments = this.segments();
    const activeAt = (offset: number) => segments.some(s => s.active && offset >= s.start && offset <= s.end);
    const handles = this.drawnHandles().map(h => this.fraction(h.value) * length);
    const add = (offset: number) => {
      // A handle hides the stop under it.
      if (handles.some(h => Math.abs(h - offset) < HANDLE_GAP + 2)) {
        return;
      }
      const at = this.physical(offset);
      out.push({ active: activeAt(offset), style: this.vertical() ? { top: `${at}px` } : { left: `${at}px` } });
    };
    const min = this.min();
    const max = this.max();
    const step = this.step();
    if (this.ticks() && step > 0 && (max - min) / step <= MAX_TICKS) {
      for (let v = min; v <= max + 1e-9; v += step) {
        add(clamp(this.fraction(v) * length, TICK_INSET, length - TICK_INSET));
      }
    } else {
      // End stops on the inactive track, for its contrast with the background.
      if (!activeAt(TICK_INSET)) {
        add(TICK_INSET);
      }
      if (!activeAt(length - TICK_INSET)) {
        add(length - TICK_INSET);
      }
    }
    return out;
  });

  protected readonly handleViews = computed(() => {
    const length = this.length();
    const indicator = this.valueIndicator();
    const dragging = this.dragging();
    const focused = this.focused();
    const removing = this.removing();
    return this.handles().map((h, index) => {
      const at = this.physical(this.fraction(h.value) * length);
      const active = dragging === index || focused === index;
      return {
        ...h,
        index,
        active,
        removing: removing === index,
        showValue: indicator === 'always' || (indicator === 'auto' && (dragging === index || (focused === index && this.keyboardFocus))),
        style: this.vertical() ? { top: `${at}px` } : { left: `${at}px` },
      };
    });
  });

  // ------------------------------------------------------------------ elements

  handleElement(index: number): HTMLElement | null {
    return this.trackRef().nativeElement.querySelector<HTMLElement>(`.slider-handle[data-handle="${index}"]`);
  }

  swatchElement(index: number): HTMLElement | null {
    return this.handleElement(index)?.querySelector<HTMLElement>('.slider-swatch') ?? this.handleElement(index);
  }

  /** Focuses handle `index`, after the next render if it is not there yet. */
  focusHandle(index: number): void {
    const el = this.handleElement(index);
    if (el) {
      el.focus({ preventScroll: true });
    } else {
      queueMicrotask(() => this.handleElement(index)?.focus({ preventScroll: true }));
    }
  }

  focusSpan(index: number): void {
    queueMicrotask(() => this.trackRef().nativeElement.querySelector<HTMLElement>(`[data-span="${index}"]`)?.focus({ preventScroll: true }));
  }

  protected onBlur(): void {
    this.focused.set(null);
    this.touched.emit();
  }

  // ------------------------------------------------------------------ pointer

  /** Value under a pointer. */
  private valueAt(event: PointerEvent): number {
    const rect = this.trackRef().nativeElement.getBoundingClientRect();
    const offset = this.vertical() ? rect.bottom - event.clientY : this.rtl() ? rect.right - event.clientX : event.clientX - rect.left;
    const length = this.length() || 1;
    return this.min() + clamp(offset / length, 0, 1) * (this.max() - this.min());
  }

  protected onPointerDown(event: PointerEvent): void {
    if (this.disabled() || event.button !== 0) {
      return;
    }
    const element = event.target as HTMLElement;
    const handle = element.closest<HTMLElement>('[data-handle]');
    const span = element.closest<HTMLElement>('[data-span]');
    const value = this.valueAt(event);
    let target: CoreTarget = handle
      ? { kind: 'handle', index: Number(handle.dataset['handle']), onSwatch: element.classList.contains('slider-swatch') }
      : span
        ? { kind: 'span', index: Number(span.dataset['span']) }
        : { kind: 'track' };
    if (target.kind === 'track') {
      // Close to a handle: the press was meant for it, not for the track (no handle added).
      const near = this.nearestHandleWithin(value, GRAB_DISTANCE);
      if (near !== null) {
        target = { kind: 'handle', index: near, onSwatch: false };
      }
    }
    event.preventDefault();
    try {
      this.trackRef().nativeElement.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointer: the drag works without capture.
    }
    this.gesture = { pointerId: event.pointerId, target, startX: event.clientX, startY: event.clientY, origin: value, moved: false, away: false };
    if (span && target.kind === 'span') {
      span.focus({ preventScroll: true });
    }
    this.press.emit({ target, value });
  }

  /** The handle within `distance` px of `value`, or null. */
  private nearestHandleWithin(value: number, distance: number): number | null {
    const length = this.length();
    const range = this.max() - this.min();
    if (!length || !(range > 0)) {
      return null;
    }
    let best: number | null = null;
    let bestPx = distance;
    this.handles().forEach((h, i) => {
      const px = (Math.abs(h.value - value) / range) * length;
      if (px <= bestPx && i !== this.removing()) {
        best = i;
        bestPx = px;
      }
    });
    return best;
  }

  protected onPointerMove(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture || gesture.pointerId !== event.pointerId) {
      return;
    }
    if (!gesture.moved && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) < DRAG_THRESHOLD) {
      return;
    }
    gesture.moved = true;
    const rect = this.trackRef().nativeElement.getBoundingClientRect();
    const across = this.vertical()
      ? Math.max(rect.left - event.clientX, event.clientX - rect.right)
      : Math.max(rect.top - event.clientY, event.clientY - rect.bottom);
    gesture.away = across > AWAY_DISTANCE;
    this.drag.emit({ value: this.valueAt(event), origin: gesture.origin, away: gesture.away });
  }

  protected onPointerUp(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture || gesture.pointerId !== event.pointerId) {
      return;
    }
    this.gesture = null;
    this.release.emit({ target: gesture.target, moved: gesture.moved, away: gesture.away });
  }
}
