import { mixOklch, parseColor, toHex, toOklchString } from './color';
import { paletteColorAt, paletteColors, paletteGradient } from './palette';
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

  it('moves every handle together, gaps kept, piling up at the ends', () => {
    const start = [20, 50, 80];
    expect(moveHandle(start, 1, 60, { ...range, collision: 'move', start })).toEqual([30, 60, 90]);
    expect(moveHandle(start, 1, 95, { ...range, collision: 'move', start })).toEqual([65, 95, 100]);
    expect(moveHandle(start, 2, 0, { ...range, collision: 'move', start, gap: 5 })).toEqual([0, 5, 10]);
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

  it('moves a whole range: blocked by, pushing, or with its neighbors', () => {
    const ranges: [number, number][] = [[10, 20], [40, 60], [80, 90]];
    const options = { min: 0, max: 100 };
    expect(moveRange(ranges, 1, 30, { ...options, collision: 'block' })).toEqual([[10, 20], [60, 80], [80, 90]]);
    expect(moveRange(ranges, 1, 30, { ...options, collision: 'push' })).toEqual([[10, 20], [70, 90], [90, 100]]);
    expect(moveRange(ranges, 1, 30, { ...options, collision: 'push', gap: 5 })).toEqual([[10, 20], [65, 85], [90, 100]]);
    expect(moveRange(ranges, 1, -30, { ...options, collision: 'move' })).toEqual([[0, 10], [30, 50], [70, 80]]);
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
