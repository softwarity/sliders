/**
 * Colors in OKLCH: parsing CSS colors, converting to and from sRGB, and mixing along the shorter
 * hue arc, as CSS `in oklch` gradients do. Conversions by Björn Ottosson (OKLab).
 */

/** A color in OKLCH: lightness 0-1, chroma 0-~0.37, hue in degrees, alpha 0-1. */
export interface Oklch {
  l: number;
  c: number;
  h: number;
  alpha: number;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
  alpha: number;
}

/** Chroma below which a color is a gray and its hue does not count. */
const ACHROMATIC = 0.0001;

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function rgbToOklch({ r, g, b, alpha }: Rgb): Oklch {
  const lr = toLinear(r);
  const lg = toLinear(g);
  const lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const c = Math.hypot(A, B);
  const h = c < ACHROMATIC ? 0 : ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
  return { l: L, c, h, alpha };
}

/** OKLCH to sRGB, channels 0-1, possibly out of gamut. */
function oklchToRgbUnclamped({ l: L, c, h, alpha }: Oklch): Rgb {
  const A = c * Math.cos((h * Math.PI) / 180);
  const B = c * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return {
    r: fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
    alpha,
  };
}

function inGamut({ r, g, b }: Rgb): boolean {
  const e = 0.0001;
  return r >= -e && r <= 1 + e && g >= -e && g <= 1 + e && b >= -e && b <= 1 + e;
}

/** OKLCH to sRGB, reducing the chroma (not the hue) of a color the screen cannot show. */
function oklchToRgb(color: Oklch): Rgb {
  let rgb = oklchToRgbUnclamped(color);
  if (!inGamut(rgb)) {
    let lo = 0;
    let hi = color.c;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklchToRgbUnclamped({ ...color, c: mid }))) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    rgb = oklchToRgbUnclamped({ ...color, c: lo });
  }
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  return { r: clamp01(rgb.r), g: clamp01(rgb.g), b: clamp01(rgb.b), alpha: rgb.alpha };
}

let context: CanvasRenderingContext2D | null | undefined;

/** Parses a CSS color: hex, rgb(), oklch(), and, in a browser, any other CSS color. Null when unknown. */
export function parseColor(value: string): Oklch | null {
  const text = value.trim().toLowerCase();
  let match = /^#([0-9a-f]{3,8})$/.exec(text);
  if (match && [3, 4, 6, 8].includes(match[1].length)) {
    let hex = match[1];
    if (hex.length <= 4) {
      hex = [...hex].map(ch => ch + ch).join('');
    }
    const n = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
    return rgbToOklch({ r: n(0), g: n(2), b: n(4), alpha: hex.length === 8 ? n(6) : 1 });
  }
  match = /^oklch\(\s*([\d.]+%?)\s+([\d.]+%?)\s+([\d.]+)(?:deg)?\s*(?:\/\s*([\d.]+%?))?\s*\)$/.exec(text);
  if (match) {
    const pct = (s: string, scale: number) => (s.endsWith('%') ? (parseFloat(s) / 100) * scale : parseFloat(s));
    return { l: pct(match[1], 1), c: pct(match[2], 0.4), h: parseFloat(match[3]) % 360, alpha: match[4] ? pct(match[4], 1) : 1 };
  }
  match = /^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)\s*(?:[,/]\s*([\d.]+%?))?\s*\)$/.exec(text);
  if (match) {
    const ch = (s: string) => (s.endsWith('%') ? parseFloat(s) / 100 : parseFloat(s) / 255);
    const a = match[4] ? (match[4].endsWith('%') ? parseFloat(match[4]) / 100 : parseFloat(match[4])) : 1;
    return rgbToOklch({ r: ch(match[1]), g: ch(match[2]), b: ch(match[3]), alpha: a });
  }
  // Named colors, hsl()…: let the browser read them.
  if (context === undefined) {
    context = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d', { willReadFrequently: true }) : null;
  }
  if (context) {
    context.fillStyle = '#000001';
    context.fillStyle = text;
    const normalized = String(context.fillStyle);
    if (normalized !== '#000001' || text === '#000001') {
      return normalized.startsWith('#') || normalized.startsWith('rgb') ? parseColor(normalized) : null;
    }
  }
  return null;
}

/** `#rrggbb`, or `#rrggbbaa` when not opaque. */
export function toHex(color: Oklch): string {
  const { r, g, b, alpha } = oklchToRgb(color);
  const hex = (v: number) => Math.round(v * 255).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}${alpha < 1 ? hex(alpha) : ''}`;
}

/** `oklch(L C H)` as CSS writes it. */
export function toOklchString(color: Oklch): string {
  const alpha = color.alpha < 1 ? ` / ${+color.alpha.toFixed(3)}` : '';
  return `oklch(${+(color.l * 100).toFixed(2)}% ${+color.c.toFixed(4)} ${+color.h.toFixed(2)}${alpha})`;
}

/** Mixes two colors in OKLCH, along the shorter hue arc; a gray takes the other color's hue. */
export function mixOklch(from: Oklch, to: Oklch, t: number): Oklch {
  let h1 = from.h;
  let h2 = to.h;
  if (from.c < ACHROMATIC) {
    h1 = h2;
  } else if (to.c < ACHROMATIC) {
    h2 = h1;
  }
  let dh = h2 - h1;
  if (dh > 180) {
    dh -= 360;
  } else if (dh < -180) {
    dh += 360;
  }
  return {
    l: from.l + (to.l - from.l) * t,
    c: from.c + (to.c - from.c) * t,
    h: (h1 + dh * t + 360) % 360,
    alpha: from.alpha + (to.alpha - from.alpha) * t,
  };
}

/** Relative luminance (WCAG) of a color, to pick a readable text color on it. */
export function luminance(color: Oklch): number {
  const { r, g, b } = oklchToRgb(color);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}
