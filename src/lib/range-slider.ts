import { ChangeDetectionStrategy, Component, ViewEncapsulation, booleanAttribute, computed, forwardRef, input, model, numberAttribute, output, signal } from '@angular/core';
import { NG_VALUE_ACCESSOR } from '@angular/forms';
import { SliderBase } from './slider-base';
import { SliderCore } from './slider-core';
import type { CoreDrag, CoreHandle, CoreKey, CorePress, CoreRelease, CoreSpan } from './slider-core';
import type { SliderScale } from './scale';
import { clamp, moveHandle, moveRange, nearestHandle } from './values';

/** A range: its start and its end. */
export type SliderRange = [number, number];

/** How a dragged range meets the others: it stops, or pushes them. */
export type RangeCollision = 'block' | 'push';

/**
 * Several ranges on one track: drag an end to set a range, drag its body to move it.
 *
 * ```html
 * <range-slider [(value)]="hours" />                  <!-- [[8, 12], [14, 18]] -->
 * <range-slider [(value)]="hours" collision="push" editable />
 * ```
 */
@Component({
  selector: 'range-slider',
  exportAs: 'rangeSlider',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [SliderCore],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => RangeSlider), multi: true }],
  template: `
    <slider-core
      [min]="lo()" [max]="hi()" [step]="step()" [size]="size()" [orientation]="orientation()"
      [ticks]="tickValues()" [scale]="scaleMap().linear ? null : scaleMap()" [valueIndicator]="valueIndicator()" [disabled]="isDisabled()"
      [handles]="coreHandles()" [spans]="spans()" [activeGradient]="activeTrackBackground()"
      [dragging]="draggingHandle()" [removing]="removingHandles()" [removeDistance]="removeDistance()"
      (press)="onPress($event)" (drag)="onDrag($event)" (release)="onRelease($event)"
      (key)="onKey($event)" (touched)="onTouched()" />
  `,
})
export class RangeSlider extends SliderBase<SliderRange[] | null> {
  /** The ranges, `[start, end]` each, sorted and apart. Model: `[(value)]`; also `ngModel` and forms. */
  readonly value = model<SliderRange[] | null>(null);
  /** A dragged range, or end, stops at its neighbors or pushes them. An end never crosses another. */
  readonly collision = input<RangeCollision>('block');
  /**
   * A CSS background for the ranges only (a gradient…), laid over the whole track: each range shows
   * the part it covers. The rest of the track keeps its color.
   */
  readonly activeTrackBackground = input<string | null>(null);
  /** How values spread along the track: `'linear'`, `'log'`, or a function of yours (see `SliderScale`). */
  readonly scale = input<SliderScale>('linear');
  protected override scaleSetting(): SliderScale {
    return this.scale();
  }
  /**
   * The values allowed, one per notch, each notch the same length of track (`min`, `max`, `step`
   * and `scale` then unused): days, then months, then years… The value given is one of them.
   */
  readonly values = input<readonly number[] | null>(null);
  protected override valueList(): readonly number[] | null {
    return this.values();
  }
  /** Smallest distance between two ends (within a range and between ranges). */
  readonly minDistance = input(0, { transform: numberAttribute });
  /** Click the track to add a range; drag one off the track or press Delete to remove it. */
  readonly editable = input(false, { transform: booleanAttribute });
  /** Width of a range added by a click; a tenth of the track by default. */
  readonly newRangeWidth = input<number | null, unknown>(null, { transform: (v: unknown) => (v == null || v === '' ? null : numberAttribute(v)) });
  readonly minRanges = input(1, { transform: numberAttribute });
  readonly maxRanges = input(Infinity, { transform: numberAttribute });

  /** A drag or a keyboard change ended: the value it left. */
  readonly changeEnd = output<SliderRange[] | null>();

  /** The ranges, sorted, each start before its end. */
  readonly ranges = computed<SliderRange[]>(() => {
    const value = this.value() ?? [];
    // With a list, a value given in comes to the nearest of it.
    const near = this.list() ? (v: number) => this.snapValue(v) : (v: number) => v;
    return value
      .map(([a, b]) => (a <= b ? [near(a), near(b)] : [near(b), near(a)]) as SliderRange)
      .sort((x, y) => x[0] - y[0]);
  });

