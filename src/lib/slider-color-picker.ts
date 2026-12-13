import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ViewEncapsulation,
  afterNextRender,
  booleanAttribute,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map, startWith } from 'rxjs';
import { parseColor, toHex } from './color';
import type { Oklch } from './color';
import { Slider } from './slider';
import { SlidersIntl } from './sliders-intl';

/** Highest chroma offered: about the most saturated colors a P3 screen shows. */
const MAX_CHROMA = 0.37;

/**
 * Color picker in OKLCH: lightness, chroma and hue, each a slider whose track shows the colors it
 * reaches, plus the hex value and, where the browser has one, the eyedropper. Used by palette
 * sliders, and usable on its own: `<slider-color-picker [(color)]="color" />`.
 */
@Component({
  selector: 'slider-color-picker',
  exportAs: 'sliderColorPicker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [forwardRef(() => Slider)],
  host: {
    'class': 'slider-color-picker',
    'role': 'group',
    '[attr.aria-label]': 'texts().colorPicker',
  },
  template: `
    <div class="slider-color-picker-header">
      <span class="slider-color-picker-preview" [style.background]="hex()"></span>
      <label class="slider-color-picker-hex">
        <span>{{ texts().hex }}</span>
        <input type="text" spellcheck="false" autocomplete="off" maxlength="9" [value]="hex()" (change)="onHex($event)" (keydown.enter)="onHex($event)">
      </label>
      @if (eyedropper) {
        <button type="button" class="slider-color-picker-icon" [attr.aria-label]="texts().eyedropper" [attr.title]="texts().eyedropper" (click)="pick()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.71 5.63l-2.34-2.34a.996.996 0 0 0-1.41 0l-3.12 3.12-1.93-1.91-1.41 1.41 1.42 1.42L3 16.25V21h4.75l8.92-8.92 1.42 1.42 1.41-1.41-1.92-1.92 3.12-3.12c.4-.4.4-1.03.01-1.42zM6.92 19L5 17.08l8.06-8.06 1.92 1.92L6.92 19z" /></svg>
        </button>
      }
    </div>
    <div class="slider-color-picker-row">
      <span class="slider-color-picker-name">L</span>
      <slider size="s" [min]="0" [max]="100" [step]="0.1" valueIndicator="never" [handleLabels]="[texts().lightness]"
        [trackBackground]="tracks().l" [value]="oklch().l * 100" (valueChange)="set({ l: $any($event) / 100 })" />
      <span class="slider-color-picker-number">{{ (oklch().l * 100).toFixed(0) }}</span>
    </div>
    <div class="slider-color-picker-row">
      <span class="slider-color-picker-name">C</span>
      <slider size="s" [min]="0" [max]="maxChroma" [step]="0.001" valueIndicator="never" [handleLabels]="[texts().chroma]"
        [trackBackground]="tracks().c" [value]="oklch().c" (valueChange)="set({ c: $any($event) })" />
      <span class="slider-color-picker-number">{{ oklch().c.toFixed(2) }}</span>
    </div>
    <div class="slider-color-picker-row">
      <span class="slider-color-picker-name">H</span>
      <slider size="s" [min]="0" [max]="360" [step]="1" valueIndicator="never" [handleLabels]="[texts().hue]"
        [trackBackground]="tracks().h" [value]="oklch().h" (valueChange)="set({ h: $any($event) })" />
      <span class="slider-color-picker-number">{{ oklch().h.toFixed(0) }}°</span>
    </div>
    @if (removable()) {
      <button type="button" class="slider-color-picker-remove" (click)="remove.emit()">{{ texts().removeStop }}</button>
    }
  `,
  styleUrl: './slider-color-picker.scss',
})
export class SliderColorPicker {
  private readonly intl = inject(SlidersIntl);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** The color, any CSS color in, `#rrggbb` out. Model: `[(color)]`. */
  readonly color = model('#6750a4');
  /** Shows a button to remove the stop. */
  readonly removable = input(false, { transform: booleanAttribute });
  /** Focuses the first slider when shown (the palette's popup does). */
  readonly autofocus = input(false, { transform: booleanAttribute });
  /** The remove button was pressed. */
  readonly remove = output<void>();

  protected readonly texts = toSignal(this.intl.changes.pipe(startWith(null), map(() => ({ ...this.intl }))), { requireSync: true });
  protected readonly maxChroma = MAX_CHROMA;
  protected readonly eyedropper = typeof window !== 'undefined' && 'EyeDropper' in window;

  /** The color being edited: kept in OKLCH, so a gray keeps its hue while the chroma is 0. */
  protected readonly oklch = signal<Oklch>({ l: 0.5, c: 0.1, h: 300, alpha: 1 });
  protected readonly hex = computed(() => toHex(this.oklch()));

  /** Each slider's track: the colors its handle reaches, the other two values kept. */
  protected readonly tracks = computed(() => {
    const { l, c, h } = this.oklch();
    const at = (L: number, C: number, H: number) => `oklch(${(L * 100).toFixed(1)}% ${C.toFixed(3)} ${H.toFixed(1)})`;
    const steps = (n: number, f: (t: number) => string) => Array.from({ length: n + 1 }, (_, i) => f(i / n)).join(', ');
    return {
      l: `linear-gradient(in oklch to right, ${steps(6, t => at(t, c, h))})`,
      c: `linear-gradient(in oklch to right, ${steps(6, t => at(l, t * MAX_CHROMA, h))})`,
      h: `linear-gradient(to right, ${steps(12, t => at(l, c, t * 360))})`,
    };
  });

  constructor() {
    // A color set from outside: read it, unless it is the one being edited.
    effect(() => {
      const color = this.color();
      untracked(() => {
        if (color.toLowerCase() !== this.hex().toLowerCase()) {
          const parsed = parseColor(color);
          if (parsed) {
            this.oklch.set(parsed.c < 0.0001 ? { ...parsed, h: this.oklch().h } : parsed);
          }
        }
      });
    });
    afterNextRender(() => {
      if (this.autofocus()) {
        this.host.nativeElement.querySelector<HTMLElement>('.slider-handle')?.focus();
      }
    });
  }

  protected set(change: Partial<Oklch>): void {
    this.oklch.update(color => ({ ...color, ...change }));
    this.color.set(this.hex());
  }

  protected onHex(event: Event): void {
    const input = event.target as HTMLInputElement;
    const parsed = parseColor(input.value);
    if (parsed) {
      this.oklch.set(parsed.c < 0.0001 ? { ...parsed, h: this.oklch().h } : parsed);
      this.color.set(this.hex());
    }
    input.value = this.hex();
  }

  protected async pick(): Promise<void> {
    try {
      const dropper = new (window as unknown as { EyeDropper: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper();
      const { sRGBHex } = await dropper.open();
      const parsed = parseColor(sRGBHex);
      if (parsed) {
        this.oklch.set(parsed);
        this.color.set(this.hex());
      }
    } catch {
      // Cancelled with Escape.
    }
  }
}
