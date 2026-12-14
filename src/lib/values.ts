/**
 * Pure helpers for the values of a slider: snapping to the step, moving one handle among others,
 * and moving a whole range.
 */

/**
 * How a dragged handle treats the others:
 * - `block`: it stops against its neighbors;
 * - `push`: it pushes the neighbors it meets;
 * - `flex`: the others stretch on one side and squeeze on the other, keeping their proportions,
 *   like an elastic held at both ends (and at each anchor);
 * - `none`: it ignores them and may pass them; each handle keeps its index in the value.
 */
export type SliderCollision = 'block' | 'push' | 'flex' | 'none';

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
  /** A non-linear track: the elastic keeps its proportions along the track, not in values. */
  scale?: Mapping;
}

/** Value <-> position on the track. */
export interface Mapping {
  toPosition(value: number): number;
  toValue(position: number): number;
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

/** Moves handle `index` of the sorted `values` (in any order with `none`) toward `target`, as `collision` says. */
export function moveHandle(values: readonly number[], index: number, target: number, options: MoveOptions): number[] {
  const { min, max, collision } = options;
  const gap = Math.max(0, options.gap ?? 0);
  const start = options.start ?? values;
  const n = values.length;
  const result = [...values];
  // The span each handle may use, so that all keep their order and their gap.
  const low = (j: number) => min + j * gap;
  const high = (j: number) => max - (n - 1 - j) * gap;

  if (collision === 'none') {
    result[index] = clamp(target, min, max);
    return result;
  }

  if (collision === 'block') {
    const lo = index > 0 ? values[index - 1] + gap : min;
    const hi = index < n - 1 ? values[index + 1] - gap : max;
    result[index] = clamp(target, Math.min(lo, hi), Math.max(lo, hi));
    return result;
  }

  if (collision === 'flex') {
    return flex(start, index, target, min, max, gap, options.pins ?? [], options.scale);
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
function flex(start: readonly number[], index: number, target: number, min: number, max: number, gap: number, pins: readonly number[], scale?: Mapping): number[] {
  const P = scale ? (v: number) => scale.toPosition(v) : (v: number) => v;
  const V = scale ? (p: number) => scale.toValue(p) : (p: number) => p;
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
      const span = P(origin) - P(left);
      return span > 0 ? V(P(left) + ((P(v) - P(left)) * (P(t) - P(left))) / span) : left;
    }
    const span = P(right) - P(origin);
    return span > 0 ? V(P(right) - ((P(right) - P(v)) * (P(right) - P(t))) / span) : right;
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
 * stops (`block`) or pushes them (`push`). With a `scale`, `delta` is a distance along the track
 * (0 to 1) and the ranges keep their length on it; `gap` stays in values.
 */
export function moveRange(
  ranges: readonly (readonly [number, number])[],
  index: number,
  delta: number,
  options: { min: number; max: number; collision: 'block' | 'push'; gap?: number; scale?: Mapping },
): [number, number][] {
  const { min, max, collision, scale } = options;
  const gap = Math.max(0, options.gap ?? 0);
  const P = scale ? (v: number) => scale.toPosition(v) : (v: number) => v;
  const V = scale ? (p: number) => scale.toValue(p) : (p: number) => p;
  // First place allowed after an end, last place allowed before a start.
  const after = (p: number) => P(V(p) + gap);
  const before = (p: number) => P(V(p) - gap);
  const copy = ranges.map(r => [P(r[0]), P(r[1])] as [number, number]);
  const moved = ranges.map(() => false);
  const shift = (j: number, d: number) => {
    copy[j] = [copy[j][0] + d, copy[j][1] + d];
    moved[j] = d !== 0;
  };
  const [a, b] = copy[index];
  if (collision === 'block') {
    const lo = index > 0 ? after(copy[index - 1][1]) : P(min);
    const hi = index < copy.length - 1 ? before(copy[index + 1][0]) : P(max);
    shift(index, clamp(delta, lo - a, hi - b));
  } else {
    // push: the ranges met are pushed, as far as the ends allow.
    let limit = P(max);
    for (let j = copy.length - 1; j > index; j--) {
      limit = before(limit - (copy[j][1] - copy[j][0]));
    }
    let floor = P(min);
    for (let j = 0; j < index; j++) {
      floor = after(floor + (copy[j][1] - copy[j][0]));
    }
    shift(index, clamp(delta, floor - a, limit - b));
    for (let j = index + 1; j < copy.length; j++) {
      shift(j, Math.max(0, after(copy[j - 1][1]) - copy[j][0]));
    }
    for (let j = index - 1; j >= 0; j--) {
      shift(j, -Math.max(0, copy[j][1] - before(copy[j + 1][0])));
    }
  }
  // Ranges left in place keep their exact values.
  return copy.map(([x, y], j) => (moved[j] ? [V(x), V(y)] : [ranges[j][0], ranges[j][1]]));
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