  private readonly ends = computed(() => this.ranges().flat());
  private readonly drag = signal<{ kind: 'handle' | 'body'; index: number } | null>(null);
  private readonly removing = signal(false);
  protected readonly draggingHandle = computed(() => (this.drag()?.kind === 'handle' ? this.drag()!.index : null));
  /** The range dragged off the track: its ends and body faded, until it is dropped. */
  private readonly removingRange = computed(() => (this.removing() ? (this.drag()?.index ?? null) : null));
  protected readonly removingHandles = computed(() => {
    const range = this.removingRange();
    return range === null ? [] : [range * 2, range * 2 + 1];
  });
  private dragStart: SliderRange[] = [];
  private grabOffset = 0;
  /** A press on the free track: a click (no drag) adds a range there. */
  private pendingAdd: number | null = null;

  protected readonly coreHandles = computed<CoreHandle[]>(() => {
    const ranges = this.ranges();
    const labels = this.handleLabels();
    const texts = this.texts();
    return ranges.flatMap(([a, b], i) =>
      [a, b].map((value, end) => {
        const text = this.format(value);
        const label = labels?.[i * 2 + end] ?? (end ? texts.rangeEndLabel(i, ranges.length) : texts.rangeStartLabel(i, ranges.length));
        return { value, text, valueText: text, label };
      }),
    );
  });

  protected readonly spans = computed<CoreSpan[]>(() => {
    const ranges = this.ranges();
    const texts = this.texts();
    const removed = this.removingRange();
    return ranges.map(([from, to], i) => ({
        from,
        to,
        movable: true,
        removing: i === removed,
        label: texts.rangeLabel(i, ranges.length),
        valueText: texts.rangeText(this.format(from), this.format(to)),
      }));
  });

  writeValue(value: SliderRange[] | null): void {
    this.value.set(value);
  }

  private commit(ranges: SliderRange[]): void {
    const next = ranges.map(([a, b]) => [this.snapValue(a), this.snapValue(b)] as SliderRange);
    this.value.set(next);
    this.onChange(next);
  }

  private toRanges(ends: number[]): SliderRange[] {
    const out: SliderRange[] = [];
    for (let i = 0; i < ends.length; i += 2) {
      out.push([ends[i], ends[i + 1]]);
    }
    return out;
  }

  /** Moves end `index` (two per range); ends never cross. */
  private moveEnd(index: number, target: number, start?: SliderRange[]): void {
    const ends = moveHandle(this.ends(), index, this.snapValue(target), {
      min: this.lo(),
      max: this.hi(),
      collision: this.collision(),
      gap: this.minDistance(),
      start: start?.flat(),
    });
    this.commit(this.toRanges(ends));
  }

  /** Moves range `index` by `delta`: in values on a linear track, along the track (0 to 1) otherwise. */
  private moveBody(index: number, delta: number, start: SliderRange[]): void {
    const map = this.scaleMap();
    const list = this.list();
    if (list) {
      // Whole notches: both ends land on values of the list, the range keeps its count of them.
      const n = list.length - 1;
      delta = Math.round(delta * n) / n;
    }
    this.commit(moveRange(start, index, delta, {
      min: this.lo(),
      max: this.hi(),
      collision: this.collision(),
      gap: this.minDistance(),
      scale: map.linear ? undefined : map,
    }));
  }

  /** Adds a range around `value`, in the free space there; returns its index, or -1 without room. */
  addRange(value: number): number {
    const ranges = this.ranges();
    if (ranges.length >= this.maxRanges()) {
      return -1;
    }
    const gap = this.minDistance();
    const index = ranges.filter(([a]) => a < value).length;
    const lo = index > 0 ? ranges[index - 1][1] + gap : this.lo();
    const hi = index < ranges.length ? ranges[index][0] - gap : this.hi();
    // Only where a range of the full width fits: no sliver squeezed between two ranges.
    // The default width is a tenth of the track, measured along it.
    const map = this.scaleMap();
    const explicit = this.newRangeWidth();
    const [P, V] = explicit === null ? [map.toPosition, map.toValue] : [(v: number) => v, (p: number) => p];
    const width = explicit ?? 0.1;
    if (width <= 0 || P(hi) - P(lo) < width - 1e-9) {
      return -1;
    }
    const start = clamp(P(value) - width / 2, P(lo), P(hi) - width);
    const next = [...ranges];
    next.splice(index, 0, [V(start), V(start + width)]);
    this.commit(next);
    return index;
  }

