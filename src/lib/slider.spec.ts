import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import type { PaletteStop } from './palette';
import { Slider, SliderColorRequest } from './slider';
import { SliderColorPicker } from './slider-color-picker';
import type { SliderCollision } from './values';

@Component({
  imports: [Slider, SliderColorPicker, ReactiveFormsModule],
  template: `
    <slider id="single" [(value)]="single" (changeEnd)="ends = ends + 1" />
    <slider id="multi" [collision]="collision()" [step]="5" [(value)]="multi" />
    <slider id="centered" [min]="-50" [max]="50" [anchors]="[0]" [(value)]="centered" />
    <slider id="editable" editable [maxHandles]="4" [(value)]="editable" />
    <slider id="palette" editable colorPicker="none" [(value)]="palette" (colorRequest)="request = $event" />
    <slider id="form" [formControl]="control" />
    <slider-color-picker id="picker" [(color)]="color" />
  `,
})
class Host {
  readonly single = signal<number>(40);
  readonly collision = signal<SliderCollision>('block');
  readonly multi = signal<number[]>([20, 50, 80]);
  readonly centered = signal(-10);
  readonly editable = signal<number[]>([30, 60]);
  readonly palette = signal<PaletteStop[]>([
    { position: 0, color: '#000000', fixed: true },
    { position: 50, color: '#ff0000' },
    { position: 100, color: '#ffffff', fixed: true },
  ]);
  readonly control = new FormControl<number | null>(25);
  readonly color = signal('#ff0000');
  ends = 0;
  request: SliderColorRequest | null = null;
}

describe('Slider', () => {
  async function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const handles = (id: string) => Array.from(host.querySelectorAll<HTMLElement>(`#${id} .slider-handle`));
    const key = async (el: HTMLElement, k: string, init: KeyboardEventInit = {}) => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }));
      await fixture.whenStable();
    };
    return { fixture, host, app: fixture.componentInstance, handles, key };
  }

  it('has a slider per handle, with its value and name', async () => {
    const { handles } = await setup();
    const [h] = handles('single');
    expect(h.getAttribute('role')).toBe('slider');
    expect(h.getAttribute('aria-valuenow')).toBe('40');
    expect(h.getAttribute('aria-valuemin')).toBe('0');
    expect(h.getAttribute('aria-label')).toBe('Value');
    expect(handles('multi').map(e => e.getAttribute('aria-label'))).toEqual(['Value 1 of 3', 'Value 2 of 3', 'Value 3 of 3']);
  });

  it('moves with the keys, keeping a number a number', async () => {
    const { app, handles, key, fixture } = await setup();
    const [h] = handles('single');
    await key(h, 'ArrowRight');
    expect(app.single()).toBe(41);
    await key(h, 'ArrowDown', { shiftKey: true });
    expect(app.single()).toBe(31);
    await key(h, 'End');
    expect(app.single()).toBe(100);
    await key(h, 'PageDown');
    expect(app.single()).toBe(90);
    expect(fixture.componentInstance.ends).toBe(4);
  });

  it('blocks, pushes, or pushes and pulls the neighbors', async () => {
    const { app, handles, key, fixture } = await setup();
    const middle = () => handles('multi')[1];
    await key(middle(), 'End');
    expect(app.multi()).toEqual([20, 80, 80]);

    app.multi.set([20, 50, 80]);
    app.collision.set('push');
    await fixture.whenStable();
    await key(middle(), 'End');
    expect(app.multi()).toEqual([20, 100, 100]);

    app.multi.set([20, 50, 80]);
    app.collision.set('push-pull');
    await fixture.whenStable();
    await key(middle(), 'ArrowRight');
    expect(app.multi()).toEqual([25, 55, 85]);
  });

  it('lets a handle cross an anchor', async () => {
    const { app, handles, key } = await setup();
    const [h] = handles('centered');
    for (let i = 0; i < 15; i++) {
      await key(h, 'ArrowRight');
    }
    expect(app.centered()).toBe(5);
  });

  it('adds and removes handles from the keyboard when editable, within the limits', async () => {
    const { app, handles, key } = await setup();
    await key(handles('editable')[0], 'Insert');
    expect(app.editable()).toEqual([30, 45, 60]);
    await key(handles('editable')[2], 'Insert');
    expect(app.editable()).toEqual([30, 45, 60, 80]);
    await key(handles('editable')[0], 'Insert');
    expect(app.editable().length).toBe(4);
    await key(handles('editable')[1], 'Delete');
    expect(app.editable()).toEqual([30, 60, 80]);
    // Not editable: Delete does nothing.
    await key(handles('multi')[0], 'Delete');
    expect(app.multi().length).toBe(3);
  });

  it('edits a palette: fixed stops stay, handles move, new stops take the color of the place', async () => {
    const { app, handles, key } = await setup();
    expect(handles('palette').length).toBe(1);
    await key(handles('palette')[0], 'ArrowRight');
    expect(app.palette().map(s => s.position)).toEqual([0, 51, 100]);
    expect(app.palette()[0].fixed).toBe(true);
    await key(handles('palette')[0], 'Insert');
    const added = app.palette()[2];
    expect(added.position).toBe(76);
    expect(added.color).toMatch(/^#[0-9a-f]{6}$/);
    expect(added.fixed).toBeFalsy();
    expect(handles('palette')[0].querySelector('.slider-swatch')).not.toBeNull();
  });

  it('asks the page for a color with colorPicker="none"', async () => {
    const { app, handles, key, fixture } = await setup();
    await key(handles('palette')[0], 'Enter');
    expect(app.request?.index).toBe(0);
    expect(app.request?.stop.color).toBe('#ff0000');
    app.request!.setColor('#00ff00');
    await fixture.whenStable();
    expect(app.palette()[1].color).toBe('#00ff00');
  });

  it('works with forms, disabled included', async () => {
    const { app, handles, key, host, fixture } = await setup();
    await key(handles('form')[0], 'ArrowUp');
    expect(app.control.value).toBe(26);
    app.control.setValue(70);
    await fixture.whenStable();
    expect(handles('form')[0].getAttribute('aria-valuenow')).toBe('70');
    app.control.disable();
    await fixture.whenStable();
    expect(host.querySelector('#form')!.classList).toContain('slider-disabled');
    expect(handles('form')[0].getAttribute('tabindex')).toBe('-1');
  });

  it('picks a color in OKLCH with three sliders', async () => {
    const { app, host, key } = await setup();
    const picker = host.querySelector('#picker')!;
    const sliders = Array.from(picker.querySelectorAll<HTMLElement>('.slider-handle'));
    expect(sliders.map(s => s.getAttribute('aria-label'))).toEqual(['Lightness', 'Chroma', 'Hue']);
    await key(sliders[2], 'Home');
    expect(app.color()).not.toBe('#ff0000');
    expect(app.color()).toMatch(/^#[0-9a-f]{6}$/);
  });
});
