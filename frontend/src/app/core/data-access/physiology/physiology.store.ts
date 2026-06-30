import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiClient } from '../../http/api-client.service';
import { ConfigStore } from '../config/config.store';
import { I18nStore } from '../../i18n/i18n.store';
import { toErrorMessage } from '../../utils/error-message';
import type { PhysiologyEdge } from '../../http/api.types';

/**
 * Admin-only global physiology dependencies (condition → condition weights) that
 * influence report classification. One signal store; components inject it directly.
 */
@Injectable({ providedIn: 'root' })
export class PhysiologyStore {
  private readonly api = inject(ApiClient);
  private readonly config = inject(ConfigStore);
  private readonly i18n = inject(I18nStore);

  private readonly _edges = signal<PhysiologyEdge[]>([]);
  private readonly _loading = signal(false);
  private readonly _saving = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _message = signal<string | null>(null);

  readonly edges = this._edges.asReadonly();
  readonly isLoading = this._loading.asReadonly();
  readonly isSaving = this._saving.asReadonly();
  readonly error = this._error.asReadonly();
  readonly message = this._message.asReadonly();
  readonly count = computed(() => this._edges().length);

  async load(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);
    try {
      const res = await this.api.getPhysiology(this.config.apiBaseUrl());
      this._edges.set(res.edges);
    } catch (err) {
      this._error.set(toErrorMessage(err));
    } finally {
      this._loading.set(false);
    }
  }

  async save(edges: PhysiologyEdge[]): Promise<boolean> {
    this._saving.set(true);
    this._error.set(null);
    this._message.set(null);
    try {
      const res = await this.api.savePhysiology(this.config.apiBaseUrl(), edges);
      this._edges.set(res.edges);
      this._message.set(this.i18n.translate('physio.saved'));
      return true;
    } catch (err) {
      this._error.set(toErrorMessage(err));
      return false;
    } finally {
      this._saving.set(false);
    }
  }
}
