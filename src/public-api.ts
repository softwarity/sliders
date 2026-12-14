/*
 * Public API of @softwarity/sliders
 */
export { Slider } from './lib/slider';
export { RangeSlider } from './lib/range-slider';
export type { SliderRange, RangeCollision } from './lib/range-slider';
export { PaletteSlider } from './lib/palette-slider';
export type { PaletteColorRequest } from './lib/palette-slider';
export { SliderColorPicker } from './lib/slider-color-picker';
export { paletteColorAt, paletteColors, paletteGradient } from './lib/palette';
export type { PaletteStop, PaletteRange, PaletteGradientOptions } from './lib/palette';
export type { SliderCollision } from './lib/values';
export type { SliderScale } from './lib/scale';
export { SlidersIntl } from './lib/sliders-intl';
export { SLIDERS_DEFAULT_OPTIONS, provideSlidersOptions } from './lib/sliders-options';
export type { SliderColorPickerMode, SliderOrientation, SliderSize, SliderTicks, SliderValueIndicator, SlidersOptions } from './lib/sliders-options';
