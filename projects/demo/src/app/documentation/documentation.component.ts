import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import '@softwarity/interactive-code';

@Component({
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './documentation.component.html',
  styleUrl: './documentation.component.scss'
})
export class DocumentationComponent {
  /** Token and its Material 3 default. */
  protected readonly tokens: ReadonlyArray<[string, string]> = [
    ['active-track-color', 'primary'],
    ['inactive-track-color', 'secondary-container'],
    ['handle-color', 'primary'],
    ['palette-handle-color', 'on-surface'],
    ['stop-indicator-color', 'on-secondary-container'],
    ['stop-indicator-color-selected', 'on-primary'],
    ['value-indicator-container-color', 'inverse-surface'],
    ['value-indicator-label-color', 'inverse-on-surface'],
    ['value-indicator-label-font', 'label-large'],
    ['focus-indicator-color', 'secondary'],
    ['swatch-outline-color', 'surface'],
    ['color-picker-container-color', 'surface-container-high'],
    ['color-picker-container-shape', 'corner-large (16px)'],
    ['length', '240px (vertical sliders)'],
  ];
}
