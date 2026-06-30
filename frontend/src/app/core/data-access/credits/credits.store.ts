import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiClient } from '../../http/api-client.service';
import { toErrorMessage } from '../../utils/error-message';
import { ConfigStore } from '../config/config.store';
import type { CreditEntry } from '../../http/api.types';

/**
 * Admin credit-history (ledger) state. Loads the append-only log of credit
 * movements — every spend (diagnose / nuclear) and every admin grant/adjust —
 * newest first, optionally filtered to one user. Admin-only on the server.
 */
@Injectable({ providedIn: 'root' })
export class CreditsStore {
  private readonly api = inject(ApiClient);
  private readonly config = inject(ConfigStore);

  private readonly _entries = signal<CreditEntry[]>([]);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly entries = this._entries.asReadonly();
  readonly isLoading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly isEmpty = computed(() => this._entries().length === 0);

  /** Load the ledger (all users, or just `username` when given). */
  async load(username?: string): Promise<void> {
    this._error.set(null);
    this._loading.set(true);
    try {
      const res = await this.api.creditLedger(this.config.apiBaseUrl(), username);
      this._entries.set(res.entries);
    } catch (err) {
      this._error.set(toErrorMessage(err));
    } finally {
      this._loading.set(false);
    }
  }
}
