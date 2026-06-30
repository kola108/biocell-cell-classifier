import { TestBed } from '@angular/core/testing';
import { SpinnerComponent } from './spinner.component';

describe('SpinnerComponent', () => {
  it('renders a status spinner with an accessible label, large variant optional', () => {
    const fixture = TestBed.createComponent(SpinnerComponent);
    fixture.componentRef.setInput('label', 'Analyzing');
    fixture.detectChanges();
    const span = fixture.nativeElement.querySelector('.spinner') as HTMLElement;
    expect(span.getAttribute('role')).toBe('status');
    expect(span.getAttribute('aria-label')).toBe('Analyzing');
    expect(span.classList.contains('spinner--lg')).toBe(false);

    fixture.componentRef.setInput('large', true);
    fixture.detectChanges();
    expect(span.classList.contains('spinner--lg')).toBe(true);
  });
});
