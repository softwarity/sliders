import { Directionality } from '@angular/cdk/bidi';
import { Directive, booleanAttribute, computed, inject, input, numberAttribute, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map, startWith } from 'rxjs';
import { SliderCore } from './slider-core';
import { SlidersIntl } from './sliders-intl';
import { SLIDERS_DEFAULT_OPTIONS } from './sliders-options';
import type { SliderOrientation, SliderSize, SliderValueIndicator } from './sliders-options';
import { snap } from './values';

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
  /** Shows a stop indicator at each step. */
  readonly ticks = input(false, { transform: booleanAttribute });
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
