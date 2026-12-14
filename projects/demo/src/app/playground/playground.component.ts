import { AfterViewInit, Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, OnDestroy, computed, effect, signal, viewChild } from '@angular/core';
import { JsonPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { PaletteSlider, PaletteStop, RangeSlider, Slider, SliderCollision, SliderColorPicker, SliderRange, SliderSize, paletteColors, paletteGradient } from '@softwarity/sliders';
import { Relief, createRelief, paintRelief } from './relief';
import '@softwarity/interactive-code';

const PALETTES = [
  'red', 'green', 'blue', 'yellow', 'cyan', 'magenta',
  'orange', 'chartreuse', 'spring-green', 'azure', 'violet', 'rose'
] as const;

interface TokenOverride {
  key: string;
  token: string;
  enabled: ReturnType<typeof signal<boolean>>;
  light: ReturnType<typeof signal<string>>;
  dark: ReturnType<typeof signal<string>>;
}

function token(key: string, light: string, dark: string): TokenOverride {
  return { key, token: `--slider-${key}`, enabled: signal(false), light: signal(light), dark: signal(dark) };
}

/** Start and end are fixed stops; the others are handles. */
const stops = (...list: [number, string, boolean?][]): PaletteStop[] =>
  list.map(([position, color, fixed]) => ({ position, color, fixed: fixed ?? (position === 0 || position === 100) }));

const PRESETS: Record<string, PaletteStop[]> = {
  terrain: stops([0, '#0b2a5b'], [30, '#2f7fc1'], [35, '#e8d9a8'], [42, '#5b9e45'], [62, '#2e6531'], [80, '#8b7556'], [92, '#d9d4cc'], [100, '#ffffff']),
  viridis: stops([0, '#440154'], [25, '#3b528b'], [50, '#21918c'], [75, '#5ec962'], [100, '#fde725']),
  magma: stops([0, '#000004'], [25, '#51127c'], [50, '#b73779'], [75, '#fc8961'], [100, '#fcfdbf']),
  sunset: stops([0, '#0b1d51'], [35, '#7b2cbf'], [60, '#f72585'], [85, '#ff9e00'], [100, '#ffd60a']),
  diverging: stops([0, '#2166ac'], [25, '#67a9cf'], [50, '#f7f7f7', true], [75, '#ef8a62'], [100, '#b2182b']),
};

@Component({
  imports: [JsonPipe, FormsModule, MatButtonModule, MatIconModule, Slider, RangeSlider, PaletteSlider, SliderColorPicker],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './playground.component.html',
  styleUrl: './playground.component.scss'
})
export class PlaygroundComponent implements AfterViewInit, OnDestroy {
  protected readonly palettes = PALETTES;
  protected readonly isDarkMode = signal(document.body.classList.contains('dark-mode'));
  protected readonly darkModeClass = computed(() => (this.isDarkMode() ? 'dark-mode' : ''));
  protected readonly selectedPalette = signal('violet');

  // Playground
  protected readonly step = signal(1);
  protected readonly anchor = signal<'none' | 'center'>('none');
  protected readonly collision = signal<SliderCollision>('push');
  protected readonly size = signal<SliderSize>('m');
  protected readonly orientation = signal<'horizontal' | 'vertical'>('horizontal');
  protected readonly valueIndicator = signal<'auto' | 'always' | 'never'>('auto');
  protected readonly ticks = signal(false);
  protected readonly editable = signal(true);
  protected readonly disabled = signal(false);
  protected readonly values = signal<number[]>([20, 45, 70]);
  protected readonly anchors = computed(() => (this.anchor() === 'center' ? [50] : []));
  protected readonly anchorsCode = computed(() => (this.anchor() === 'center' ? '[50]' : '[]'));
  protected readonly lastEnd = signal('—');

  // Variants
  protected readonly volume = signal(40);
  protected readonly range = signal([25, 75]);
  /** value[0]: the maximum age, value[1]: the look-back (collision="none": they may cross). */
  protected readonly ages = signal([70, 30]);
  protected readonly days = (v: number) => `${v} d`;
  protected readonly balance = signal(-15);
  protected readonly stepped = signal(60);
  protected readonly quarter = signal(35);
  protected readonly marked = signal(65);
  protected readonly frequency = signal(440);
  protected readonly hz = (v: number) => (v >= 1000 ? v / 1000 + ' kHz' : v + ' Hz');
  protected readonly retention = signal(30);
  protected readonly kept = signal(240);
  protected readonly retentions = [
    ...Array.from({ length: 30 }, (_, i) => i + 1),
    ...Array.from({ length: 10 }, (_, i) => (i + 2) * 30),
    365,
    ...Array.from({ length: 9 }, (_, i) => (i + 2) * 365),
  ];
  protected readonly duration = (days: number) =>
    days < 30 ? days + ' d' : days < 365 ? Math.round(days / 30.4) + ' mo' : +(days / 365).toFixed(1) + ' y';
  protected readonly fine = (v: number) => (v <= 100 ? v : 100 + (v - 100) / 9);
  protected readonly distance = signal(60);
  protected readonly euros = (v: number) => v + ' €';
  protected readonly prices = signal<SliderRange[]>([[20, 50], [500, 2000]]);
  protected readonly bands = signal([60, 45, 30, 50, 70]);
  protected readonly bandNames = ['60 Hz', '230 Hz', '910 Hz', '3.6 kHz', '14 kHz'];
  protected readonly sizes: SliderSize[] = ['xs', 's', 'm', 'l', 'xl'];
  protected readonly sized = signal(55);
  protected readonly pushModes: SliderCollision[] = ['block', 'push', 'flex'];
  protected readonly timeWindow = signal<SliderRange[]>([[30, 55]]);
  protected readonly schedule = signal<SliderRange[]>([[8, 12], [13.5, 18], [20, 22]]);
  protected readonly hour = (v: number) => `${Math.floor(v)}:${v % 1 ? '30' : '00'}`;
  protected readonly scheduleText = computed(() => this.schedule().map(([a, b]) => `${this.hour(a)}–${this.hour(b)}`).join(', '));
  protected readonly collided = signal([30, 50, 70]);
  protected readonly decibels = (v: number) => `${v > 50 ? '+' : ''}${Math.round((v - 50) / 4)} dB`;
  protected readonly percent = (v: number) => `${v}%`;

  // Palette
  protected readonly presetNames = Object.keys(PRESETS);
  protected readonly preset = signal('terrain');
  protected readonly palette = signal<PaletteStop[]>(PRESETS['terrain']);
  protected readonly gradientCss = computed(() => paletteGradient(this.palette()));
  protected readonly stopsCode = computed(() =>
    '[\n' + this.palette().map(s => `  { position: ${+s.position.toFixed(1)}, color: '${s.color}'${s.fixed ? ', fixed: true' : ''} },`).join('\n') + '\n]');
  protected readonly legend = computed(() => paletteColors(this.palette(), 9));
  protected readonly pickerColor = signal('#e53935');

  // Theme tokens
  protected readonly tokens = {
    active: token('active-track-color', '#d84315', '#ffab40'),
    inactive: token('inactive-track-color', '#ffccbc', '#5d4037'),
    handle: token('handle-color', '#bf360c', '#ffccbc'),
  };

  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('relief');
  private relief: Relief | null = null;
  private frame = 0;

  constructor() {
    effect(() => {
      const palette = this.selectedPalette();
      const html = document.documentElement;
      PALETTES.forEach(p => html.classList.remove(p));
      html.classList.add(palette);
    });
    effect(() => {
      const style = document.documentElement.style;
      for (const t of Object.values(this.tokens)) {
        if (t.enabled()) {
          style.setProperty(t.token, `light-dark(${t.light()}, ${t.dark()})`);
        } else {
          style.removeProperty(t.token);
        }
      }
    });
    // The map follows the palette, once per frame.
    effect(() => {
      const lut = paletteColors(this.palette(), 256);
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(() => {
        const canvas = this.canvas()?.nativeElement;
        if (canvas && this.relief) {
          paintRelief(canvas, this.relief, lut);
        }
      });
    });
  }

  ngAfterViewInit(): void {
    const canvas = this.canvas()?.nativeElement;
    if (canvas) {
      this.relief = createRelief(canvas.width, canvas.height);
      paintRelief(canvas, this.relief, paletteColors(this.palette(), 256));
    }
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.frame);
    const style = document.documentElement.style;
    for (const t of Object.values(this.tokens)) {
      style.removeProperty(t.token);
    }
  }

  protected usePreset(name: string): void {
    this.preset.set(name);
    this.palette.set(PRESETS[name].map(s => ({ ...s })));
  }

  protected toggleColorScheme(): void {
    this.isDarkMode.update(dark => !dark);
    document.body.classList.toggle('dark-mode', this.isDarkMode());
  }

  protected onEnd(value: unknown): void {
    this.lastEnd.set(JSON.stringify(value));
  }
}
