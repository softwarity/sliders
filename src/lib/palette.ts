import { mixOklch, parseColor, toHex } from './color';
import type { Oklch } from './color';

/** A color of a palette, at a position of the slider's range. */
export interface PaletteStop {
  position: number;
  /** Any CSS color. */
  color: string;
  /** A fixed stop: an anchor, which cannot be dragged nor removed. */
  fixed?: boolean;
}

export interface PaletteRange {
  /** Value of the start of the palette; 0 by default. */
  min?: number;
  /** Value of the end of the palette; 100 by default. */
  max?: number;
}

export interface PaletteGradientOptions extends PaletteRange {
  /** Direction of the gradient, as in `linear-gradient()`: `to right` by default. */
  direction?: string;
  /**
   * `oklch` writes `linear-gradient(in oklch …)` (current browsers); `srgb` writes sampled sRGB
   * stops that look the same, for older browsers or tools that only know sRGB.
   */
  space?: 'oklch' | 'srgb';
  /** Stops per segment when `space` is `srgb`. */
  samples?: number;
}

interface ParsedStop {
  position: number;
  color: Oklch;
}

function parsed(stops: readonly PaletteStop[]): ParsedStop[] {
  return stops
    .map(s => ({ position: s.position, color: parseColor(s.color) }))
    .filter((s): s is ParsedStop => s.color !== null && Number.isFinite(s.position))
    .sort((a, b) => a.position - b.position);
}

function colorAt(list: ParsedStop[], position: number): Oklch | null {
  if (!list.length) {
    return null;
  }
  if (position <= list[0].position) {
    return list[0].color;
  }
  const last = list[list.length - 1];
  if (position >= last.position) {
    return last.color;
  }
  const i = list.findIndex(s => s.position > position);
  const from = list[i - 1];
  const to = list[i];
  const span = to.position - from.position;
  return span > 0 ? mixOklch(from.color, to.color, (position - from.position) / span) : to.color;
}

/** Color of the palette at `position`, mixed in OKLCH, as `#rrggbb`. Null for an empty palette. */
export function paletteColorAt(stops: readonly PaletteStop[], position: number): string | null {
  const color = colorAt(parsed(stops), position);
  return color ? toHex(color) : null;
}

/** `count` colors evenly spread over the palette, for a chart or a legend. */
export function paletteColors(stops: readonly PaletteStop[], count: number, range: PaletteRange = {}): string[] {
  const list = parsed(stops);
  const min = range.min ?? 0;
  const max = range.max ?? 100;
  return Array.from({ length: Math.max(0, count) }, (_, i) => {
    const color = colorAt(list, count === 1 ? (min + max) / 2 : min + ((max - min) * i) / (count - 1));
    return color ? toHex(color) : '';
  });
}

/** The palette as a CSS `linear-gradient()`, ready for a `background`. */
export function paletteGradient(stops: readonly PaletteStop[], options: PaletteGradientOptions = {}): string {
  const min = options.min ?? 0;
  const max = options.max ?? 100;
  const direction = options.direction ?? 'to right';
  const list = parsed(stops);
  const pct = (position: number) => `${+(((position - min) / (max - min || 1)) * 100).toFixed(3)}%`;
  if (!list.length) {
    return 'none';
  }
  if (list.length === 1) {
    return `linear-gradient(${direction}, ${toHex(list[0].color)}, ${toHex(list[0].color)})`;
  }
  if ((options.space ?? 'oklch') === 'oklch') {
    return `linear-gradient(in oklch ${direction}, ${list.map(s => `${toHex(s.color)} ${pct(s.position)}`).join(', ')})`;
  }
  const samples = Math.max(2, options.samples ?? 8);
  const out: string[] = [];
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i];
    const b = list[i + 1];
    for (let k = i === 0 ? 0 : 1; k <= samples; k++) {
      const position = a.position + ((b.position - a.position) * k) / samples;
      out.push(`${toHex(mixOklch(a.color, b.color, k / samples))} ${pct(position)}`);
    }
  }
  return `linear-gradient(${direction}, ${out.join(', ')})`;
}
