import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import type { PaletteStop } from './palette';
import { PaletteColorRequest, PaletteSlider } from './palette-slider';
import { RangeCollision, RangeSlider, SliderRange } from './range-slider';
import { Slider } from './slider';
import { SliderColorPicker } from './slider-color-picker';
import { SliderCore } from './slider-core';

@Component({
  imports: [Slider, RangeSlider, PaletteSlider, SliderColorPicker, ReactiveFormsModule],
  template: `
    <slider id="single" [(value)]="single" (changeEnd)="ends = ends + 1" />
    <slider id="multi" [step]="5" [(value)]="multi" />
    <slider id="centered" [min]="-50" [max]="50" [anchors]="[0]" [(value)]="centered" />
    <slider id="editable" editable [maxHandles]="4" [(value)]="editable" />
    <slider id="form" [formControl]="control" />
    <range-slider id="ranges" [collision]="rangeCollision()" editable [(value)]="ranges" />
    <palette-slider id="palette" editable colorPicker="none" [(value)]="palette" (colorRequest)="request = $event" />
    <slider-color-picker id="picker" [(color)]="color" />
  `,
})
class Host {
  readonly single = signal<number>(40);
  readonly multi = signal<number[]>([20, 50, 80]);
  readonly centered = signal(-10);
  readonly editable = signal<number[]>([30, 60]);
  readonly control = new FormControl<number | null>(25);
  readonly rangeCollision = signal<RangeCollision>('block');
  readonly ranges = signal<SliderRange[]>([[10, 20], [40, 60], [80, 90]]);
  readonly palette = signal<PaletteStop[]>([
    { position: 0, color: '#000000', fixed: true },
    { position: 50, color: '#ff0000' },
    { position: 100, color: '#ffffff', fixed: true },
  ]);
  readonly color = signal('#ff0000');
  ends = 0;
  request: PaletteColorRequest | null = null;
}

