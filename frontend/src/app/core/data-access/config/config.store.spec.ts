import { TestBed } from '@angular/core/testing';
import { ConfigStore } from './config.store';

describe('ConfigStore', () => {
  beforeEach(() => TestBed.configureTestingModule({}));

  it('exposes a default base URL ending in /v1 and is configured', () => {
    const store = TestBed.inject(ConfigStore);
    expect(store.apiBaseUrl().endsWith('/v1')).toBe(true);
    expect(store.isConfigured()).toBe(true);
  });

  it('updates the base URL', () => {
    const store = TestBed.inject(ConfigStore);
    store.setBaseUrl('http://example/v1');
    expect(store.apiBaseUrl()).toBe('http://example/v1');
  });

  it('is not configured when the URL is blank', () => {
    const store = TestBed.inject(ConfigStore);
    store.setBaseUrl('   ');
    expect(store.isConfigured()).toBe(false);
  });
});
