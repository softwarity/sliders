import { ChangeDetectionStrategy, Component, ViewEncapsulation, booleanAttribute, computed, forwardRef, input, model, numberAttribute, output, signal } from '@angular/core';
import { NG_VALUE_ACCESSOR } from '@angular/forms';
import { SliderBase } from './slider-base';
import { SliderCore } from './slider-core';
import type { CoreDrag, CoreHandle, CoreKey, CorePress, CoreRelease, CoreSpan } from './slider-core';
import { moveHandle, nearestHandle } from './values';
import type { SliderScale } from './scale';
import type { SliderCollision } from './values';

/**
 * Material Design 3 slider with any number of handles: standard (one number), range (two),
 * centered (an anchor in the middle), or many handles that block, push or flex each other.
 *
 * ```html
 * <slider [(value)]="volume" />
 * <slider [(value)]="range" collision="push" />
 * <slider [min]="-50" [max]="50" [anchors]="[0]" [(value)]="balance" />
 * <slider [(value)]="levels" collision="flex" editable />
 * ```
 */
@Component({
  selector: 'slider',
  exportAs: 'slider',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [SliderCore],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => Slider), multi: true }],
  template: `
    <slider-core
      [min]="lo()" [max]="hi()" [step]="step()" [size]="size()" [orientation]="orientation()"
      [ticks]="tickValues()" [scale]="scaleMap().linear ? null : scaleMap()" [valueIndicator]="valueIndicator()" [disabled]="isDisabled()"
      [handles]="coreHandles()" [spans]="spans()" [gradient]="trackBackground()" [activeGradient]="activeTrackBackground()"
      [dragging]="dragging()" [removing]="removingHandles()"
      (press)="onPress($event)" (drag)="onDrag($event)" (release)="onRelease($event)"
      (key)="onKey($event)" (touched)="onTouched()" />
  `,
})
export class Slider extends SliderBase<number | number[] | null> {
  /** One number (one handle) or several (one handle each). Model: `[(value)]`; also `ngModel` and forms. */
  readonly value = model<number | number[] | null>(null);
  /**
   * Fixed points: the active track runs from the lowest to the highest of the handles and anchors.
   * `[anchors]="[0]"` in a -50..50 slider makes a centered slider. In `flex` mode, they hold the elastic.
   */
  readonly anchors = input<readonly number[]>([]);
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
  /**
   * A dragged handle stops at its neighbors, pushes them, or flexes them all; with `none`, it passes
   * them, and handle i stays value[i] (never sorted), so each handle may mean something of its own.
   */
  readonly collision = input<SliderCollision>(this.defaults.collision ?? 'block');
  /** Smallest distance kept between two handles (not with `none`). */
  readonly minDistance = input(0, { transform: numberAttribute });
  /** Click the track to add a handle; drag one off the track or press Delete to remove it. */
  readonly editable = input(false, { transform: booleanAttribute });
  readonly minHandles = input(1, { transform: numberAttribute });
  readonly maxHandles = input(Infinity, { transform: numberAttribute });
  /** A CSS background along the track instead of the active and inactive colors (a hue scale…). */
  readonly trackBackground = input<string | null>(null);
  /**
   * A CSS background for the active track only (a gradient…), laid over the whole track: the fill
   * shows the part it covers, so each value keeps its color. The inactive track keeps its color.
   */
  readonly activeTrackBackground = input<string | null>(null);
  /**
   * A CSS class per handle, by index, on the handle and on its value indicator: your stylesheet
   * colors each one (`--slider-handle-color`, `--slider-focus-indicator-color`, `--slider-value-indicator-*`).
   */
  readonly handleClasses = input<readonly (string | null | undefined)[] | null>(null);
  /** A color per handle, by index: a shortcut for `--slider-handle-color` on each. */
  readonly handleColors = input<readonly (string | null | undefined)[] | null>(null);

  /** A drag or a keyboard change ended: the value it left. */
  readonly changeEnd = output<number | number[] | null>();

  /** Positions of the handles: sorted, or in the order of the value with `collision="none"`. */
  readonly handles = computed<number[]>(() => {
    const value = this.value();
    if (value === null || value === undefined) {
      return [this.lo()];
    }
    const handles = Array.isArray(value) ? [...value] : [value];
    // With a list, a value given in comes to the nearest of it.
    const snapped = this.list() ? handles.map(v => this.snapValue(v)) : handles;
    return this.free() ? snapped : snapped.sort((a, b) => a - b);
  });

  /** `collision="none"`: the handles pass each other and keep their indexes. */
  private readonly free = computed(() => this.collision() === 'none');

  protected readonly dragging = signal<number | null>(null);
  protected readonly removing = signal(false);
  protected readonly removingHandles = computed(() => (this.removing() && this.dragging() !== null ? [this.dragging()!] : []));
  private dragStart: number[] = [];
  /** Where in the handle it was taken: it keeps that offset from the pointer, without jumping. */
  private grabOffset = 0;
  /** A press on the free track: a click (no drag) adds a handle there. */
  private pendingAdd: number | null = null;

