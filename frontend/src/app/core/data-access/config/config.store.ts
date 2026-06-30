import { Injectable, computed, signal } from '@angular/core';

/**
 * Default API base URL:
 * - Angular dev server (port 4200) → the API on the same host, port 3000.
 * - Anything else (app served by the API itself, incl. behind an HTTPS tunnel)
 *   → same origin, so it works locally and publicly with no setup.
 */
function defaultApiBaseUrl(): string {
  if (typeof window === 'undefined' || !window.location) {
    return 'http://localhost:3000/v1';
  }
  const { hostname, port, origin } = window.location;
  if (port === '4200') {
    return `http://${hostname}:3000/v1`;
  }
  return `${origin}/v1`;
}

/** Connection settings (the API base URL). Components inject this store directly. */
@Injectable({ providedIn: 'root' })
export class ConfigStore {
  private readonly _apiBaseUrl = signal(defaultApiBaseUrl());

  readonly apiBaseUrl = this._apiBaseUrl.asReadonly();
  readonly isConfigured = computed(() => this._apiBaseUrl().trim().length > 0);

  setBaseUrl(url: string): void {
    this._apiBaseUrl.set(url);
  }
}
