import { mixOklch, parseColor, toHex, toOklchString } from './color';
import { paletteColorAt, paletteColors, paletteGradient } from './palette';
import { scaleMap } from './scale';
import { moveHandle, moveRange, nearestHandle, snap } from './values';

describe('snap', () => {
  it('rounds to the step from min, and keeps max reachable', () => {
    expect(snap(23, 0, 100, 10)).toBe(20);
    expect(snap(26, 0, 100, 10)).toBe(30);
    expect(snap(0.15, 0, 1, 0.1)).toBe(0.2);
    expect(snap(99, 0, 100, 30)).toBe(100);
    expect(snap(-3, -50, 50, 5)).toBe(-5);
    expect(snap(42.37, 0, 100, 0)).toBe(42.37);
    expect(snap(140, 0, 100, 1)).toBe(100);
  });
});

describe('moveHandle', () => {
  const range = { min: 0, max: 100 };

  it('blocks a handle at its neighbors', () => {
    expect(moveHandle([20, 50, 80], 1, 90, { ...range, collision: 'block' })).toEqual([20, 80, 80]);
    expect(moveHandle([20, 50, 80], 1, 5, { ...range, collision: 'block', gap: 5 })).toEqual([20, 25, 80]);
  });

  it('pushes the neighbors it meets, which come back as the drag returns', () => {
    const start = [20, 50, 80];
    const pushed = moveHandle(start, 0, 90, { ...range, collision: 'push', start });
    expect(pushed).toEqual([90, 90, 90]);
    const back = moveHandle(pushed, 0, 60, { ...range, collision: 'push', start });
    expect(back).toEqual([60, 60, 80]);
  });

  it('keeps the gap while pushing, up to the end', () => {
    expect(moveHandle([20, 50, 80], 0, 100, { ...range, collision: 'push', gap: 10 })).toEqual([80, 90, 100]);
  });

  it('flexes: stretches on one side, squeezes on the other, keeping the proportions', () => {
    const start = [20, 50, 80];
    expect(moveHandle(start, 1, 60, { ...range, collision: 'flex', start })).toEqual([24, 60, 84]);
    expect(moveHandle(start, 1, 25, { ...range, collision: 'flex', start })).toEqual([10, 25, 70]);
    // The elastic is held at the anchors: only the handles between them move.
    const pinned = moveHandle([10, 30, 60, 90], 1, 40, { ...range, collision: 'flex', start: [10, 30, 60, 90], pins: [50] });
    expect(pinned).toEqual([40 / 3, 40, 60, 90]);
    // It never crosses the pins nor the gap.
    expect(moveHandle(start, 1, 100, { ...range, collision: 'flex', start, gap: 10 })).toEqual([36, 90, 100]);
  });

  it('moves a whole range: blocked by or pushing its neighbors', () => {
    const ranges: [number, number][] = [[10, 20], [40, 60], [80, 90]];
    const options = { min: 0, max: 100 };
    expect(moveRange(ranges, 1, 30, { ...options, collision: 'block' })).toEqual([[10, 20], [60, 80], [80, 90]]);
    expect(moveRange(ranges, 1, 30, { ...options, collision: 'push' })).toEqual([[10, 20], [70, 90], [90, 100]]);
    expect(moveRange(ranges, 1, 30, { ...options, collision: 'push', gap: 5 })).toEqual([[10, 20], [65, 85], [90, 100]]);
  });

  it('finds the nearest handle', () => {
    expect(nearestHandle([20, 50, 80], 60)).toBe(1);
    expect(nearestHandle([50, 50], 70)).toBe(1);
    expect(nearestHandle([50, 50], 30)).toBe(0);
  });
});

