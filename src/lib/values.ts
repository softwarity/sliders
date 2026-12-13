/**
 * Pure helpers for the values of a slider: snapping to the step and moving one handle among others.
 */

/** How a dragged handle treats its neighbors. */
export type SliderCollision = 'block' | 'push' | 'push-pull';

export interface MoveOptions {
  min: number;
  max: number;
  collision: SliderCollision;
  /** Smallest distance kept between two handles. */
  gap?: number;
  /** Positions when the drag started: pushed handles go back as the drag returns. */
  start?: readonly number[];
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Rounds `value` to the closest step from `min`; a step of 0 leaves it continuous. */
export function snap(value: number, min: number, max: number, step: number): number {
  if (!(step > 0)) {
    return clamp(value, min, max);
  }
  const decimals = decimalsOf(step) + decimalsOf(min);
  // The epsilon keeps a value at half a step (0.15 for 0.1) from rounding down by float error.
  const snapped = min + Math.round((value - min) / step + 1e-9) * step;
  // The last step may not land on max: max stays reachable, when it is the closest.
  const onGrid = snapped > max ? snapped - step : snapped;
  const result = Math.abs(max - value) < Math.abs(onGrid - value) ? max : onGrid;
  return +clamp(result, min, max).toFixed(Math.min(10, decimals));
}

function decimalsOf(n: number): number {
  const text = String(n);
  if (text.includes('e-')) {
    return Number(text.split('e-')[1]);
  }
  return (text.split('.')[1] ?? '').length;
}

/**
 * Moves handle `index` of the sorted `values` toward `target`:
 * - `block`: it stops against its neighbors;
 * - `push`: it pushes the neighbors it meets, which come back as it returns;
 * - `push-pull`: every handle moves with it, gaps kept, piling up at both ends.
 */
export function moveHandle(values: readonly number[], index: number, target: number, options: MoveOptions): number[] {
  const { min, max, collision } = options;
  const gap = Math.max(0, options.gap ?? 0);
  const start = options.start ?? values;
  const n = values.length;
  const result = [...values];
  // The span each handle may use, so that all keep their order and their gap.
  const low = (j: number) => min + j * gap;
  const high = (j: number) => max - (n - 1 - j) * gap;

  if (collision === 'block') {
    const lo = index > 0 ? values[index - 1] + gap : min;
    const hi = index < n - 1 ? values[index + 1] - gap : max;
    result[index] = clamp(target, Math.min(lo, hi), Math.max(lo, hi));
    return result;
  }

  if (collision === 'push-pull') {
    const delta = clamp(target, low(index), high(index)) - start[index];
    return start.map((v, j) => clamp(v + delta, low(j), high(j)));
  }

  // push: from the positions at the start, so that pushed handles come back.
  const moved = [...start];
  moved[index] = clamp(target, low(index), high(index));
  for (let j = index + 1; j < n; j++) {
    moved[j] = Math.max(moved[j], moved[j - 1] + gap);
  }
  for (let j = index - 1; j >= 0; j--) {
    moved[j] = Math.min(moved[j], moved[j + 1] - gap);
  }
  return moved;
}

/** Index of the handle closest to `value`; between two at the same place, the one the move leads to. */
export function nearestHandle(values: readonly number[], value: number): number {
  let best = 0;
  let bestDistance = Infinity;
  values.forEach((v, i) => {
    const distance = Math.abs(v - value);
    if (distance < bestDistance || (distance === bestDistance && value > v)) {
      best = i;
      bestDistance = distance;
    }
  });
  return best;
}
