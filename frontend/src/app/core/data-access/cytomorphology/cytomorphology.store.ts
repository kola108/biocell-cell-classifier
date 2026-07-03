import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiClient } from '../../http/api-client.service';
import { ConfigStore } from '../config/config.store';
import { toErrorMessage } from '../../utils/error-message';

/** A cytomorphology reference parameter with its reference image resolved to a displayable URL. */
export interface CytomorphologyParamView {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  /** Object URL for the reference image, or null if it couldn't be fetched. */
  url: string | null;
}

/**
 * Admin-only cytomorphology reference ("etalon") parameters — a name + one
 * example image each. The AI-analyze cytology agent (§4E) compares a probe's
 * images against every defined parameter. One signal store; components inject
 * it directly.
 */
@Injectable({ providedIn: 'root' })
export class CytomorphologyStore {
  private readonly api = inject(ApiClient);
  private readonly config = inject(ConfigStore);

  private readonly _params = signal<CytomorphologyParamView[]>([]);
  private readonly _loading = signal(false);
  private readonly _saving = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly params = this._params.asReadonly();
  readonly isLoading = this._loading.asReadonly();
  readonly isSaving = this._saving.asReadonly();
  readonly error = this._error.asReadonly();
  readonly count = computed(() => this._params().length);

  async load(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);
    try {
      const base = this.config.apiBaseUrl();
      const res = await this.api.listCytomorphologyParams(base);
      const out: CytomorphologyParamView[] = [];
      for (const p of res.params) {
        let url: string | null = null;
        try {
          url = URL.createObjectURL(await this.api.cytomorphologyParamImage(base, p.id));
        } catch {
          /* skip unreadable image */
        }
        out.push({ id: p.id, name: p.name, description: p.description, createdAt: p.createdAt, url });
      }
      this._params.set(out);
    } catch (err) {
      this._error.set(toErrorMessage(err));
    } finally {
      this._loading.set(false);
    }
  }

  async add(name: string, description: string, image: File): Promise<boolean> {
    this._saving.set(true);
    this._error.set(null);
    try {
      await this.api.addCytomorphologyParam(this.config.apiBaseUrl(), name, description, image);
      await this.load();
      return true;
    } catch (err) {
      this._error.set(toErrorMessage(err));
      return false;
    } finally {
      this._saving.set(false);
    }
  }

  /** Edit any subset of a saved parameter — omitted fields keep their current value. */
  async update(id: string, patch: { name?: string; description?: string; image?: File }): Promise<boolean> {
    this._saving.set(true);
    this._error.set(null);
    try {
      await this.api.updateCytomorphologyParam(this.config.apiBaseUrl(), id, patch);
      await this.load();
      return true;
    } catch (err) {
      this._error.set(toErrorMessage(err));
      return false;
    } finally {
      this._saving.set(false);
    }
  }

  async remove(id: string): Promise<void> {
    this._saving.set(true);
    this._error.set(null);
    try {
      await this.api.removeCytomorphologyParam(this.config.apiBaseUrl(), id);
      await this.load();
    } catch (err) {
      this._error.set(toErrorMessage(err));
    } finally {
      this._saving.set(false);
    }
  }
}