describe('colors', () => {
  it('reads hex, rgb() and oklch(), and writes hex back', () => {
    expect(toHex(parseColor('#6750a4')!)).toBe('#6750a4');
    expect(toHex(parseColor('#fff')!)).toBe('#ffffff');
    expect(toHex(parseColor('rgb(255, 0, 0)')!)).toBe('#ff0000');
    expect(toHex(parseColor('#00000080')!)).toBe('#00000080');
    const red = parseColor('oklch(62.8% 0.2577 29.23)')!;
    expect(toHex(red)).toBe('#ff0000');
    expect(toOklchString(parseColor('#ff0000')!)).toMatch(/^oklch\(62\.\d+% 0\.25\d+ 29\.\d+\)$/);
    expect(parseColor('not a color')).toBeNull();
  });

  it('mixes along the shorter hue arc, a gray taking the other hue', () => {
    const blue = parseColor('#0000ff')!;
    const red = parseColor('#ff0000')!;
    const middle = mixOklch(blue, red, 0.5);
    // Blue (264°) to red (29°): through magenta (~327°), not through green.
    expect(middle.h).toBeGreaterThan(300);
    const white = parseColor('#ffffff')!;
    expect(mixOklch(white, red, 0.5).h).toBeCloseTo(red.h, 1);
  });

  it('keeps out-of-gamut colors on screen by lowering their chroma', () => {
    expect(toHex({ l: 0.7, c: 0.4, h: 150, alpha: 1 })).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('palettes', () => {
  const stops = [
    { position: 0, color: '#000000', fixed: true },
    { position: 50, color: '#ff0000' },
    { position: 100, color: '#ffffff', fixed: true },
  ];

  it('gives the color at a position, beyond the ends included', () => {
    expect(paletteColorAt(stops, 50)).toBe('#ff0000');
    expect(paletteColorAt(stops, -10)).toBe('#000000');
    expect(paletteColorAt(stops, 120)).toBe('#ffffff');
    expect(paletteColorAt([], 10)).toBeNull();
  });

  it('spreads colors evenly for a lookup table', () => {
    const colors = paletteColors(stops, 3);
    expect(colors).toEqual(['#000000', '#ff0000', '#ffffff']);
    expect(paletteColors(stops, 256).length).toBe(256);
  });

  it('writes a CSS gradient in OKLCH, or sampled in sRGB', () => {
    expect(paletteGradient(stops)).toBe('linear-gradient(in oklch to right, #000000 0%, #ff0000 50%, #ffffff 100%)');
    expect(paletteGradient(stops, { min: 0, max: 200, direction: 'to top' })).toBe('linear-gradient(in oklch to top, #000000 0%, #ff0000 25%, #ffffff 50%)');
    const srgb = paletteGradient(stops, { space: 'srgb', samples: 4 });
    expect(srgb.startsWith('linear-gradient(to right, #000000 0%')).toBe(true);
    expect(srgb.split('%').length - 1).toBe(9);
  });
});

describe('scales', () => {
  it('maps values to positions on a log scale, a function, or a function and its inverse', () => {
    const log = scaleMap('log', 1, 1000);
    expect(log.linear).toBe(false);
    expect(log.toPosition(10)).toBeCloseTo(1 / 3);
    expect(log.toPosition(100)).toBeCloseTo(2 / 3);
    expect(log.toValue(0.5)).toBeCloseTo(Math.sqrt(1000));
    const sqrt = scaleMap(Math.sqrt, 0, 100);
    expect(sqrt.toPosition(25)).toBeCloseTo(0.5);
    expect(sqrt.toValue(0.5)).toBeCloseTo(25, 6);
    const decreasing = scaleMap(v => -v, 0, 100);
    expect(decreasing.toPosition(25)).toBeCloseTo(0.25);
    expect(decreasing.toValue(0.25)).toBeCloseTo(25, 6);
    const square = scaleMap({ forward: v => v ** 2, inverse: Math.sqrt }, 0, 10);
    expect(square.toPosition(5)).toBeCloseTo(0.25);
    expect(square.toValue(0.25)).toBeCloseTo(5);
  });

  it('falls back to linear, with a warning, when the scale has no position at an end', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const map = scaleMap('log', 0, 100);
    expect(map.linear).toBe(true);
    expect(map.toPosition(50)).toBe(0.5);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("'log' needs min > 0"));
    warn.mockRestore();
  });

  it('keeps the flex proportions along a log track', () => {
    const scale = scaleMap('log', 1, 1000);
    const [low] = moveHandle([10, 100], 1, 1000, { min: 1, max: 1000, collision: 'flex', scale });
    expect(low).toBeCloseTo(Math.sqrt(1000));
  });

  it('moves ranges along a log track, keeping their length on it', () => {
    const scale = scaleMap('log', 1, 1000);
    const [moved] = moveRange([[1, 10], [100, 1000]], 0, 0.2, { min: 1, max: 1000, collision: 'block', scale });
    expect(moved[0]).toBeCloseTo(10 ** 0.6);
    expect(moved[1]).toBeCloseTo(10 ** 1.6);
    const pushed = moveRange([[1, 10], [Math.sqrt(1000), 100]], 0, 0.5, { min: 1, max: 1000, collision: 'push', scale });
    expect(pushed[0][0]).toBeCloseTo(Math.sqrt(1000));
    expect(pushed[1][0]).toBeCloseTo(10 ** 2.5);
    expect(pushed[1][1]).toBeCloseTo(1000);
  });
});