describe('Sliders', () => {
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

  describe('slider', () => {
    it('has a slider per handle, with its value and name', async () => {
      const { handles } = await setup();
      const [h] = handles('single');
      expect(h.getAttribute('role')).toBe('slider');
      expect(h.getAttribute('aria-valuenow')).toBe('40');
      expect(h.getAttribute('aria-label')).toBe('Value');
      expect(handles('multi').map(e => e.getAttribute('aria-label'))).toEqual(['Value 1 of 3', 'Value 2 of 3', 'Value 3 of 3']);
    });

    it('moves with the keys, keeping a number a number', async () => {
      const { app, handles, key } = await setup();
      const [h] = handles('single');
      await key(h, 'ArrowRight');
      expect(app.single()).toBe(41);
      await key(h, 'ArrowDown', { shiftKey: true });
      expect(app.single()).toBe(31);
      await key(h, 'End');
      expect(app.single()).toBe(100);
      await key(h, 'PageDown');
      expect(app.single()).toBe(90);
      expect(app.ends).toBe(4);
    });

    it('moves each handle on its own, past the others, handle i staying value[i]', async () => {
      const { app, handles, key } = await setup();
      await key(handles('multi')[1], 'End');
      expect(app.multi()).toEqual([20, 100, 80]);
      await key(handles('multi')[1], 'Home');
      expect(app.multi()).toEqual([20, 0, 80]);
      expect(handles('multi').map(h => h.getAttribute('aria-valuenow'))).toEqual(['20', '0', '80']);
    });

    it('fills from the lowest to the highest point, or not at all with noFill', async () => {
      const fixture = TestBed.createComponent(Slider);
      fixture.componentRef.setInput('value', [30, 70]);
      await fixture.whenStable();
      const core = fixture.debugElement.query(By.directive(SliderCore)).componentInstance as unknown as { length: { set(px: number): void } };
      core.length.set(400);
      await fixture.whenStable();
      const active = () => (fixture.nativeElement as HTMLElement).querySelectorAll('.slider-segment-active').length;
      expect(active()).toBe(1);
      fixture.componentRef.setInput('noFill', true);
      await fixture.whenStable();
      expect(active()).toBe(0);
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
      // A new handle comes last, halfway to the next handle above: the others keep their indexes.
      await key(handles('editable')[0], 'Insert');
      expect(app.editable()).toEqual([30, 60, 45]);
      await key(handles('editable')[1], 'Insert');
      expect(app.editable()).toEqual([30, 60, 45, 80]);
      await key(handles('editable')[0], 'Insert');
      expect(app.editable().length).toBe(4);
      await key(handles('editable')[1], 'Delete');
      expect(app.editable()).toEqual([30, 45, 80]);
      await key(handles('multi')[0], 'Delete');
      expect(app.multi().length).toBe(3);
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
      expect(host.querySelector('#form slider-core')!.classList).toContain('slider-disabled');
      expect(handles('form')[0].getAttribute('tabindex')).toBe('-1');
    });
    it('places stop indicators apart from the step', async () => {
      const fixture = TestBed.createComponent(Slider);
      const ticks = () => (fixture.componentInstance as unknown as { tickValues(): number[] }).tickValues();
      fixture.componentRef.setInput('step', 5);
      fixture.componentRef.setInput('ticks', '');
      expect(ticks()).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100]);
      fixture.componentRef.setInput('ticks', 25);
      expect(ticks()).toEqual([0, 25, 50, 75, 100]);
      fixture.componentRef.setInput('ticks', '0, 33, 150');
      expect(ticks()).toEqual([0, 33]);
      fixture.componentRef.setInput('ticks', [10, 90]);
      expect(ticks()).toEqual([10, 90]);
      fixture.componentRef.setInput('ticks', false);
      expect(ticks()).toEqual([]);
    });

    it('marks a multiple of the interval when the stops would merge, with a dev-mode warning', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const fixture = TestBed.createComponent(Slider);
      const ticks = () => (fixture.componentInstance as unknown as { tickValues(): number[] }).tickValues();
      fixture.componentRef.setInput('min', 5);
      fixture.componentRef.setInput('max', 500);
      fixture.componentRef.setInput('step', 5);
      fixture.componentRef.setInput('ticks', true);
      expect(ticks().length).toBe(100);
      expect(warn).not.toHaveBeenCalled();
      fixture.componentRef.setInput('min', 0);
      fixture.componentRef.setInput('max', 1000);
      fixture.componentRef.setInput('step', 1);
      expect(ticks()).toEqual(Array.from({ length: 101 }, (_, i) => i * 10));
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('drawn every 10 instead'));
      fixture.componentRef.setInput('ticks', 2);
      expect(ticks()[1]).toBe(10);
      warn.mockRestore();
    });

    it('steps in values and pages along a log track', async () => {
      const fixture = TestBed.createComponent(Slider);
      fixture.componentRef.setInput('min', 1);
      fixture.componentRef.setInput('max', 1000);
      fixture.componentRef.setInput('scale', 'log');
      fixture.componentRef.setInput('value', 10);
      await fixture.whenStable();
      const handle = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[role="slider"]')!;
      const press = async (key: string) => {
        handle.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        await fixture.whenStable();
      };
      await press('ArrowRight');
      expect(fixture.componentInstance.value()).toBe(11);
      await press('PageUp');
      expect(fixture.componentInstance.value()).toBe(22);
      await press('PageDown');
      expect(fixture.componentInstance.value()).toBe(11);
    });

    it('gives the values of a list, one per notch, each notch the same length of track', async () => {
      // A retention: 1 to 30 days, 2 to 11 months, a year, 2 to 10 years; in days.
      const days = [
        ...Array.from({ length: 30 }, (_, i) => i + 1),
        ...Array.from({ length: 10 }, (_, i) => (i + 2) * 30),
        365,
        ...Array.from({ length: 9 }, (_, i) => (i + 2) * 365),
      ];
      const fixture = TestBed.createComponent(Slider);
      fixture.componentRef.setInput('values', days);
      fixture.componentRef.setInput('ticks', true);
      fixture.componentRef.setInput('value', 245);
      await fixture.whenStable();
      const slider = fixture.componentInstance as unknown as { tickValues(): number[] };
      const handle = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[role="slider"]')!;
      const press = async (key: string) => {
        handle.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        await fixture.whenStable();
      };
      expect(slider.tickValues().length).toBe(50);
      expect(handle.getAttribute('aria-valuenow')).toBe('240');
      await press('ArrowRight');
      expect(fixture.componentInstance.value()).toBe(270);
      await press('ArrowLeft');
      await press('ArrowLeft');
      expect(fixture.componentInstance.value()).toBe(210);
      await press('Home');
      expect(fixture.componentInstance.value()).toBe(1);
      await press('PageUp');
      expect(fixture.componentInstance.value()).toBe(6);
      await press('End');
      expect(fixture.componentInstance.value()).toBe(3650);
      // Each notch the same length: day 30, the 30th of 50 values, where 29 sits on a 0–49 track.
      const fill = async (f: typeof fixture, value: number) => {
        const core = f.debugElement.query(By.directive(SliderCore)).componentInstance as unknown as { length: { set(px: number): void } };
        core.length.set(490);
        f.componentRef.setInput('value', value);
        await f.whenStable();
        return (f.nativeElement as HTMLElement).querySelector<HTMLElement>('.slider-segment-active')!.style.width;
      };
      const linear = TestBed.createComponent(Slider);
      linear.componentRef.setInput('max', 49);
      expect(await fill(fixture, 30)).toBe(await fill(linear, 29));
    });

    it('lays activeTrackBackground over the active track only, each part where it sits', async () => {
      const fixture = TestBed.createComponent(Slider);
      fixture.componentRef.setInput('value', 50);
      fixture.componentRef.setInput('activeTrackBackground', 'linear-gradient(to right, red, blue)');
      await fixture.whenStable();
      const core = fixture.debugElement.query(By.directive(SliderCore)).componentInstance as unknown as { length: { set(px: number): void } };
      core.length.set(400);
      await fixture.whenStable();
      const segments = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.slider-segment'));
      const active = segments.filter(s => s.classList.contains('slider-segment-active'));
      const inactive = segments.filter(s => !s.classList.contains('slider-segment-active'));
      expect(active.length).toBe(1);
      expect(active[0].style.backgroundImage).toContain('linear-gradient');
      expect(active[0].style.backgroundSize).toBe('400px 100%');
      expect(inactive.every(s => !s.style.backgroundImage)).toBe(true);
    });

    it('can be driven in jsdom through its role="slider" elements and their ARIA values', async () => {
      @Component({
        imports: [Slider],
        template: `<slider [min]="5" [max]="500" [step]="5" [displayWith]="km" [(value)]="distance" />`,
      })
      class Distance {
        readonly distance = signal(50);
        readonly km = (v: number) => `${v} km`;
      }
      const fixture = TestBed.createComponent(Distance);
      await fixture.whenStable();
      const handle = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[role="slider"]')!;
      const press = async (key: string) => {
        handle.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        await fixture.whenStable();
      };
      await press('ArrowRight');
      expect(fixture.componentInstance.distance()).toBe(55);
      expect(handle.getAttribute('aria-valuenow')).toBe('55');
      expect(handle.getAttribute('aria-valuetext')).toBe('55 km');
      await press('End');
      expect(handle.getAttribute('aria-valuenow')).toBe('500');
      await press('Home');
      await press('PageUp');
      expect(handle.getAttribute('aria-valuenow')).toBe('55');
    });
  });

  describe('slider: free handles and a style per handle', () => {
    @Component({
      imports: [Slider, ReactiveFormsModule],
      template: `
        <slider id="free" editable [maxHandles]="3"
          [handleClasses]="['max-age', 'look-back']" [handleColors]="colors()" [removeDistance]="distance()" [(value)]="free" />
        <slider id="form" [formControl]="control" />
      `,
    })
    class Free {
      readonly free = signal<number[]>([30, 50]);
      readonly colors = signal<string[] | null>(null);
      readonly distance = signal(32);
      readonly control = new FormControl<number[] | null>([70, 20]);
    }

    async function free() {
      const fixture = TestBed.createComponent(Free);
      fixture.autoDetectChanges();
      await fixture.whenStable();
      const host = fixture.nativeElement as HTMLElement;
      const slider = host.querySelector<HTMLElement>('#free')!;
      const core = fixture.debugElement.query(By.directive(SliderCore)).componentInstance as unknown as { length: { set(px: number): void } };
      core.length.set(400);
      // jsdom lays nothing out: the track is 400px wide from x = 0.
      const area = slider.querySelector<HTMLElement>('.slider-area')!;
      area.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 400, bottom: 48, width: 400, height: 48, toJSON: () => ({}) });
      await fixture.whenStable();
      const handles = () => Array.from(slider.querySelectorAll<HTMLElement>('.slider-handle'));
      const pointer = (target: HTMLElement, type: string, clientX: number) =>
        target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY: 24 }));
      const key = async (el: HTMLElement, k: string) => {
        el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
        await fixture.whenStable();
      };
      return { fixture, app: fixture.componentInstance, host, area, handles, pointer, key };
    }

    it('lets two handles cross with the keys, each keeping its index and its class', async () => {
      const { app, handles, key } = await free();
      await key(handles()[0], 'End');
      expect(app.free()).toEqual([100, 50]);
      await key(handles()[1], 'Home');
      expect(app.free()).toEqual([100, 0]);
      // Handle i stays value[i], in the order of the page (Tab order), with its name and class.
      const [first, second] = handles();
      expect(first.getAttribute('aria-valuenow')).toBe('100');
      expect(first.getAttribute('aria-label')).toBe('Value 1 of 2');
      expect(first.classList.contains('max-age')).toBe(true);
      expect(second.getAttribute('aria-valuenow')).toBe('0');
      expect(second.classList.contains('look-back')).toBe(true);
    });

    it('removes a handle dragged farther off the track than removeDistance', async () => {
      const { app, fixture, area, handles, pointer } = await free();
      // The track is 48px tall: 64px below it.
      const dragOff = async () => {
        pointer(handles()[0], 'pointerdown', 120);
        for (const type of ['pointermove', 'pointerup']) {
          area.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: 120, clientY: 112 }));
        }
        await fixture.whenStable();
      };
      app.distance.set(80);
      await fixture.whenStable();
      await dragOff();
      expect(app.free()).toEqual([30, 50]);
      app.distance.set(32);
      await fixture.whenStable();
      await dragOff();
      expect(app.free()).toEqual([50]);
    });

    it('lets a dragged handle pass the other, up to the same place, the last one taken on top', async () => {
      const { app, fixture, area, handles, pointer } = await free();
      // Handle 0 from 30% (120px) to 80% (320px), over handle 1 at 50%.
      pointer(handles()[0], 'pointerdown', 120);
      pointer(area, 'pointermove', 200);
      pointer(area, 'pointermove', 320);
      pointer(area, 'pointerup', 320);
      await fixture.whenStable();
      expect(app.free()).toEqual([80, 50]);
      expect(handles()[0].classList.contains('max-age')).toBe(true);
      expect(handles()[0].style.zIndex).toBe('1');
      // Handle 1 onto handle 0: they may share a place.
      pointer(handles()[1], 'pointerdown', 200);
      pointer(area, 'pointermove', 300);
      pointer(area, 'pointermove', 320);
      pointer(area, 'pointerup', 320);
      await fixture.whenStable();
      expect(app.free()).toEqual([80, 80]);
      expect(handles()[1].style.zIndex).toBe('1');
      expect(handles()[0].style.zIndex).toBe('');
    });

    it('takes the nearest handle on a press of the track, and adds a new one last', async () => {
      const { app, fixture, area, handles, pointer } = await free();
      app.free.set([70, 20]);
      await fixture.whenStable();
      // Editable: a click on the free track adds a handle, at the end of the value, without a class.
      pointer(area, 'pointerdown', 180);
      pointer(area, 'pointerup', 180);
      await fixture.whenStable();
      expect(app.free()).toEqual([70, 20, 45]);
      expect(handles()[2].className).toBe('slider-handle');
      expect(handles()[2].getAttribute('aria-label')).toBe('Value 3 of 3');
    });

    it('colors each handle inline with handleColors', async () => {
      const { app, fixture, handles } = await free();
      app.colors.set(['#d32f2f', '#1976d2']);
      await fixture.whenStable();
      expect(handles().map(h => h.style.getPropertyValue('--slider-handle-color'))).toEqual(['#d32f2f', '#1976d2']);
    });

    it('keeps the order of a value written by a form', async () => {
      const { app, fixture, host } = await free();
      const formHandles = Array.from(host.querySelectorAll<HTMLElement>('#form .slider-handle'));
      expect(formHandles.map(h => h.getAttribute('aria-valuenow'))).toEqual(['70', '20']);
      formHandles[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
      await fixture.whenStable();
      expect(app.control.value).toEqual([70, 100]);
    });

    it('keeps the order of the value given, and no class without handleClasses', async () => {
      const { app, handles, key, fixture } = await setup();
      app.multi.set([80, 20, 50]);
      await fixture.whenStable();
      expect(handles('multi').map(h => h.getAttribute('aria-valuenow'))).toEqual(['80', '20', '50']);
      expect(handles('multi').map(h => h.className)).toEqual(['slider-handle', 'slider-handle', 'slider-handle']);
      await key(handles('multi')[1], 'End');
      expect(app.multi()).toEqual([80, 100, 50]);
    });
  });

  describe('range-slider', () => {
    it('names the ends of each range', async () => {
      const { handles } = await setup();
      expect(handles('ranges').map(h => h.getAttribute('aria-label')).slice(0, 2)).toEqual(['Start of range 1', 'End of range 1']);
    });

    it('sets a range by its ends, which never cross', async () => {
      const { app, handles, key } = await setup();
      await key(handles('ranges')[1], 'End');
      expect(app.ranges()).toEqual([[10, 40], [40, 60], [80, 90]]);
      await key(handles('ranges')[2], 'Home');
      expect(app.ranges()[1]).toEqual([40, 60]);
    });

    it('moves a range by its body, blocked by or pushing its neighbors', async () => {
      const { app, fixture } = await setup();
      // jsdom draws no track (no width): drive the body through its keys.
      const slider = fixture.debugElement.children.find(c => c.nativeElement.id === 'ranges')!.componentInstance as RangeSlider;
      const onKey = (index: number, k: string) => (slider as unknown as { onKey(e: unknown): void }).onKey({ kind: 'span', index, event: new KeyboardEvent('keydown', { key: k, cancelable: true }) });
      onKey(1, 'End');
      expect(app.ranges()).toEqual([[10, 20], [60, 80], [80, 90]]);
      app.rangeCollision.set('push');
      await fixture.whenStable();
      onKey(1, 'End');
      expect(app.ranges()).toEqual([[10, 20], [70, 90], [90, 100]]);
    });

    it('moves a range when pressed inside it, beside its body, instead of adding one', async () => {
      const { app, fixture } = await setup();
      const slider = fixture.debugElement.children.find(c => c.nativeElement.id === 'ranges')!.componentInstance as unknown as {
        onPress(e: unknown): void;
        onDrag(e: unknown): void;
        onRelease(e: unknown): void;
      };
      // A press on the track at 41, inside the range [40, 60] but by its start, then a drag of +10.
      slider.onPress({ target: { kind: 'track' }, value: 41 });
      slider.onDrag({ value: 51, origin: 41, away: false });
      slider.onRelease({ target: { kind: 'track' }, moved: true, away: false });
      await fixture.whenStable();
      expect(app.ranges()).toEqual([[10, 20], [50, 70], [80, 90]]);
      // A press in the free space adds a range there.
      slider.onPress({ target: { kind: 'track' }, value: 30 });
      slider.onRelease({ target: { kind: 'track' }, moved: false, away: false });
      await fixture.whenStable();
      expect(app.ranges().length).toBe(4);
      expect(app.ranges()[1][0]).toBeGreaterThanOrEqual(20);
      expect(app.ranges()[1][1]).toBeLessThanOrEqual(50);
    });

    it('fades a range dragged off the track, removes it when dropped there, keeps it when brought back', async () => {
      const { app, fixture, host } = await setup();
      const slider = fixture.debugElement.children.find(c => c.nativeElement.id === 'ranges')!.componentInstance as unknown as {
        onPress(e: unknown): void;
        onDrag(e: unknown): void;
        onRelease(e: unknown): void;
      };
      const faded = () => Array.from(host.querySelectorAll('#ranges .slider-handle-removing')).length;
      // Off the track, then back: kept.
      slider.onPress({ target: { kind: 'span', index: 1 }, value: 50 });
      slider.onDrag({ value: 50, origin: 50, away: true });
      await fixture.whenStable();
      expect(faded()).toBe(2);
      slider.onDrag({ value: 50, origin: 50, away: false });
      slider.onRelease({ target: { kind: 'span', index: 1 }, moved: true, away: false });
      await fixture.whenStable();
      expect(faded()).toBe(0);
      expect(app.ranges().length).toBe(3);
      // Off the track and dropped: removed.
      slider.onPress({ target: { kind: 'span', index: 1 }, value: 50 });
      slider.onDrag({ value: 50, origin: 50, away: true });
      slider.onRelease({ target: { kind: 'span', index: 1 }, moved: true, away: true });
      await fixture.whenStable();
      expect(app.ranges()).toEqual([[10, 20], [80, 90]]);
    });

    it('moves a range by whole notches of a list', async () => {
      const fixture = TestBed.createComponent(RangeSlider);
      fixture.componentRef.setInput('values', [1, 2, 5, 10, 20, 50, 100]);
      fixture.componentRef.setInput('value', [[4, 12]]);
      await fixture.whenStable();
      expect(fixture.componentInstance.ranges()).toEqual([[5, 10]]);
      const core = fixture.debugElement.query(By.directive(SliderCore)).componentInstance as unknown as { length: { set(px: number): void } };
      core.length.set(400);
      await fixture.whenStable();
      const body = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.slider-segment-body')!;
      body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await fixture.whenStable();
      expect(fixture.componentInstance.value()).toEqual([[10, 20]]);
      body.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
      await fixture.whenStable();
      expect(fixture.componentInstance.value()).toEqual([[50, 100]]);
    });

    it('removes a range from the keyboard when editable', async () => {
      const { app, handles, key } = await setup();
      await key(handles('ranges')[0], 'Delete');
      expect(app.ranges()).toEqual([[40, 60], [80, 90]]);
    });
  });

  describe('palette-slider', () => {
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

    it('shows no value indicator unless asked', async () => {
      const fixture = TestBed.createComponent(PaletteSlider);
      fixture.componentRef.setInput('value', [{ position: 0, color: '#000', fixed: true }, { position: 40, color: '#f00' }, { position: 100, color: '#fff', fixed: true }]);
      await fixture.whenStable();
      const core = fixture.debugElement.query(By.directive(SliderCore)).componentInstance as unknown as { length: { set(px: number): void } };
      core.length.set(400);
      const handle = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[role="slider"]')!;
      handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await fixture.whenStable();
      expect(fixture.componentInstance.valueIndicator()).toBe('never');
      expect((fixture.nativeElement as HTMLElement).querySelector('.slider-value')).toBeNull();
      fixture.componentRef.setInput('valueIndicator', 'always');
      await fixture.whenStable();
      expect((fixture.nativeElement as HTMLElement).querySelector('.slider-value')).not.toBeNull();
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
  });

  it('picks a color in OKLCH with three sliders', async () => {
    const { app, host, key } = await setup();
    const sliders = Array.from(host.querySelector('#picker')!.querySelectorAll<HTMLElement>('.slider-handle'));
    expect(sliders.map(s => s.getAttribute('aria-label'))).toEqual(['Lightness', 'Chroma', 'Hue']);
    await key(sliders[2], 'Home');
    expect(app.color()).not.toBe('#ff0000');
    expect(app.color()).toMatch(/^#[0-9a-f]{6}$/);
  });
});
