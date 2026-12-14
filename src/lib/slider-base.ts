import { Directionality } from '@angular/cdk/bidi';
import { Directive, booleanAttribute, computed, inject, input, numberAttribute, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map, startWith } from 'rxjs';
import { SliderCore } from './slider-core';
import { SlidersIntl } from './sliders-intl';
import { SLIDERS_DEFAULT_OPTIONS } from './sliders-options';
import type { SliderOrientation, SliderSize, SliderTicks, SliderValueIndicator } from './sliders-options';
import { scaleMap } from './scale';
import type { SliderScale } from './scale';
import { snap } from './values';

/** Most intervals between stops; past it, the stops would merge into a line. */
const MAX_TICK_INTERVALS = 100;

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
  /** How values spread along the track; `slider` and `range-slider` take it as an input. */
  protected scaleSetting(): SliderScale {
    return 'linear';
  }
  /** Value <-> position on the track. */
  protected readonly scaleMap = computed(() => scaleMap(this.scaleSetting(), this.min(), this.max()));
  /** Values of the stop indicators, within min and max. */
  protected readonly tickValues = computed<readonly number[]>(() => {
    const ticks = this.ticks();
    const min = this.min();
    const max = this.max();
    if (Array.isArray(ticks)) {
      return ticks.filter(v => v >= min && v <= max);
    }
    const asked = ticks === true ? this.step() : typeof ticks === 'number' ? ticks : 0;
    if (!(asked > 0) || !(max > min)) {
      return [];
    }
    // Too dense: a multiple of the interval that fits.
    const every = asked * Math.max(1, Math.ceil((max - min) / asked / MAX_TICK_INTERVALS - 1e-9));
    if (every !== asked && (typeof ngDevMode === 'undefined' || ngDevMode)) {
      console.warn(`sliders: stops every ${asked} from ${min} to ${max} would merge into a line; drawn every ${every} instead.`
        + ' Give `ticks` an interval to choose it.');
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
    const map = this.scaleMap();
    const step = this.step() > 0 ? this.step() : range / 100;
    const big = Math.max(step, Math.round(range / 10 / step) * step);
    // A move of `share` of the track: on a non-linear track, measured along it, at least a step.
    const along = (share: number, dir: 1 | -1) => {
      if (map.linear || (share < 0.1 && this.step() > 0)) {
        return current + dir * (share < 0.1 ? step : big);
      }
      const target = this.snapValue(map.toValue(map.toPosition(current) + dir * share));
      return dir * (target - current) > 0 ? target : current + dir * step;
    };
    const rtl = this.direction.value === 'rtl';
    const vertical = this.orientation() === 'vertical';
    const increase = vertical || !rtl ? 'ArrowRight' : 'ArrowLeft';
    const decrease = vertical || !rtl ? 'ArrowLeft' : 'ArrowRight';
    const share = event.shiftKey ? 0.1 : 0.01;
    switch (event.key) {
      case increase:
      case 'ArrowUp': return along(share, 1);
      case decrease:
      case 'ArrowDown': return along(share, -1);
      case 'PageUp': return along(0.1, 1);
      case 'PageDown': return along(0.1, -1);
      case 'Home': return this.min();
      case 'End': return this.max();
      default: return null;
    }
  }
}
