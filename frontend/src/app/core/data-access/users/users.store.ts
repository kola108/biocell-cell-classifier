import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiClient } from '../../http/api-client.service';
import { toErrorMessage } from '../../utils/error-message';
import { ConfigStore } from '../config/config.store';
import type { AdminUser, Role } from '../../http/api.types';

type Status = 'idle' | 'loading' | 'error';

/** Admin user administration: list, create, update, delete. */
@Injectable({ providedIn: 'root' })
export class UsersStore {
  private readonly api = inject(ApiClient);
  private readonly config = inject(ConfigStore);

  private readonly _users = signal<AdminUser[]>([]);
  private readonly _status = signal<Status>('idle');
  private readonly _error = signal<string | null>(null);
  private readonly _saving = signal(false);

  readonly users = this._users.asReadonly();
  readonly error = this._error.asReadonly();
  readonly isSaving = this._saving.asReadonly();
  readonly isLoading = computed(() => this._status() === 'loading');

  async load(): Promise<void> {
    this._status.set('loading');
    this._error.set(null);
    try {
      const res = await this.api.listUsers(this.config.apiBaseUrl());
      this._users.set(res.users);
      this._status.set('idle');
    } catch (err) {
      this._error.set(toErrorMessage(err));
      this._status.set('error');
    }
  }

  async create(username: string, password: string, role: Role): Promise<boolean> {
    return this.saving(async () => {
      await this.api.createUser(this.config.apiBaseUrl(), username.trim(), password, role);
      await this.load();
    });
  }

  async update(username: string, patch: { password?: string; role?: Role; credits?: number }): Promise<boolean> {
    return this.saving(async () => {
      await this.api.updateUser(this.config.apiBaseUrl(), username, patch);
      await this.load();
    });
  }

  async remove(username: string): Promise<void> {
    this._error.set(null);
    try {
      await this.api.deleteUser(this.config.apiBaseUrl(), username);
      this._users.update((list) => list.filter((u) => u.username !== username));
    } catch (err) {
      this._error.set(toErrorMessage(err));
    }
  }

  private async saving(action: () => Promise<void>): Promise<boolean> {
    this._saving.set(true);
    this._error.set(null);
    try {
      await action();
      return true;
    } catch (err) {
      this._error.set(toErrorMessage(err));
      return false;
    } finally {
      this._saving.set(false);
    }
  }
}
