import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { DiagnosisEqualizerComponent } from './diagnosis-equalizer.component';

function render(
  initial: Record<string, number> = {},
  conditions: string[] = ['Liver disease', 'Healthy'],
  busy = false,
): ComponentFixture<DiagnosisEqualizerComponent> {
  const fixture = TestBed.createComponent(DiagnosisEqualizerComponent);
  fixture.componentRef.setInput('conditions', conditions);
  fixture.componentRef.setInput('initial', initial);
  fixture.componentRef.setInput('busy', busy);
  fixture.detectChanges();
  return fixture;
}

describe('DiagnosisEqualizerComponent', () => {
  it('starts collapsed, shows an active-count badge, and expands on click', () => {
    const fixture = render({ 'Liver disease': 0.5 });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.equalizer')).toBeNull(); // collapsed
    expect(el.querySelector('.diag-eq__count')?.textContent?.trim()).toBe('1');

    (el.querySelector('.diag-eq__head') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('.equalizer')).toBeTruthy();
    expect(el.querySelectorAll('.eq-row').length).toBe(2);
  });

  it('seeds bars from the fits (0..1 → %) and Save emits fits, omitting zeros', () => {
    const fixture = render({ 'Liver disease': 0.5 });
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('.diag-eq__head') as HTMLButtonElement).click();
    fixture.detectChanges();

    const inputs = Array.from(el.querySelectorAll('input[type="range"]')) as HTMLInputElement[];
    expect(inputs[0].value).toBe('50'); // Liver disease seeded from 0.5
    expect(inputs[1].value).toBe('0'); // Healthy unset

    // raise Healthy to 30%
    inputs[1].value = '30';
    inputs[1].dispatchEvent(new Event('input'));
    fixture.detectChanges();

    let saved: Record<string, number> | undefined;
    fixture.componentInstance.save.subscribe((d) => (saved = d));
    (el.querySelector('.eq-correct') as HTMLButtonElement).click();
    expect(saved).toEqual({ 'Liver disease': 0.5, Healthy: 0.3 });
  });

  it('clearing a bar to 0 omits it from the emitted map', () => {
    const fixture = render({ 'Liver disease': 0.8 });
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('.diag-eq__head') as HTMLButtonElement).click();
    fixture.detectChanges();
    const inputs = Array.from(el.querySelectorAll('input[type="range"]')) as HTMLInputElement[];
    inputs[0].value = '0';
    inputs[0].dispatchEvent(new Event('input'));
    fixture.detectChanges();
    let saved: Record<string, number> | undefined;
    fixture.componentInstance.save.subscribe((d) => (saved = d));
    (el.querySelector('.eq-correct') as HTMLButtonElement).click();
    expect(saved).toEqual({});
  });

  it('disables Save while busy', () => {
    const fixture = render({ 'Liver disease': 0.5 }, ['Liver disease', 'Healthy'], true);
    (fixture.nativeElement.querySelector('.diag-eq__head') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('.eq-correct') as HTMLButtonElement).disabled).toBe(true);
  });

  describe('paired (complementary) mode', () => {
    function renderPaired(initial: Record<string, number> = {}): ComponentFixture<DiagnosisEqualizerComponent> {
      const fixture = TestBed.createComponent(DiagnosisEqualizerComponent);
      fixture.componentRef.setInput('conditions', ['Active nuclei', 'Passive nuclei']);
      fixture.componentRef.setInput('paired', true);
      fixture.componentRef.setInput('saveKey', 'cnav.teachSave');
      fixture.componentRef.setInput('initial', initial);
      fixture.detectChanges();
      (fixture.nativeElement.querySelector('.diag-eq__head') as HTMLButtonElement).click();
      fixture.detectChanges();
      return fixture;
    }

    it('shows a single slider plus a derived mirror row defaulting to 50/50', () => {
      const fixture = renderPaired();
      const el = fixture.nativeElement as HTMLElement;
      const inputs = el.querySelectorAll('input[type="range"]');
      expect(inputs.length).toBe(1); // merged into one bar
      expect((inputs[0] as HTMLInputElement).value).toBe('50');
      expect(el.querySelector('.eq-mirror__fill')).toBeTruthy();
      const vals = Array.from(el.querySelectorAll('.eq-val')).map((v) => v.textContent?.trim());
      expect(vals).toEqual(['50%', '50%']);
    });

    it('passive mirrors active and Save emits both fits (zeros kept)', () => {
      const fixture = renderPaired();
      const el = fixture.nativeElement as HTMLElement;
      const slider = el.querySelector('input[type="range"]') as HTMLInputElement;
      slider.value = '0';
      slider.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      const vals = Array.from(el.querySelectorAll('.eq-val')).map((v) => v.textContent?.trim());
      expect(vals).toEqual(['0%', '100%']); // active 0 → passive 100

      let saved: Record<string, number> | undefined;
      fixture.componentInstance.save.subscribe((d) => (saved = d));
      (el.querySelector('.eq-correct') as HTMLButtonElement).click();
      expect(saved).toEqual({ 'Active nuclei': 0, 'Passive nuclei': 1 });
    });

    it('seeds the slider from the stored active fit', () => {
      const fixture = renderPaired({ 'Active nuclei': 0.4, 'Passive nuclei': 0.6 });
      const el = fixture.nativeElement as HTMLElement;
      expect((el.querySelector('input[type="range"]') as HTMLInputElement).value).toBe('40');
      const vals = Array.from(el.querySelectorAll('.eq-val')).map((v) => v.textContent?.trim());
      expect(vals).toEqual(['40%', '60%']);
    });

    it('falls back to a balanced default and emits nothing when conditions are empty', () => {
      const fixture = TestBed.createComponent(DiagnosisEqualizerComponent);
      fixture.componentRef.setInput('conditions', []);
      fixture.componentRef.setInput('paired', true);
      fixture.detectChanges();
      (fixture.nativeElement.querySelector('.diag-eq__head') as HTMLButtonElement).click();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect((el.querySelector('input[type="range"]') as HTMLInputElement).value).toBe('50');

      // setPaired with no first condition is a no-op; Save emits an empty map.
      const slider = el.querySelector('input[type="range"]') as HTMLInputElement;
      slider.value = '30';
      slider.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      let saved: Record<string, number> | undefined;
      fixture.componentInstance.save.subscribe((d) => (saved = d));
      (el.querySelector('.eq-correct') as HTMLButtonElement).click();
      expect(saved).toEqual({});
    });
  });
});
