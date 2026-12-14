import { Overlay, OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  ViewEncapsulation,
  booleanAttribute,
  computed,
  forwardRef,
  inject,
  input,
  model,
  numberAttribute,
  output,
  signal,
} from '@angular/core';
import { NG_VALUE_ACCESSOR } from '@angular/forms';
import { paletteColorAt, paletteGradient } from './palette';
import type { PaletteStop } from './palette';
import { SliderBase } from './slider-base';
import { SliderColorPicker } from './slider-color-picker';
import { SliderCore } from './slider-core';
import type { CoreDrag, CoreHandle, CoreKey, CorePress, CoreRelease } from './slider-core';
import type { SliderColorPickerMode, SliderValueIndicator } from './sliders-options';
import { moveHandle } from './values';
import type { SliderCollision } from './values';

/** A stop color asked for, when `colorPicker` is `none`. */
export interface PaletteColorRequest {
  /** Index of the handle (among the stops that are not fixed). */
  index: number;
  stop: PaletteStop;
  /** Sets the stop's color. */
  setColor(color: string): void;
}

/**
 * A palette editor: color stops on a track that shows their gradient, mixed in OKLCH. Fixed stops
 * (the start, the end, a middle white) cannot be dragged; the others are handles, which a click
 * on their swatch gives a color.
 *
 * ```html
 * <palette-slider [(value)]="stops" editable size="m" />
 * ```
 */
@Component({
  selector: 'palette-slider',
  exportAs: 'paletteSlider',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [SliderCore],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => PaletteSlider), multi: true }],
  template: `
    <slider-core
      [min]="min()" [max]="max()" [step]="step()" [size]="size()" [orientation]="orientation()"
      [ticks]="tickValues()" [valueIndicator]="valueIndicator()" [disabled]="isDisabled()"
      [handles]="coreHandles()" [gradient]="gradient()"
      [dragging]="dragging()" [removing]="removingHandles()"
      (press)="onPress($event)" (drag)="onDrag($event)" (release)="onRelease($event)"
      (key)="onKey($event)" (touched)="onTouched()" />
  `,
})
export class PaletteSlider extends SliderBase<PaletteStop[] | null> {
  private readonly overlay = inject(Overlay);
  private readonly injector = inject(Injector);

  /** A stop's position says little, its swatch says it: no value indicator unless asked. */
  protected override defaultValueIndicator(): SliderValueIndicator {
    return 'never';
  }

  /** The stops, `{ position, color, fixed? }`; colors are any CSS colors. Model: `[(value)]`; also `ngModel` and forms. */
  readonly value = model<PaletteStop[] | null>(null);
  /** A dragged stop stops at its neighbors, pushes them, or flexes them all (held by the fixed stops); `none` blocks, stops stay sorted. */
  readonly collision = input<SliderCollision>(this.defaults.collision ?? 'block');
  readonly minDistance = input(0, { transform: numberAttribute });
  /** Click the track to add a stop; drag one off the track or press Delete to remove it. */
  readonly editable = input(false, { transform: booleanAttribute });
  readonly minHandles = input(0, { transform: numberAttribute });
  readonly maxHandles = input(Infinity, { transform: numberAttribute });
  /** Who picks a stop's color: the built-in picker, or the page through `colorRequest`. */
  readonly colorPicker = input<SliderColorPickerMode>(this.defaults.colorPicker ?? 'builtin');

  /** A drag, a key or a color change ended: the value it left. */
  readonly changeEnd = output<PaletteStop[] | null>();
  /** A stop's color is asked for (`colorPicker="none"`). */
  readonly colorRequest = output<PaletteColorRequest>();

  /** The stops, sorted. */
  readonly stops = computed<PaletteStop[]>(() => [...(this.value() ?? [])].sort((a, b) => a.position - b.position));
  private readonly moving = computed(() => this.stops().filter(s => !s.fixed));
  private readonly fixed = computed(() => this.stops().filter(s => s.fixed));
  readonly handles = computed(() => this.moving().map(s => s.position));

  protected readonly dragging = signal<number | null>(null);
  protected readonly removing = signal(false);
  protected readonly removingHandles = computed(() => (this.removing() && this.dragging() !== null ? [this.dragging()!] : []));
  private dragStart: number[] = [];
  private grabOffset = 0;
  /** A press on the free track: a click (no drag) adds a stop there. */
  private pendingAdd: number | null = null;
  private pickerRef: OverlayRef | null = null;
  private pickerIndex: number | null = null;

  protected readonly gradient = computed(() => {
    const direction = this.orientation() === 'vertical' ? 'to top' : this.direction.valueSignal() === 'rtl' ? 'to left' : 'to right';
    const removed = this.removing() ? this.dragging() : null;
    const stops = removed === null ? this.stops() : [...this.fixed(), ...this.moving().filter((_, i) => i !== removed)];
    return paletteGradient(stops, { min: this.min(), max: this.max(), direction });
  });

