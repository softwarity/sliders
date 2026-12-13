import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

/**
 * Texts read by screen readers and shown by the color picker. Provide a subclass to translate them,
 * and call `changes.next()` after changing them at runtime.
 */
@Injectable({ providedIn: 'root' })
export class SlidersIntl {
  /** Emits when the texts change, so the sliders update. */
  readonly changes = new Subject<void>();

  /** Name of a handle, when the slider has no `handleLabels`. */
  handleLabel = (index: number, count: number): string => (count > 1 ? `Value ${index + 1} of ${count}` : 'Value');
  /** Name of a range of a range slider, and of its ends. */
  rangeLabel = (index: number, count: number): string => (count > 1 ? `Range ${index + 1} of ${count}` : 'Range');
  rangeStartLabel = (index: number, count: number): string => (count > 1 ? `Start of range ${index + 1}` : 'Start');
  rangeEndLabel = (index: number, count: number): string => (count > 1 ? `End of range ${index + 1}` : 'End');
  /** Value of a range for screen readers. */
  rangeText = (from: string, to: string): string => `${from} to ${to}`;
  /** Name of a handle of a palette. */
  stopLabel = (index: number, count: number): string => `Color stop ${index + 1} of ${count}`;
  /** Color picker. */
  colorPicker = 'Color';
  lightness = 'Lightness';
  chroma = 'Chroma';
  hue = 'Hue';
  hex = 'Hex';
  eyedropper = 'Pick a color from the screen';
  removeStop = 'Remove stop';
}
