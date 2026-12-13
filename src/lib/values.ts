/**
 * Pure helpers for the values of a slider: snapping to the step, moving one handle among others,
 * and moving a whole range.
 */

/**
 * How a dragged handle treats the others:
 * - `block`: it stops against its neighbors;
 * - `push`: it pushes the neighbors it meets;
 * - `move`: every handle moves with it, gaps kept (a range set, then moved as a whole);
 * - `flex`: the others stretch on one side and squeeze on the other, keeping their proportions,
 *   like an elastic held at both ends (and at each anchor).
 */
export type SliderCollision = 'block' | 'push' | 'move' | 'flex';

export interface MoveOptions {
  min: number;
  max: number;
  collision: SliderCollision;
  /** Smallest distance kept between two handles. */
  gap?: number;
  /** Positions when the drag started: pushed handles go back as the drag returns. */
  start?: readonly number[];
  /** Fixed points that hold the elastic, in `flex` mode (the anchors). */
  pins?: readonly number[];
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

/** Moves handle `index` of the sorted `values` toward `target`, as `collision` says. */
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

  if (collision === 'move') {
    const delta = clamp(target, low(index), high(index)) - start[index];
    return start.map((v, j) => clamp(v + delta, low(j), high(j)));
  }

  if (collision === 'flex') {
    return flex(start, index, target, min, max, gap, options.pins ?? []);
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

/**
 * The elastic: between the pins around the dragged handle (the ends, or anchors), the handles
 * before it keep their share of the space before it, those after it their share of the space after.
 */
function flex(start: readonly number[], index: number, target: number, min: number, max: number, gap: number, pins: readonly number[]): number[] {
  const origin = start[index];
  const left = Math.max(min, ...pins.filter(p => p < origin));
  const right = Math.min(max, ...pins.filter(p => p > origin));
  // Handles held by the same pins as the dragged one.
  const inZone = (j: number) => start[j] >= left && start[j] <= right;
  let before = 0;
  let after = 0;
  start.forEach((_, j) => {
    if (inZone(j) && j < index) before++;
    if (inZone(j) && j > index) after++;
  });
  const t = clamp(target, left + before * gap, right - after * gap);
  const scaled = start.map((v, j) => {
    if (!inZone(j)) {
      return v;
    }
    if (j === index) {
      return t;
    }
    if (j < index) {
      const span = origin - left;
      return span > 0 ? left + ((v - left) * (t - left)) / span : left;
    }
    const span = right - origin;
    return span > 0 ? right - ((right - v) * (right - t)) / span : right;
  });
  // Squeezed below the gap: spread from the dragged handle, which leaves room for it.
  for (let j = index + 1; j < scaled.length && inZone(j); j++) {
    scaled[j] = Math.max(scaled[j], scaled[j - 1] + gap);
  }
  for (let j = index - 1; j >= 0 && inZone(j); j--) {
    scaled[j] = Math.min(scaled[j], scaled[j + 1] - gap);
  }
  return scaled;
}

/**
 * Moves range `index` of sorted, non-overlapping `ranges` by `delta`: against its neighbors it
 * stops (`block`), pushes them (`push`), or all ranges move (`move`).
 */
export function moveRange(
  ranges: readonly (readonly [number, number])[],
  index: number,
  delta: number,
  options: { min: number; max: number; collision: 'block' | 'push' | 'move'; gap?: number },
): [number, number][] {
  const { min, max, collision } = options;
  const gap = Math.max(0, options.gap ?? 0);
  const copy = ranges.map(r => [r[0], r[1]] as [number, number]);
  const [a, b] = copy[index];
  if (collision === 'move') {
    // Every range moves, the whole set kept within the track.
    const d = clamp(delta, min - copy[0][0], max - copy[copy.length - 1][1]);
    return copy.map(([x, y]) => [x + d, y + d]);
  }
  if (collision === 'block') {
    const lo = index > 0 ? copy[index - 1][1] + gap : min;
    const hi = index < copy.length - 1 ? copy[index + 1][0] - gap : max;
    const d = clamp(delta, lo - a, hi - b);
    copy[index] = [a + d, b + d];
    return copy;
  }
  // push: the ranges met are pushed, as far as the ends allow.
  const widthsAfter = copy.slice(index + 1).reduce((sum, [x, y]) => sum + (y - x) + gap, 0);
  const widthsBefore = copy.slice(0, index).reduce((sum, [x, y]) => sum + (y - x) + gap, 0);
  const d = clamp(delta, min + widthsBefore - a, max - widthsAfter - b);
  copy[index] = [a + d, b + d];
  for (let j = index + 1; j < copy.length; j++) {
    const shift = Math.max(0, copy[j - 1][1] + gap - copy[j][0]);
    copy[j] = [copy[j][0] + shift, copy[j][1] + shift];
  }
  for (let j = index - 1; j >= 0; j--) {
    const shift = Math.max(0, copy[j][1] - (copy[j + 1][0] - gap));
    copy[j] = [copy[j][0] - shift, copy[j][1] - shift];
  }
  return copy;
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
