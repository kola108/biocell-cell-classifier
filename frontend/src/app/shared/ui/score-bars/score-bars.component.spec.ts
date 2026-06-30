import { TestBed } from '@angular/core/testing';
import { ScoreBarsComponent } from './score-bars.component';

describe('ScoreBarsComponent', () => {
  it('renders labels sorted by score descending, as percentages', () => {
    const fixture = TestBed.createComponent(ScoreBarsComponent);
    fixture.componentRef.setInput('scores', { low: 0.2, high: 0.8 });
    fixture.detectChanges();
    const labels = fixture.nativeElement.querySelectorAll('.lbl');
    expect(labels[0].textContent).toContain('high');
    expect(labels[1].textContent).toContain('low');
    expect(fixture.nativeElement.textContent).toContain('80%');
    expect(fixture.nativeElement.textContent).toContain('20%');
  });
});
