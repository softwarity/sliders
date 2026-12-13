/** A procedural relief (fractal value noise) and its hill shading, to show a palette as a map. */
export interface Relief {
  width: number;
  height: number;
  /** Elevation of each pixel, 0 to 1. */
  elevation: Float32Array;
  /** Light of each pixel from the north-west, around 1. */
  shade: Float32Array;
}

function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRelief(width: number, height: number, seed = 7): Relief {
  const random = mulberry32(seed);
  const octaves = 5;
  const grids = Array.from({ length: octaves }, (_, o) => {
    const size = 3 * 2 ** o + 1;
    return { size, values: Float32Array.from({ length: size * size }, () => random()) };
  });
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const elevation = new Float32Array(width * height);
  let min = Infinity;
  let max = -Infinity;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let value = 0;
      let amplitude = 1;
      let total = 0;
      for (const { size, values } of grids) {
        const gx = (x / width) * (size - 1);
        const gy = (y / height) * (size - 1);
        const x0 = Math.floor(gx);
        const y0 = Math.floor(gy);
        const x1 = Math.min(size - 1, x0 + 1);
        const y1 = Math.min(size - 1, y0 + 1);
        const tx = smooth(gx - x0);
        const ty = smooth(gy - y0);
        const top = values[y0 * size + x0] * (1 - tx) + values[y0 * size + x1] * tx;
        const bottom = values[y1 * size + x0] * (1 - tx) + values[y1 * size + x1] * tx;
        value += (top * (1 - ty) + bottom * ty) * amplitude;
        total += amplitude;
        amplitude *= 0.5;
      }
      const v = value / total;
      elevation[y * width + x] = v;
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
  }
  for (let i = 0; i < elevation.length; i++) {
    elevation[i] = (elevation[i] - min) / (max - min);
  }
  const shade = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (xx: number, yy: number) => elevation[Math.min(height - 1, Math.max(0, yy)) * width + Math.min(width - 1, Math.max(0, xx))];
      const dx = at(x + 1, y) - at(x - 1, y);
      const dy = at(x, y + 1) - at(x, y - 1);
      shade[y * width + x] = Math.min(1.35, Math.max(0.55, 1 - (dx + dy) * 6));
    }
  }
  return { width, height, elevation, shade };
}

/** Paints the relief with `lut` (256 `#rrggbb` colors, low to high). */
export function paintRelief(canvas: HTMLCanvasElement, relief: Relief, lut: string[]): void {
  const context = canvas.getContext('2d');
  if (!context || lut.length < 2) {
    return;
  }
  const rgb = lut.map(hex => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]);
  const image = context.createImageData(relief.width, relief.height);
  const data = image.data;
  for (let i = 0; i < relief.elevation.length; i++) {
    const [r, g, b] = rgb[Math.min(rgb.length - 1, Math.round(relief.elevation[i] * (rgb.length - 1)))];
    const s = relief.shade[i];
    data[i * 4] = Math.min(255, r * s);
    data[i * 4 + 1] = Math.min(255, g * s);
    data[i * 4 + 2] = Math.min(255, b * s);
    data[i * 4 + 3] = 255;
  }
  context.putImageData(image, 0, 0);
}
