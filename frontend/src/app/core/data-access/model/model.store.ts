import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiClient } from '../../http/api-client.service';
import { toErrorMessage } from '../../utils/error-message';
import { ConfigStore } from '../config/config.store';

type ModelStatus = 'idle' | 'loading' | 'ready' | 'error';

/** Model status (health) + save. Components inject this store directly. */
@Injectable({ providedIn: 'root' })
export class ModelStore {
  private readonly api = inject(ApiClient);
  private readonly config = inject(ConfigStore);

  private readonly _status = signal<ModelStatus>('idle');
  private readonly _modelLoaded = signal(false);
  private readonly _classes = signal<string[]>([]);
  private readonly _diagnosisLoaded = signal(false);
  private readonly _diagnosisClasses = signal<string[]>([]);
  private readonly _error = signal<string | null>(null);
  private readonly _saving = signal(false);
  private readonly _savedPath = signal<string | null>(null);

  readonly status = this._status.asReadonly();
  readonly modelLoaded = this._modelLoaded.asReadonly();
  readonly classes = this._classes.asReadonly();
  readonly diagnosisLoaded = this._diagnosisLoaded.asReadonly();
  readonly diagnosisClasses = this._diagnosisClasses.asReadonly();
  readonly error = this._error.asReadonly();
  readonly isSaving = this._saving.asReadonly();
  readonly savedPath = this._savedPath.asReadonly();
  readonly isLoadingStatus = computed(() => this._status() === 'loading');

  async refreshStatus(): Promise<void> {
    this._status.set('loading');
    this._error.set(null);
    try {
      const health = await this.api.health(this.config.apiBaseUrl());
      this._modelLoaded.set(health.modelLoaded);
      this._classes.set(health.classes);
      this._diagnosisLoaded.set(health.diagnosisLoaded ?? false);
      this._diagnosisClasses.set(health.diagnosisClasses ?? []);
      this._status.set('ready');
    } catch (err) {
      this._error.set(toErrorMessage(err));
      this._status.set('error');
    }
  }

  async save(): Promise<void> {
    this._saving.set(true);
    this._error.set(null);
    try {
      const res = await this.api.saveModel(this.config.apiBaseUrl());
      this._savedPath.set(res.path);
    } catch (err) {
      this._error.set(toErrorMessage(err));
    } finally {
      this._saving.set(false);
    }
  }
}
