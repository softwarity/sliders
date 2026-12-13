/*
 * Public API of @softwarity/sliders
 */
export { Slider, normalizeColor } from './lib/slider';
export type { SliderValue, SliderColorRequest } from './lib/slider';
export { SliderColorPicker } from './lib/slider-color-picker';
export { paletteColorAt, paletteColors, paletteGradient } from './lib/palette';
export type { PaletteStop, PaletteRange, PaletteGradientOptions } from './lib/palette';
export { parseColor, toHex, toOklchString, mixOklch } from './lib/color';
export type { Oklch } from './lib/color';
export { moveHandle, snap } from './lib/values';
export type { SliderCollision, MoveOptions } from './lib/values';
export { SlidersIntl } from './lib/sliders-intl';
export { SLIDERS_DEFAULT_OPTIONS, provideSlidersOptions } from './lib/sliders-options';
export type { SliderColorPickerMode, SliderOrientation, SliderSize, SliderValueIndicator, SlidersOptions } from './lib/sliders-options';
