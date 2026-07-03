import { TestBed } from '@angular/core/testing';
import { ModelStore } from './model.store';
import { ApiClient } from '../../http/api-client.service';

function setup(api: Partial<ApiClient>): ModelStore {
  TestBed.configureTestingModule({ providers: [{ provide: ApiClient, useValue: api }] });
  return TestBed.inject(ModelStore);
}

describe('ModelStore', () => {
  it('refreshStatus populates both models’ status', async () => {
    const store = setup({
      health: () =>
        Promise.resolve({
          ok: true,
          modelLoaded: true,
          classes: ['a', 'b'],
          diagnosisLoaded: true,
          diagnosisClasses: ['Healthy'],
          nuclearLoaded: false,
          nuclearClasses: [],
          aiObservationsAvailable: false,
        }),
    });
    await store.refreshStatus();
    expect(store.modelLoaded()).toBe(true);
    expect(store.classes()).toEqual(['a', 'b']);
    expect(store.diagnosisLoaded()).toBe(true);
    expect(store.diagnosisClasses()).toEqual(['Healthy']);
    expect(store.status()).toBe('ready');
    expect(store.isLoadingStatus()).toBe(false);
  });

  it('refreshStatus records an error on failure', async () => {
    const store = setup({ health: () => Promise.reject({ status: 0 }) });
    await store.refreshStatus();
    expect(store.status()).toBe('error');
    expect(store.error()).toBeTruthy();
  });

  it('save stores the path and clears saving', async () => {
    const store = setup({ saveModel: () => Promise.resolve({ ok: true, path: '/m.json' }) });
    await store.save();
    expect(store.savedPath()).toBe('/m.json');
    expect(store.isSaving()).toBe(false);
  });

  it('save records an error on failure', async () => {
    const store = setup({ saveModel: () => Promise.reject({ status: 403, message: 'no' }) });
    await store.save();
    expect(store.error()).toBeTruthy();
    expect(store.isSaving()).toBe(false);
  });
});
