import { InjectionToken, Provider } from '@angular/core';
import type { SliderCollision } from './values';

/** Track thickness: XS 16, S 24, M 40, L 56, XL 96 (dp). */
export type SliderSize = 'xs' | 's' | 'm' | 'l' | 'xl';
export type SliderOrientation = 'horizontal' | 'vertical';
/** When the value shows above the handle. */
export type SliderValueIndicator = 'auto' | 'always' | 'never';
/** Stop indicators: at each step (`true`), every N from `min`, or at the given values. */
export type SliderTicks = boolean | number | readonly number[];
/** Who picks a palette color: the slider's own picker, or the page (`colorRequest`). */
export type SliderColorPickerMode = 'builtin' | 'none';

/** Defaults of every slider of the application. */
export interface SlidersOptions {
  size?: SliderSize;
  /** How a dragged stop of `palette-slider` treats the others. */
  collision?: SliderCollision;
  valueIndicator?: SliderValueIndicator;
  colorPicker?: SliderColorPickerMode;
  /** How far off the track (px) a dragged handle of an editable slider is removed; 32 by default. */
  removeDistance?: number;
}

export const SLIDERS_DEFAULT_OPTIONS = new InjectionToken<SlidersOptions>('SLIDERS_DEFAULT_OPTIONS');

export function provideSlidersOptions(options: SlidersOptions): Provider {
  return { provide: SLIDERS_DEFAULT_OPTIONS, useValue: options };
}
