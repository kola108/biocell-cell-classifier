import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiClient } from '../../http/api-client.service';
import { toErrorMessage } from '../../utils/error-message';
import { ConfigStore } from '../config/config.store';
import { AuthStore } from '../auth/auth.store';
import type { ChatMessage, ConversationSummary } from '../../http/api.types';

/**
 * Admin ↔ user messaging (with image attachments) and diagnosis-permission
 * requests. A user only talks to the admin; the admin talks to many users, so
 * the admin selects a conversation (a `user`) while a user implicitly views
 * their own. Role comes from {@link AuthStore}; the container drives polling.
 */
@Injectable({ providedIn: 'root' })
export class CommunicationStore {
  private readonly api = inject(ApiClient);
  private readonly config = inject(ConfigStore);
  private readonly auth = inject(AuthStore);

  private readonly _conversations = signal<ConversationSummary[]>([]);
  /** Open conversation key (admin → a username; user → null = their own thread). */
  private readonly _activeUser = signal<string | null>(null);
  private readonly _messages = signal<ChatMessage[]>([]);
  /** messageId → object URL for fetched image attachments. */
  private readonly _attachments = signal<Record<string, string>>({});
  private readonly _loading = signal(false);
  private readonly _sending = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _notice = signal<string | null>(null);

  readonly conversations = this._conversations.asReadonly();
  readonly activeUser = this._activeUser.asReadonly();
  readonly messages = this._messages.asReadonly();
  readonly attachments = this._attachments.asReadonly();
  readonly isLoading = this._loading.asReadonly();
  readonly isSending = this._sending.asReadonly();
  readonly error = this._error.asReadonly();
  readonly notice = this._notice.asReadonly();

  /** Total pending permission requests across all conversations (admin badge). */
  readonly pendingRequests = computed(() => this._conversations().reduce((n, c) => n + c.pendingRequests, 0));

  private base(): string {
    return this.config.apiBaseUrl();
  }

  /** Admin: load the conversation overview. */
  async loadConversations(): Promise<void> {
    this._error.set(null);
    try {
      const res = await this.api.listConversations(this.base());
      this._conversations.set(res.conversations);
    } catch (err) {
      this._error.set(toErrorMessage(err));
    }
  }

  /** Open a conversation. Admin passes a username; a user passes null (their own). */
  async openConversation(user: string | null): Promise<void> {
    this._activeUser.set(user);
    this._notice.set(null);
    await this.loadMessages();
  }

  /** Reload the open thread (+ conversations for admins). Silent: no spinner (polling). */
  async refresh(): Promise<void> {
    if (this.auth.isAdmin()) {
      await this.loadConversations();
    }
    await this.loadMessages(true);
  }

  private async loadMessages(silent = false): Promise<void> {
    // Admin with no conversation selected → nothing to show yet.
    const target = this.auth.isAdmin() ? this._activeUser() : null;
    if (this.auth.isAdmin() && target === null) {
      this._messages.set([]);
      return;
    }
    if (!silent) {
      this._loading.set(true);
    }
    this._error.set(null);
    try {
      const res = await this.api.listMessages(this.base(), target ?? undefined);
      this._messages.set(res.messages);
      await this.loadAttachments(res.messages);
    } catch (err) {
      this._error.set(toErrorMessage(err));
    } finally {
      this._loading.set(false);
    }
  }

  /** Send a message (+ optional image) into the open conversation. */
  async sendMessage(body: string, image?: File): Promise<boolean> {
    const target = this.auth.isAdmin() ? this._activeUser() : null;
    if (this.auth.isAdmin() && target === null) {
      return false; // no conversation selected
    }
    this._sending.set(true);
    this._error.set(null);
    try {
      await this.api.sendMessage(this.base(), body, target ?? undefined, image);
      await this.loadMessages(true);
      if (this.auth.isAdmin()) {
        await this.loadConversations();
      }
      return true;
    } catch (err) {
      this._error.set(toErrorMessage(err));
      return false;
    } finally {
      this._sending.set(false);
    }
  }

  /** User asks the admin to allow diagnosis on a probe despite its verdict. */
  async requestPermission(testId: string): Promise<boolean> {
    this._error.set(null);
    this._notice.set(null);
    try {
      await this.api.requestPermission(this.base(), testId);
      this._notice.set('Request sent to the admin — diagnosis unlocks for this probe once it is approved.');
      return true;
    } catch (err) {
      this._error.set(toErrorMessage(err));
      return false;
    }
  }

  /** Admin approves/denies a permission request; approval unlocks the probe's diagnosis. */
  async resolveRequest(requestId: string, approve: boolean): Promise<void> {
    this._error.set(null);
    try {
      await this.api.resolveRequest(this.base(), requestId, approve);
      await this.loadMessages(true);
      await this.loadConversations();
    } catch (err) {
      this._error.set(toErrorMessage(err));
    }
  }

  /** Fetch image attachments we don't already hold, as object URLs. */
  private async loadAttachments(messages: ChatMessage[]): Promise<void> {
    for (const m of messages) {
      if (m.attachmentExt && !this._attachments()[m.id]) {
        try {
          const blob = await this.api.messageImage(this.base(), m.id);
          this._attachments.update((map) => ({ ...map, [m.id]: URL.createObjectURL(blob) }));
        } catch {
          /* skip an unreadable attachment */
        }
      }
    }
  }

  /** Revoke attachment URLs and reset the open thread (on leaving the tab). */
  clear(): void {
    for (const url of Object.values(this._attachments())) {
      URL.revokeObjectURL(url);
    }
    this._attachments.set({});
    this._messages.set([]);
    this._activeUser.set(null);
    this._notice.set(null);
    this._error.set(null);
  }
}