  protected readonly coreHandles = computed<CoreHandle[]>(() => {
    const moving = this.moving();
    const labels = this.handleLabels();
    const texts = this.texts();
    return moving.map((stop, i) => {
      const text = this.format(stop.position);
      return { value: stop.position, text, valueText: `${text}, ${stop.color}`, color: stop.color, label: labels?.[i] ?? texts.stopLabel(i, moving.length) };
    });
  });

  constructor() {
    super();
    inject(DestroyRef).onDestroy(() => this.closePicker());
  }

  writeValue(value: PaletteStop[] | null): void {
    this.value.set(value);
  }

  /** Sets the handle positions (and colors), the fixed stops kept. */
  private commit(positions: number[], colors?: string[]): void {
    const moving = this.moving();
    const stops = positions.map((position, i) => ({ ...(moving[i] ?? {}), position, color: colors?.[i] ?? moving[i]?.color ?? '#808080' }));
    const next = [...this.fixed(), ...stops].sort((a, b) => a.position - b.position);
    this.value.set(next);
    this.onChange(next);
  }

  private move(index: number, target: number, start?: number[]): void {
    const handles = this.handles();
    const moved = moveHandle(handles, index, this.snapValue(target), {
      min: this.min(),
      max: this.max(),
      // The stops stay sorted: they cannot pass each other.
      collision: this.collision() === 'none' ? 'block' : this.collision(),
      gap: this.minDistance(),
      start,
      pins: this.fixed().map(s => s.position),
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

  /** Adds a stop at `position`, with the palette's color there; returns its handle index. */
  addStop(position: number): number {
    const value = this.snapValue(position);
    const handles = this.handles();
    const index = handles.filter(v => v <= value).length;
    const colors = this.moving().map(s => s.color);
    colors.splice(index, 0, paletteColorAt(this.stops(), value) ?? '#808080');
    this.commit([...handles.slice(0, index), value, ...handles.slice(index)], colors);
    return index;
  }

  /** Removes the stop of handle `index`. */
  removeStop(index: number): void {
    const handles = this.handles();
    if (index < 0 || index >= handles.length) {
      return;
    }
    const colors = this.moving().map(s => s.color);
    colors.splice(index, 1);
    this.commit(handles.filter((_, i) => i !== index), colors);
  }

  /** Sets the color of the stop of handle `index`. */
  setColor(index: number, color: string): void {
    const colors = this.moving().map(s => s.color);
    colors[index] = color;
    this.commit(this.handles(), colors);
  }

  protected onPress({ target, value }: CorePress): void {
    let index: number;
    this.grabOffset = 0;
    this.pendingAdd = null;
    if (target.kind === 'handle') {
      index = target.index;
      this.grabOffset = value - this.handles()[index];
    } else {
      // Editable: a click on the track adds a stop there, a drag does nothing.
      this.pendingAdd = this.canAdd() ? value : null;
      return;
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
      this.move(index, value - this.grabOffset, this.dragStart);
    }
  }

  protected onRelease({ target, moved }: CoreRelease): void {
    if (this.pendingAdd !== null) {
      const value = this.pendingAdd;
      this.pendingAdd = null;
      if (!moved) {
        const added = this.addStop(value);
        this.changeEnd.emit(this.value());
        this.core().focusHandle(added);
      }
      return;
    }
    const index = this.dragging();
    this.dragging.set(null);
    if (index === null) {
      return;
    }
    if (this.removing()) {
      this.removing.set(false);
      this.removeStop(index);
      this.changeEnd.emit(this.value());
    } else if (!moved && target.kind === 'handle' && target.onSwatch) {
      this.requestColor(index);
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
      this.removeStop(index);
      this.changeEnd.emit(this.value());
      if (this.handles().length) {
        this.core().focusHandle(Math.min(index, this.handles().length - 1));
      }
      return;
    }
    if ((event.key === 'Insert' || event.key === '+') && this.canAdd()) {
      event.preventDefault();
      const next = index < handles.length - 1 ? handles[index + 1] : this.max();
      const added = this.addStop((current + next) / 2);
      this.changeEnd.emit(this.value());
      this.core().focusHandle(added);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      this.requestColor(index);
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

  private requestColor(index: number): void {
    const stop = this.moving()[index];
    if (!stop) {
      return;
    }
    if (this.colorPicker() === 'none') {
      this.colorRequest.emit({ index, stop, setColor: color => this.setColor(index, color) });
      return;
    }
    this.openPicker(index);
  }

  /** Opens the color picker of the stop of handle `index`, by its swatch. */
  openPicker(index: number): void {
    this.closePicker();
    const anchor = this.core().swatchElement(index);
    const stop = this.moving()[index];
    if (!anchor || !stop) {
      return;
    }
    const positions = this.orientation() === 'vertical'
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
    picker.setInput('color', stop.color);
    picker.setInput('removable', this.canRemove());
    picker.setInput('autofocus', true);
    picker.instance.color.subscribe(color => this.setColor(index, color));
    picker.instance.remove.subscribe(() => {
      this.removeStop(index);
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
      this.core().focusHandle(index);
    }
  }
}