  removeRange(index: number): void {
    const ranges = this.ranges();
    if (index >= 0 && index < ranges.length) {
      this.commit(ranges.filter((_, i) => i !== index));
    }
  }

  private canRemove(): boolean {
    return this.editable() && this.ranges().length > this.minRanges();
  }

  protected onPress({ target, value }: CorePress): void {
    this.dragStart = this.ranges();
    this.grabOffset = 0;
    this.pendingAdd = null;
    if (target.kind === 'handle') {
      const map = this.scaleMap();
      this.grabOffset = map.toPosition(value) - map.toPosition(this.ends()[target.index]);
      this.drag.set({ kind: 'handle', index: target.index });
      this.core().focusHandle(target.index);
      return;
    }
    if (target.kind === 'span') {
      this.drag.set({ kind: 'body', index: target.index });
      return;
    }
    // A press inside a range, beside its drawn body (by an end), moves that range.
    const inside = this.ranges().findIndex(([a, b]) => value >= a && value <= b);
    if (inside >= 0) {
      this.drag.set({ kind: 'body', index: inside });
      this.core().focusSpan(inside);
      return;
    }
    if (this.editable()) {
      // A click on the free track adds a range there; a drag does nothing.
      this.pendingAdd = value;
      return;
    }
    // M3 "select jump": the nearest end comes to the press.
    const index = nearestHandle(this.ends(), value);
    this.moveEnd(index, value);
    this.dragStart = this.ranges();
    this.drag.set({ kind: 'handle', index });
    this.core().focusHandle(index);
  }

  protected onDrag({ value, origin, away }: CoreDrag): void {
    const drag = this.drag();
    if (!drag) {
      return;
    }
    if (drag.kind === 'body') {
      this.removing.set(away && this.canRemove());
      if (!this.removing()) {
        const map = this.scaleMap();
        this.moveBody(drag.index, map.linear ? value - origin : map.toPosition(value) - map.toPosition(origin), this.dragStart);
      }
      return;
    }
    const map = this.scaleMap();
    this.moveEnd(drag.index, map.toValue(map.toPosition(value) - this.grabOffset), this.dragStart);
  }

  protected onRelease({ moved }: CoreRelease): void {
    if (this.pendingAdd !== null) {
      const value = this.pendingAdd;
      this.pendingAdd = null;
      if (!moved) {
        const index = this.addRange(value);
        if (index >= 0) {
          this.changeEnd.emit(this.value());
          this.core().focusSpan(index);
        }
      }
      return;
    }
    const drag = this.drag();
    this.drag.set(null);
    if (drag?.kind === 'body' && this.removing()) {
      this.removing.set(false);
      this.removeRange(drag.index);
      this.changeEnd.emit(this.value());
    } else if (moved) {
      this.changeEnd.emit(this.value());
    }
  }

  protected onKey({ kind, index, event }: CoreKey): void {
    if (this.isDisabled()) {
      return;
    }
    const range = kind === 'span' ? index : Math.floor(index / 2);
    if ((event.key === 'Delete' || event.key === 'Backspace') && this.canRemove()) {
      event.preventDefault();
      this.removeRange(range);
      this.changeEnd.emit(this.value());
      return;
    }
    if (kind === 'span') {
      const [a, b] = this.ranges()[index];
      const target = this.keyTarget(event, a);
      if (target === null) {
        return;
      }
      event.preventDefault();
      // Home and End bring the range to the ends of the track; the move is along it off a linear track.
      const map = this.scaleMap();
      const [from, to] = event.key === 'End' ? [b, this.hi()] : [a, target];
      const delta = map.linear ? to - from : map.toPosition(to) - map.toPosition(from);
      this.moveBody(index, delta, this.ranges());
      this.changeEnd.emit(this.value());
      return;
    }
    const target = this.keyTarget(event, this.ends()[index]);
    if (target === null) {
      return;
    }
    event.preventDefault();
    this.moveEnd(index, target);
    this.changeEnd.emit(this.value());
  }
}
