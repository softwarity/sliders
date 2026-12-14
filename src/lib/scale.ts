import { clamp } from './values';

/**
 * How values spread along the track:
 * - `'linear'`: evenly;
 * - `'log'`: on a logarithmic scale (`min` must be above 0);
 * - a function, increasing or decreasing over min..max (`Math.sqrt`, `v => v ** 2`, a piecewise
 *   function…): the track follows it, and the values under the pointer are found back from it;
 * - `{ forward, inverse }`: the function and its exact inverse.
 */
export type SliderScale =
  | 'linear'
  | 'log'
  | ((value: number) => number)
  | { forward: (value: number) => number; inverse: (x: number) => number };

/** Value <-> position on the track (0 to 1), for one min and max. */
export interface ScaleMap {
  readonly linear: boolean;
  toPosition(value: number): number;
  toValue(position: number): number;
}

/** Steps of the search for the value under a position, when no inverse is given. */
const BISECTIONS = 52;

function linearMap(min: number, max: number): ScaleMap {
  const range = max - min;
  return {
    linear: true,
    toPosition: v => (range > 0 ? clamp((v - min) / range, 0, 1) : 0),
    toValue: p => min + clamp(p, 0, 1) * range,
  };
}

export function scaleMap(scale: SliderScale, min: number, max: number): ScaleMap {
  if (scale === 'linear' || !(max > min)) {
    return linearMap(min, max);
  }
  const forward = scale === 'log' ? Math.log : typeof scale === 'function' ? scale : scale.forward;
  const inverse = scale === 'log' ? Math.exp : typeof scale === 'function' ? null : scale.inverse;
  const f0 = forward(min);
  const f1 = forward(max);
  if (!Number.isFinite(f0) || !Number.isFinite(f1) || f0 === f1) {
    if (typeof ngDevMode === 'undefined' || ngDevMode) {
      console.warn(`sliders: the scale gives no usable position at ${min} or ${max}${scale === 'log' ? " ('log' needs min > 0)" : ''}; linear instead.`);
    }
    return linearMap(min, max);
  }
  const toPosition = (v: number) => clamp((forward(clamp(v, min, max)) - f0) / (f1 - f0), 0, 1);
  const toValue = inverse
    ? (p: number) => clamp(inverse(f0 + clamp(p, 0, 1) * (f1 - f0)), min, max)
    : (p: number) => {
        // The position grows with the value whatever the function's direction: bisect on it.
        let lo = min;
        let hi = max;
        for (let i = 0; i < BISECTIONS; i++) {
          const mid = (lo + hi) / 2;
          if (toPosition(mid) < p) {
            lo = mid;
          } else {
            hi = mid;
          }
        }
        return (lo + hi) / 2;
      };
  return { linear: false, toPosition, toValue };
}

/** A list of values, sorted: each gets the same length of track, the values between them in proportion. */
export function listMap(values: readonly number[]): ScaleMap {
  const n = values.length - 1;
  return {
    linear: false,
    toPosition: v => {
      if (!(v > values[0])) {
        return 0;
      }
      if (v >= values[n]) {
        return 1;
      }
      let i = 0;
      while (values[i + 1] < v) {
        i++;
      }
      return (i + (v - values[i]) / (values[i + 1] - values[i])) / n;
    },
    toValue: p => {
      const x = clamp(p, 0, 1) * n;
      const i = Math.min(Math.floor(x), n - 1);
      return values[i] + (x - i) * (values[i + 1] - values[i]);
    },
  };
}

/** The value of a sorted list closest to `value`. */
export function nearestOf(values: readonly number[], value: number): number {
  let best = values[0];
  for (const v of values) {
    if (Math.abs(v - value) < Math.abs(best - value)) {
      best = v;
    }
  }
  return best;
}
