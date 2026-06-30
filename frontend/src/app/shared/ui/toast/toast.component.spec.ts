import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { ToastComponent } from './toast.component';

function render(message: string | null, duration = 4000): ComponentFixture<ToastComponent> {
  const fixture = TestBed.createComponent(ToastComponent);
  fixture.componentRef.setInput('message', message);
  fixture.componentRef.setInput('duration', duration);
  fixture.detectChanges();
  return fixture;
}

describe('ToastComponent', () => {
  it('renders nothing when there is no message', () => {
    const fixture = render(null);
    expect((fixture.nativeElement as HTMLElement).querySelector('.toast')).toBeNull();
  });

  it('shows the message and dismisses on click', () => {
    const fixture = render('Model taught');
    let dismissed = 0;
    fixture.componentInstance.dismissed.subscribe(() => (dismissed += 1));
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.toast')?.textContent).toContain('Model taught');
    (el.querySelector('.toast__close') as HTMLButtonElement).click();
    expect(dismissed).toBe(1);
  });

  it('auto-dismisses after the duration', () => {
    vi.useFakeTimers();
    try {
      const fixture = render('Saved', 1000);
      let dismissed = 0;
      fixture.componentInstance.dismissed.subscribe(() => (dismissed += 1));
      vi.advanceTimersByTime(1000);
      expect(dismissed).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
