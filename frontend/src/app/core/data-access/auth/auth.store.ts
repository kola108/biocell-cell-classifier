import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiClient } from '../../http/api-client.service';
import { toErrorMessage } from '../../utils/error-message';
import { ConfigStore } from '../config/config.store';
import { I18nStore } from '../../i18n/i18n.store';
import type { AuthUser, Role } from '../../http/api.types';

type AuthStatus = 'idle' | 'authenticating' | 'error';
const STORAGE_KEY = 'biocell.auth';

/** Authentication state + actions. Components inject this store directly. */
@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly api = inject(ApiClient);
  private readonly config = inject(ConfigStore);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nStore);

  private readonly _user = signal<AuthUser | null>(null);
  private readonly _token = signal<string | null>(null);
  private readonly _status = signal<AuthStatus>('idle');
  private readonly _error = signal<string | null>(null);

  readonly user = this._user.asReadonly();
  readonly token = this._token.asReadonly();
  readonly error = this._error.asReadonly();
  readonly role = computed<Role | null>(() => this._user()?.role ?? null);
  readonly credits = computed<number>(() => this._user()?.credits ?? 0);
  readonly isAuthenticated = computed(() => this._token() !== null);
  readonly isAdmin = computed(() => this._user()?.role === 'admin');
  readonly isAuthenticating = computed(() => this._status() === 'authenticating');

  constructor() {
    this.restore();
    void this.refresh();
  }

  /** Re-fetch the current user (e.g. to pick up admin credit changes). No-op if signed out. */
  async refresh(): Promise<void> {
    if (this._token() === null) {
      return;
    }
    try {
      const res = await this.api.me(this.config.apiBaseUrl());
      this._user.set(res.user);
      this.persist(this._token()!, res.user);
    } catch {
      /* keep the restored/cached user on failure */
    }
  }

  async login(username: string, password: string): Promise<void> {
    this._status.set('authenticating');
    this._error.set(null);
    try {
      const res = await this.api.login(this.config.apiBaseUrl(), username, password);
      this._token.set(res.token);
      this._user.set(res.user);
      this._status.set('idle');
      this.persist(res.token, res.user);
    } catch (err) {
      this._error.set(toErrorMessage(err));
      this._status.set('error');
    }
  }

  logout(): void {
    this._user.set(null);
    this._token.set(null);
    this._status.set('idle');
    this._error.set(null);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore storage errors */
    }
  }

  /**
   * An authenticated request came back 401 — the token expired or was revoked.
   * Sign out, bounce to the login screen, and explain why (instead of leaving
   * the user stuck on a page where every call fails with "invalid token").
   */
  sessionExpired(): void {
    if (this._token() === null) {
      return; // already signed out; nothing to do
    }
    this.logout();
    this._error.set(this.i18n.translate('auth.sessionExpired'));
    void this.router.navigate(['/login']);
  }

  private persist(token: string, user: AuthUser): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ token, user }));
    } catch {
      /* ignore storage errors */
    }
  }

  private restore(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) {
        return;
      }
      const parsed = JSON.parse(raw) as { token?: string; user?: AuthUser };
      if (parsed.token !== undefined && parsed.user !== undefined) {
        this._token.set(parsed.token);
        this._user.set(parsed.user);
      }
    } catch {
      /* ignore parse/storage errors */
    }
  }
}
