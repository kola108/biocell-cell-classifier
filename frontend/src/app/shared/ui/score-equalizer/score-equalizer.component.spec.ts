import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { ScoreEqualizerComponent } from './score-equalizer.component';

const SCORES = { A: 0.67, B: 0.33 };

describe('ScoreEqualizerComponent', () => {
  function render(scores: Record<string, number>): ComponentFixture<ScoreEqualizerComponent> {
    const fixture = TestBed.createComponent(ScoreEqualizerComponent);
    fixture.componentRef.setInput('scores', scores);
    fixture.detectChanges();
    return fixture;
  }

  it('renders a bar per class, seeded from the scores as percentages', () => {
    const el = render(SCORES).nativeElement as HTMLElement;
    expect(el.querySelectorAll('.eq-row').length).toBe(2);
    expect(el.textContent).toContain('67%');
    expect(el.textContent).toContain('33%');
  });

  it('corrects as the current top class by default', () => {
    const fixture = render(SCORES);
    let emitted: string | undefined;
    fixture.componentInstance.correct.subscribe((l) => (emitted = l));
    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    expect(emitted).toBe('A');
  });

  it('lets the admin drag another class up and corrects as that one', () => {
    const fixture = render(SCORES);
    const el = fixture.nativeElement as HTMLElement;
    const bRange = el.querySelectorAll('input[type="range"]')[1] as HTMLInputElement; // B
    bRange.value = '100';
    bRange.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el.textContent).toContain('Correcting as:');

    let emitted: string | undefined;
    fixture.componentInstance.correct.subscribe((l) => (emitted = l));
    (el.querySelector('button') as HTMLButtonElement).click();
    expect(emitted).toBe('B');
  });

  it('disables Correct while busy', () => {
    const fixture = render(SCORES);
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
  });
});
