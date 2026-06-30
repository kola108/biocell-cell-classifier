import { TestBed } from '@angular/core/testing';
import { PhysiologyStore } from './physiology.store';
import { ApiClient } from '../../http/api-client.service';

const E = [{ from: 'Liver diseases', to: 'Pancreatic diseases', weight: 0.5 }];

function setup(api: Partial<ApiClient>): PhysiologyStore {
  TestBed.configureTestingModule({ providers: [{ provide: ApiClient, useValue: api }] });
  return TestBed.inject(PhysiologyStore);
}

describe('PhysiologyStore', () => {
  it('load sets edges', async () => {
    const store = setup({ getPhysiology: () => Promise.resolve({ edges: E }) });
    await store.load();
    expect(store.edges()).toEqual(E);
    expect(store.count()).toBe(1);
  });

  it('load records an error', async () => {
    const store = setup({ getPhysiology: () => Promise.reject({ status: 500 }) });
    await store.load();
    expect(store.error()).toBeTruthy();
  });

  it('save updates edges + message, returns true', async () => {
    const store = setup({ savePhysiology: () => Promise.resolve({ edges: E }) });
    expect(await store.save(E)).toBe(true);
    expect(store.edges()).toEqual(E);
    expect(store.message()).toBeTruthy();
  });

  it('save returns false + records an error on failure', async () => {
    const store = setup({ savePhysiology: () => Promise.reject({ status: 400 }) });
    expect(await store.save(E)).toBe(false);
    expect(store.error()).toBeTruthy();
  });
});
