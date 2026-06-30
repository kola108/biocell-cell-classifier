import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { CreditHistoryComponent } from './credit-history.component';
import type { CreditEntry } from '../../../core/http/api.types';

const E = (over: Partial<CreditEntry> = {}): CreditEntry => ({
  id: 'c1',
  at: '2026-06-26T12:30:00.000Z',
  username: 'user1',
  delta: -100,
  balanceAfter: 0,
  reason: 'diagnose',
  by: 'user1',
  ...over,
});

function render(entries: CreditEntry[]): ComponentFixture<CreditHistoryComponent> {
  const fixture = TestBed.createComponent(CreditHistoryComponent);
  fixture.componentRef.setInput('entries', entries);
  fixture.detectChanges();
  return fixture;
}

describe('CreditHistoryComponent', () => {
  it('shows an empty hint when there are no entries', () => {
    const el = render([]).nativeElement as HTMLElement;
    expect(el.querySelector('.credits-table')).toBeNull();
    expect(el.querySelector('.hint')).toBeTruthy();
  });

  it('renders a row per entry with a signed, colour-coded change', () => {
    const fixture = render([E({ delta: -100 }), E({ id: 'c2', delta: 500, reason: 'admin_adjust', by: 'mama' })]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('tbody tr').length).toBe(2);
    const inst = fixture.componentInstance as any;
    expect(inst.when('2026-06-26T12:30:00.000Z')).toBe('2026-06-26 12:30');
    expect(inst.signed(-100)).toBe('-100');
    expect(inst.signed(500)).toBe('+500');
    expect(el.querySelector('.credits-neg')?.textContent).toContain('-100');
    expect(el.querySelector('.credits-pos')?.textContent).toContain('+500');
  });
});
