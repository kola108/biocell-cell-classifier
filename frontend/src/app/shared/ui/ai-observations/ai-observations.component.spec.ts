import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { AiObservationsComponent } from './ai-observations.component';
import type { AiObservations } from '../../../core/http/api.types';

const OBSERVATIONS: AiObservations = {
  cytology: {
    summary: 'Cytology note.',
    available: true,
    images: [{ imageId: 'img1', magnification: '200x', findings: [{ name: 'Oval nuclear form', percent: 80 }] }],
  },
  nuclear: { summary: '', available: false },
  ph: { summary: 'pH note.', available: true },
  questionnaire: { summary: 'Questionnaire note.', available: true },
  synthesis: 'Overall summary.',
  caveat: 'Not a diagnosis.',
  generatedAt: '2026-06-26T00:00:00.000Z',
};

function render(observations: AiObservations | null, busy = false): { fixture: ComponentFixture<AiObservationsComponent>; inst: AiObservationsComponent; el: HTMLElement } {
  const fixture = TestBed.createComponent(AiObservationsComponent);
  fixture.componentRef.setInput('observations', observations);
  fixture.componentRef.setInput('busy', busy);
  fixture.detectChanges();
  return { fixture, inst: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
}

describe('AiObservationsComponent', () => {
  it('empty state: shows the placeholder and a Generate button that emits `generate`', () => {
    const { inst, el } = render(null);
    let emitted = false;
    inst.generate.subscribe(() => (emitted = true));
    const button = el.querySelector('button') as HTMLButtonElement;
    button.click();
    expect(emitted).toBe(true);
  });

  it('populated state: renders available sections, the unavailable placeholder, and the caveat', () => {
    const { el } = render(OBSERVATIONS);
    expect(el.textContent).toContain('Cytology note.');
    expect(el.textContent).toContain('Overall summary.');
    expect(el.textContent).toContain('Not a diagnosis.');
  });

  it('cytology: renders a per-image score-bars breakdown when available', () => {
    const { el } = render(OBSERVATIONS);
    expect(el.textContent).toContain('200x');
    expect(el.textContent).toContain('Oval nuclear form');
    expect(el.querySelector('app-score-bars')).toBeTruthy();
  });

  it('cytology: renders no per-image breakdown when unavailable', () => {
    const { el } = render({ ...OBSERVATIONS, cytology: { summary: '', available: false, images: [] } });
    expect(el.querySelector('app-score-bars')).toBeNull();
  });

  it('regenerate button is disabled while busy', () => {
    const { el } = render(OBSERVATIONS, true);
    const button = el.querySelector('button') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it('regenerate button emits `generate` when not busy', () => {
    const { inst, el } = render(OBSERVATIONS, false);
    let emitted = false;
    inst.generate.subscribe(() => (emitted = true));
    const button = el.querySelector('button') as HTMLButtonElement;
    button.click();
    expect(emitted).toBe(true);
  });
});
