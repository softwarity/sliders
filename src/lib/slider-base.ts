import { Directionality } from '@angular/cdk/bidi';
import { Directive, booleanAttribute, computed, inject, input, numberAttribute, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map, startWith } from 'rxjs';
import { SliderCore } from './slider-core';
import { SlidersIntl } from './sliders-intl';
import { SLIDERS_DEFAULT_OPTIONS } from './sliders-options';
import type { SliderOrientation, SliderSize, SliderTicks, SliderValueIndicator } from './sliders-options';
import { snap } from './values';

/** Beyond this many, interval stops are not drawn: they would merge into a line. */
const MAX_TICKS = 100;

function ticksAttribute(value: unknown): SliderTicks {
  if (Array.isArray(value)) {
    return value.map(Number).filter(Number.isFinite);
  }
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string') {
    const text = value.trim();
    if (text === '' || text === 'true') {
      return true;
    }
    if (text.includes(',')) {
      return text.split(',').map(Number).filter(Number.isFinite);
    }
    const every = Number(text);
    return Number.isFinite(every) ? every : false;
  }
  return value === true;
}

/** What `slider`, `range-slider` and `palette-slider` share: range, look, keys and forms. */
@Directive({
  host: {
    '[class.slider-host-vertical]': 'orientation() === "vertical"',
    '[attr.aria-disabled]': 'isDisabled() || null',
  },
})
export abstract class SliderBase<T> {
  protected readonly defaults = inject(SLIDERS_DEFAULT_OPTIONS, { optional: true }) ?? {};
  private readonly intl = inject(SlidersIntl);
  protected readonly direction = inject(Directionality);

  readonly min = input(0, { transform: numberAttribute });
  readonly max = input(100, { transform: numberAttribute });
  /** Values snap to this step; 0 for a continuous slider. */
  readonly step = input(1, { transform: numberAttribute });
  /** Track thickness: XS (16dp, the baseline slider) to XL (96dp), the M3 Expressive sizes. */
  readonly size = input<SliderSize>(this.defaults.size ?? 'xs');
  readonly orientation = input<SliderOrientation>('horizontal');
  /**
   * Stop indicators, apart from the step: at each step (`true`), every N from `min` (a number),
   * or at the given values (an array, or a comma list in an attribute).
   */
  readonly ticks = input<SliderTicks, unknown>(false, { transform: ticksAttribute });
  /** Values of the stop indicators, within min and max. */
  protected readonly tickValues = computed<readonly number[]>(() => {
    const ticks = this.ticks();
    const min = this.min();
    const max = this.max();
    if (Array.isArray(ticks)) {
      return ticks.filter(v => v >= min && v <= max);
    }
    const every = ticks === true ? this.step() : typeof ticks === 'number' ? ticks : 0;
    if (!(every > 0) || (max - min) / every > MAX_TICKS) {
      return [];
    }
    const out: number[] = [];
    for (let i = 0, v = min; v <= max + 1e-9; v = min + ++i * every) {
      out.push(Math.min(v, max));
    }
    return out;
  });
  /** Value above the handle: while it is dragged or focused, always, or never. */
  readonly valueIndicator = input<SliderValueIndicator>(this.defaults.valueIndicator ?? 'auto');
  /** Text of a value, in the value indicator and for screen readers. */
  readonly displayWith = input<((value: number) => string) | null>(null);
  /** Accessible name of each handle. */
  readonly handleLabels = input<readonly string[] | null>(null);
  readonly disabled = input(false, { transform: booleanAttribute });

  protected readonly core = viewChild.required(SliderCore);
  protected readonly texts = toSignal(this.intl.changes.pipe(startWith(null), map(() => ({ ...this.intl }))), { requireSync: true });
  private readonly formDisabled = signal(false);
  readonly isDisabled = computed(() => this.disabled() || this.formDisabled());

  protected onChange: (value: T) => void = () => {};
  protected onTouched: () => void = () => {};

  abstract writeValue(value: T): void;

  registerOnChange(fn: (value: T) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.formDisabled.set(disabled);
  }

  protected format(value: number): string {
    const display = this.displayWith();
    if (display) {
      return display(value);
    }
    const step = this.step();
    const decimals = step > 0 ? (String(step).split('.')[1] ?? '').length : 2;
    return String(+value.toFixed(decimals));
  }

  protected snapValue(value: number): number {
    return snap(value, this.min(), this.max(), this.step());
  }

  /** The value a key moves `current` to, or null when the key is not a moving key. */
  protected keyTarget(event: KeyboardEvent, current: number): number | null {
    const range = this.max() - this.min();
    const step = this.step() > 0 ? this.step() : range / 100;
    const big = Math.max(step, Math.round(range / 10 / step) * step);
    const rtl = this.direction.value === 'rtl';
    const vertical = this.orientation() === 'vertical';
    const increase = vertical || !rtl ? 'ArrowRight' : 'ArrowLeft';
    const decrease = vertical || !rtl ? 'ArrowLeft' : 'ArrowRight';
    const amount = event.shiftKey ? big : step;
    switch (event.key) {
      case increase:
      case 'ArrowUp': return current + amount;
      case decrease:
      case 'ArrowDown': return current - amount;
      case 'PageUp': return current + big;
      case 'PageDown': return current - big;
      case 'Home': return this.min();
      case 'End': return this.max();
      default: return null;
    }
  }
}