  protected readonly coreHandles = computed<CoreHandle[]>(() => {
    const handles = this.handles();
    const labels = this.handleLabels();
    const texts = this.texts();
    const classes = this.handleClasses();
    const colors = this.handleColors();
    return handles.map((value, i) => {
      const text = this.format(value);
      return {
        value,
        text,
        valueText: text,
        label: labels?.[i] ?? texts.handleLabel(i, handles.length),
        className: classes?.[i] || null,
        handleColor: colors?.[i] || null,
      };
    });
  });

  /** Active track: from the lowest to the highest point; from the start with one handle alone. */
  protected readonly spans = computed<CoreSpan[]>(() => {
    const removed = this.removing() ? this.dragging() : null;
    const handles = this.handles().filter((_, i) => i !== removed);
    const points = [...handles, ...this.anchors()];
    if (!points.length) {
      return [];
    }
    const from = points.length === 1 && !this.anchors().length ? this.lo() : Math.min(...points);
    return [{ from, to: Math.max(...points) }];
  });

  writeValue(value: number | number[] | null): void {
    this.value.set(value);
  }

  private commit(handles: number[]): void {
    const next = Array.isArray(this.value()) || handles.length !== 1 ? handles : handles[0];
    this.value.set(next);
    this.onChange(next);
  }

  private move(index: number, target: number, start?: number[]): void {
    const handles = this.handles();
    const moved = moveHandle(handles, index, this.snapValue(target), {
      min: this.lo(),
      max: this.hi(),
      collision: this.collision(),
      gap: this.free() ? 0 : this.minDistance(),
      start,
      pins: this.anchors(),
      scale: this.scaleMap(),
    }).map(v => this.snapValue(v));
    if (moved.some((v, i) => v !== handles[i])) {
      this.commit(moved);
    }
  }

  private canAdd(): boolean {
    return this.editable() && this.handles().length < this.maxHandles();
  }

  private canRemove(): boolean {
    return this.editable() && this.handles().length > this.minHandles();
  }

  /** Adds a handle at `value`; returns its index (the last one with `collision="none"`). */
  addHandle(value: number): number {
    const position = this.snapValue(value);
    const handles = this.handles();
    // Free handles keep their indexes: the new one comes last.
    const index = this.free() ? handles.length : handles.filter(v => v <= position).length;
    this.commit([...handles.slice(0, index), position, ...handles.slice(index)]);
    return index;
  }

  removeHandle(index: number): void {
    const handles = this.handles();
    if (index >= 0 && index < handles.length) {
      this.commit(handles.filter((_, i) => i !== index));
    }
  }

  protected onPress({ target, value }: CorePress): void {
    let index: number;
    this.grabOffset = 0;
    this.pendingAdd = null;
    if (target.kind === 'handle') {
      index = target.index;
      const map = this.scaleMap();
      this.grabOffset = map.toPosition(value) - map.toPosition(this.handles()[index]);
    } else if (this.canAdd()) {
      // Editable: a click on the track adds a handle there, a drag does nothing.
      this.pendingAdd = value;
      return;
    } else {
      // M3 "select jump": the nearest handle comes to the press.
      index = nearestHandle(this.handles(), value);
      this.move(index, value);
    }
    this.dragStart = this.handles();
    this.dragging.set(index);
    this.core().focusHandle(index);
  }

  protected onDrag({ value, away }: CoreDrag): void {
    const index = this.dragging();
    if (index === null) {
      return;
    }
    this.removing.set(away && this.canRemove());
    if (!this.removing()) {
      const map = this.scaleMap();
      this.move(index, map.toValue(map.toPosition(value) - this.grabOffset), this.dragStart);
    }
  }

  protected onRelease({ moved }: CoreRelease): void {
    if (this.pendingAdd !== null) {
      const value = this.pendingAdd;
      this.pendingAdd = null;
      if (!moved) {
        const added = this.addHandle(value);
        this.changeEnd.emit(this.value());
        this.core().focusHandle(added);
      }
      return;
    }
    const index = this.dragging();
    this.dragging.set(null);
    if (index !== null && this.removing()) {
      this.removing.set(false);
      this.removeHandle(index);
      this.changeEnd.emit(this.value());
    } else if (moved) {
      this.changeEnd.emit(this.value());
    }
  }

  protected onKey({ index, event }: CoreKey): void {
    if (this.isDisabled()) {
      return;
    }
    const handles = this.handles();
    const current = handles[index];
    if ((event.key === 'Delete' || event.key === 'Backspace') && this.canRemove()) {
      event.preventDefault();
      this.removeHandle(index);
      this.changeEnd.emit(this.value());
      this.core().focusHandle(Math.min(index, this.handles().length - 1));
      return;
    }
    if ((event.key === 'Insert' || event.key === '+') && this.canAdd()) {
      event.preventDefault();
      const above = handles.filter(v => v > current);
      const next = this.free() ? (above.length ? Math.min(...above) : this.hi()) : index < handles.length - 1 ? handles[index + 1] : this.hi();
      const map = this.scaleMap();
      const added = this.addHandle(map.toValue((map.toPosition(current) + map.toPosition(next)) / 2));
      this.changeEnd.emit(this.value());
      this.core().focusHandle(added);
      return;
    }
    const target = this.keyTarget(event, current);
    if (target === null) {
      return;
    }
    event.preventDefault();
    this.move(index, target);
    this.changeEnd.emit(this.value());
  }
}
