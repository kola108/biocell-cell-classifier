import { TestBed } from '@angular/core/testing';
import { CreditsStore } from './credits.store';
import { ApiClient } from '../../http/api-client.service';
import type { CreditEntry } from '../../http/api.types';

const ENTRY: CreditEntry = { id: 'c1', at: '2026-06-26T12:00:00.000Z', username: 'user1', delta: -100, balanceAfter: 0, reason: 'diagnose', by: 'user1' };

function setup(api: Partial<ApiClient>): CreditsStore {
  TestBed.configureTestingModule({ providers: [{ provide: ApiClient, useValue: api }] });
  return TestBed.inject(CreditsStore);
}

describe('CreditsStore', () => {
  it('load populates entries (no filter)', async () => {
    const creditLedger = vi.fn(() => Promise.resolve({ entries: [ENTRY] }));
    const store = setup({ creditLedger });
    await store.load();
    expect(store.entries()).toEqual([ENTRY]);
    expect(store.isEmpty()).toBe(false);
    expect(store.isLoading()).toBe(false);
    expect(creditLedger).toHaveBeenCalledWith(expect.any(String), undefined);
  });

  it('load passes a username filter', async () => {
    const creditLedger = vi.fn(() => Promise.resolve({ entries: [] }));
    const store = setup({ creditLedger });
    await store.load('user1');
    expect(creditLedger).toHaveBeenCalledWith(expect.any(String), 'user1');
    expect(store.isEmpty()).toBe(true);
  });

  it('load records an error on failure', async () => {
    const store = setup({ creditLedger: () => Promise.reject({ error: { message: 'boom' } }) });
    await store.load();
    expect(store.error()).toContain('boom');
  });
});
