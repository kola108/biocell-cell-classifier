import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AuthStore } from './auth.store';
import { ApiClient } from '../../http/api-client.service';

const ADMIN = { token: 'tok-admin', user: { username: 'mama', role: 'admin' as const, credits: 200 } };

let navigateSpy: ReturnType<typeof vi.fn>;

function setup(api: Partial<ApiClient>): AuthStore {
  navigateSpy = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: ApiClient, useValue: api },
      { provide: Router, useValue: { navigate: navigateSpy } },
    ],
  });
  return TestBed.inject(AuthStore);
}

describe('AuthStore', () => {
  beforeEach(() => localStorage.clear());

  it('starts signed out', () => {
    const store = setup({});
    expect(store.isAuthenticated()).toBe(false);
    expect(store.isAdmin()).toBe(false);
    expect(store.role()).toBeNull();
  });

  it('login sets user/token/role and persists', async () => {
    const store = setup({ login: () => Promise.resolve(ADMIN) });
    await store.login('mama', 'pw');
    expect(store.isAuthenticated()).toBe(true);
    expect(store.isAdmin()).toBe(true);
    expect(store.role()).toBe('admin');
    expect(store.token()).toBe('tok-admin');
    expect(localStorage.getItem('biocell.auth')).toContain('tok-admin');
  });

  it('exposes isAuthenticating while the request is in flight', async () => {
    let resolve!: (v: typeof ADMIN) => void;
    const store = setup({ login: () => new Promise((r) => (resolve = r)) });
    const pending = store.login('mama', 'pw');
    expect(store.isAuthenticating()).toBe(true);
    resolve(ADMIN);
    await pending;
    expect(store.isAuthenticating()).toBe(false);
  });

  it('login records an error on failure', async () => {
    const store = setup({ login: () => Promise.reject({ status: 401, error: { error: 'unauthorized', message: 'bad' } }) });
    await store.login('mama', 'wrong');
    expect(store.isAuthenticated()).toBe(false);
    expect(store.error()).toContain('bad');
  });

  it('logout clears state and storage', async () => {
    const store = setup({ login: () => Promise.resolve(ADMIN) });
    await store.login('mama', 'pw');
    store.logout();
    expect(store.isAuthenticated()).toBe(false);
    expect(localStorage.getItem('biocell.auth')).toBeNull();
  });

  it('restores a persisted session on construction', () => {
    localStorage.setItem('biocell.auth', JSON.stringify(ADMIN));
    const store = setup({});
    expect(store.isAuthenticated()).toBe(true);
    expect(store.user()?.username).toBe('mama');
  });

  it('sessionExpired signs out, sets a notice and redirects to login (no-op when already signed out)', async () => {
    const store = setup({ login: () => Promise.resolve(ADMIN) });
    await store.login('mama', 'pw');

    store.sessionExpired();
    expect(store.isAuthenticated()).toBe(false);
    expect(store.error()).toContain('expired');
    expect(navigateSpy).toHaveBeenCalledWith(['/login']);

    // Calling it again while signed out does nothing further.
    navigateSpy.mockClear();
    store.sessionExpired();
    expect(navigateSpy).not.toHaveBeenCalled();
  });
});
