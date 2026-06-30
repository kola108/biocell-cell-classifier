import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { CreditsContainer } from './credits.container';
import { CreditsStore } from '../../core/data-access/credits/credits.store';

describe('CreditsContainer', () => {
  it('loads the ledger on init and renders the history table', () => {
    const load = vi.fn(() => Promise.resolve());
    const store = {
      entries: signal([{ id: 'c1', at: '2026-06-26T12:00:00.000Z', username: 'user1', delta: -100, balanceAfter: 0, reason: 'diagnose', by: 'user1' }]),
      isLoading: signal(false),
      error: signal<string | null>(null),
      isEmpty: signal(false),
      load,
    };
    TestBed.configureTestingModule({ providers: [{ provide: CreditsStore, useValue: store }] });
    const fixture = TestBed.createComponent(CreditsContainer);
    fixture.detectChanges();
    expect(load).toHaveBeenCalled();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-credit-history')).toBeTruthy();
    expect(el.querySelectorAll('tbody tr').length).toBe(1);
  });
});
