import { TestBed } from '@angular/core/testing';
import { CytomorphologyStore } from './cytomorphology.store';
import { ApiClient } from '../../http/api-client.service';

const P = { id: 'p1', name: 'Oval nuclear form', description: 'Smooth, symmetric outline.', ext: 'png', createdAt: '2026-06-26T00:00:00.000Z' };

function setup(api: Partial<ApiClient>): CytomorphologyStore {
  TestBed.configureTestingModule({ providers: [{ provide: ApiClient, useValue: api }] });
  return TestBed.inject(CytomorphologyStore);
}

describe('CytomorphologyStore', () => {
  beforeEach(() => {
    (URL as any).createObjectURL = vi.fn(() => 'blob:x');
  });

  it('load sets params with resolved image urls', async () => {
    const store = setup({
      listCytomorphologyParams: () => Promise.resolve({ params: [P] }),
      cytomorphologyParamImage: () => Promise.resolve(new Blob(['x'])),
    });
    await store.load();
    expect(store.params().length).toBe(1);
    expect(store.params()[0]!.name).toBe('Oval nuclear form');
    expect(store.params()[0]!.description).toBe('Smooth, symmetric outline.');
    expect(store.params()[0]!.url).toMatch(/^blob:/);
    expect(store.count()).toBe(1);
  });

  it('load still lists a param when its image fetch fails (url null)', async () => {
    const store = setup({
      listCytomorphologyParams: () => Promise.resolve({ params: [P] }),
      cytomorphologyParamImage: () => Promise.reject({ status: 404 }),
    });
    await store.load();
    expect(store.params()[0]!.url).toBeNull();
  });

  it('load records an error', async () => {
    const store = setup({ listCytomorphologyParams: () => Promise.reject({ status: 500 }) });
    await store.load();
    expect(store.error()).toBeTruthy();
  });

  it('add reloads the list and returns true', async () => {
    const store = setup({
      addCytomorphologyParam: () => Promise.resolve({ param: P }),
      listCytomorphologyParams: () => Promise.resolve({ params: [P] }),
      cytomorphologyParamImage: () => Promise.resolve(new Blob(['x'])),
    });
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    expect(await store.add('Oval nuclear form', 'Smooth, symmetric outline.', file)).toBe(true);
    expect(store.params().length).toBe(1);
  });

  it('add returns false + records an error on failure', async () => {
    const store = setup({ addCytomorphologyParam: () => Promise.reject({ status: 400 }) });
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    expect(await store.add('x', '', file)).toBe(false);
    expect(store.error()).toBeTruthy();
  });

  it('update reloads the list and returns true', async () => {
    const renamed = { ...P, name: 'Round nuclear form' };
    const store = setup({
      updateCytomorphologyParam: () => Promise.resolve({ param: renamed }),
      listCytomorphologyParams: () => Promise.resolve({ params: [renamed] }),
      cytomorphologyParamImage: () => Promise.resolve(new Blob(['x'])),
    });
    expect(await store.update('p1', { name: 'Round nuclear form' })).toBe(true);
    expect(store.params()[0]!.name).toBe('Round nuclear form');
  });

  it('update returns false + records an error on failure', async () => {
    const store = setup({ updateCytomorphologyParam: () => Promise.reject({ status: 400 }) });
    expect(await store.update('p1', { name: 'x' })).toBe(false);
    expect(store.error()).toBeTruthy();
  });

  it('remove reloads the list', async () => {
    const store = setup({
      removeCytomorphologyParam: () => Promise.resolve({ ok: true }),
      listCytomorphologyParams: () => Promise.resolve({ params: [] }),
    });
    await store.remove('p1');
    expect(store.params()).toEqual([]);
  });

  it('remove records an error on failure', async () => {
    const store = setup({ removeCytomorphologyParam: () => Promise.reject({ status: 500 }) });
    await store.remove('p1');
    expect(store.error()).toBeTruthy();
  });
});
