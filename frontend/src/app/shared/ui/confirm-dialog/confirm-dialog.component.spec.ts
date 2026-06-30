import { TestBed } from '@angular/core/testing';
import { ConfirmDialogComponent } from './confirm-dialog.component';

describe('ConfirmDialogComponent', () => {
  it('shows the message + label and emits confirmed / cancelled', () => {
    const fixture = TestBed.createComponent(ConfirmDialogComponent);
    fixture.componentRef.setInput('message', 'Delete this?');
    fixture.componentRef.setInput('confirmLabel', 'Delete');
    fixture.componentRef.setInput('danger', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.confirm-message')?.textContent).toContain('Delete this?');

    const buttons = el.querySelectorAll('button');
    expect(buttons[0].textContent?.trim()).toBe('Delete');
    expect(buttons[0].classList.contains('btn-danger')).toBe(true);

    let confirmed = false;
    let cancelled = false;
    fixture.componentInstance.confirmed.subscribe(() => (confirmed = true));
    fixture.componentInstance.cancelled.subscribe(() => (cancelled = true));
    (buttons[0] as HTMLButtonElement).click();
    (buttons[1] as HTMLButtonElement).click();
    expect(confirmed).toBe(true);
    expect(cancelled).toBe(true);
  });
});
