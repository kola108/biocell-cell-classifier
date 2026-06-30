import { TestBed } from '@angular/core/testing';
import { UsersStore } from './users.store';
import { ApiClient } from '../../http/api-client.service';
import type { AdminUser } from '../../http/api.types';

const LIST: AdminUser[] = [{ username: 'mama', role: 'admin', credits: 0 }];

function setup(api: Partial<ApiClient>): UsersStore {
  TestBed.configureTestingModule({ providers: [{ provide: ApiClient, useValue: api }] });
  return TestBed.inject(UsersStore);
}

describe('UsersStore', () => {
  it('load populates users', async () => {
    const store = setup({ listUsers: () => Promise.resolve({ users: LIST }) });
    await store.load();
    expect(store.users().length).toBe(1);
    expect(store.isLoading()).toBe(false);
  });

  it('load records an error', async () => {
    const store = setup({ listUsers: () => Promise.reject({ status: 0 }) });
    await store.load();
    expect(store.error()).toBeTruthy();
  });

  it('create posts then reloads', async () => {
    const createUser = vi.fn(() => Promise.resolve({ user: { username: 'bob', role: 'user' as const, credits: 200 } }));
    const store = setup({ createUser, listUsers: () => Promise.resolve({ users: LIST }) });
    expect(await store.create('bob', 'secret', 'user')).toBe(true);
    expect(createUser).toHaveBeenCalled();
  });

  it('create returns false and sets error on failure', async () => {
    const store = setup({ createUser: () => Promise.reject({ status: 409, error: { error: 'conflict', message: 'exists' } }) });
    expect(await store.create('bob', 'secret', 'user')).toBe(false);
    expect(store.error()).toBeTruthy();
  });

  it('update patches then reloads', async () => {
    const updateUser = vi.fn(() => Promise.resolve({ user: { username: 'u', role: 'admin' as const, credits: 0 } }));
    const store = setup({ updateUser, listUsers: () => Promise.resolve({ users: LIST }) });
    expect(await store.update('u', { role: 'admin' })).toBe(true);
    expect(updateUser).toHaveBeenCalledWith(expect.any(String), 'u', { role: 'admin' });
  });

  it('remove deletes and drops from state', async () => {
    const store = setup({
      listUsers: () => Promise.resolve({ users: [{ username: 'a', role: 'user', credits: 0 }, { username: 'b', role: 'user', credits: 0 }] }),
      deleteUser: () => Promise.resolve({ ok: true }),
    });
    await store.load();
    await store.remove('a');
    expect(store.users().map((u) => u.username)).toEqual(['b']);
  });
});
