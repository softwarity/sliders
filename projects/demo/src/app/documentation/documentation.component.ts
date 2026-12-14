import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import '@softwarity/interactive-code';

@Component({
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './documentation.component.html',
  styleUrl: './documentation.component.scss'
})
export class DocumentationComponent {
  /** Token and its Material 3 default. */
  protected readonly tokens: ReadonlyArray<[string, string, string]> = [
    ['active-track-color', 'Active track', '--mat-sys-primary'],
    ['inactive-track-color', 'Inactive track', '--mat-sys-secondary-container'],
    ['handle-color', 'Handles', '--mat-sys-primary'],
    ['palette-handle-color', 'Handles of palette-slider', '--mat-sys-on-surface'],
    ['stop-indicator-color', 'Stops on the inactive track', '--mat-sys-on-secondary-container'],
    ['stop-indicator-color-selected', 'Stops on the active track', '--mat-sys-on-primary'],
    ['value-indicator-container-color', 'Value indicator bubble', '--mat-sys-inverse-surface'],
    ['value-indicator-label-color', 'Value indicator text', '--mat-sys-inverse-on-surface'],
    ['value-indicator-label-font', 'Value indicator font', '--mat-sys-label-large'],
    ['focus-indicator-color', 'Focus ring', '--mat-sys-secondary'],
    ['swatch-outline-color', 'Outline of the palette swatches', '--mat-sys-surface'],
    ['color-picker-container-color', 'Color picker background', '--mat-sys-surface-container-high'],
    ['color-picker-container-shape', 'Color picker corners', '--mat-sys-corner-large (16px)'],
    ['length', 'Length of vertical sliders', '240px'],
  ];
}
