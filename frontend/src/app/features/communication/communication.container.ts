import { ChangeDetectionStrategy, Component, computed, inject, output, signal, type OnDestroy, type OnInit } from '@angular/core';
import { CommunicationStore } from '../../core/data-access/communication/communication.store';
import { AuthStore } from '../../core/data-access/auth/auth.store';
import { SpinnerComponent } from '../../shared/ui/spinner/spinner.component';
import { ImageViewerComponent } from '../../shared/ui/image-viewer/image-viewer.component';
import type { ChatMessage } from '../../core/http/api.types';
import { COMMUNICATION_POLL_MS } from '../../shared/constants/app.constants';

/**
 * Communication tab: admin ↔ user chat with image attachments and diagnosis-
 * permission requests. A user sees only their thread with the admin; the admin
 * picks a conversation from the list. Polls so new messages appear live.
 */
@Component({
  selector: 'app-communication-container',
  imports: [SpinnerComponent, ImageViewerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './communication.container.html',
})
export class CommunicationContainer implements OnInit, OnDestroy {
  protected readonly comm = inject(CommunicationStore);
  protected readonly auth = inject(AuthStore);

  /** Asks the host to jump to a probe's editor (so the admin can inspect its images). */
  readonly openProbe = output<string>();

  protected readonly draft = signal('');
  protected readonly attachment = signal<File | null>(null);
  protected readonly attachmentName = computed(() => this.attachment()?.name ?? '');
  /** Object URL of the attachment currently open in the zoom viewer. */
  protected readonly viewing = signal<string | null>(null);

  private pollTimer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    if (this.auth.isAdmin()) {
      void this.comm.loadConversations();
    } else {
      void this.comm.openConversation(null);
    }
    this.pollTimer = setInterval(() => void this.comm.refresh(), COMMUNICATION_POLL_MS);
  }

  ngOnDestroy(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
    }
    this.comm.clear();
  }

  protected open(user: string): void {
    void this.comm.openConversation(user);
  }

  protected onDraft(event: Event): void {
    this.draft.set((event.target as HTMLTextAreaElement).value);
  }

  protected onFile(event: Event): void {
    this.attachment.set((event.target as HTMLInputElement).files?.[0] ?? null);
  }

  protected async send(): Promise<void> {
    const body = this.draft().trim();
    const file = this.attachment();
    if (!body && !file) {
      return;
    }
    const ok = await this.comm.sendMessage(body, file ?? undefined);
    if (ok) {
      this.draft.set('');
      this.attachment.set(null);
    }
  }

  protected approve(requestId: string): void {
    void this.comm.resolveRequest(requestId, true);
  }

  protected deny(requestId: string): void {
    void this.comm.resolveRequest(requestId, false);
  }

  protected viewProbe(m: ChatMessage): void {
    if (m.testId) {
      this.openProbe.emit(m.testId);
    }
  }

  /** A message is "mine" (right-aligned) when its sender shares my role. */
  protected mine(m: ChatMessage): boolean {
    return this.auth.isAdmin() ? m.senderRole === 'admin' : m.senderRole === 'user';
  }

  protected attachmentUrl(messageId: string): string | null {
    return this.comm.attachments()[messageId] ?? null;
  }

  protected at(m: ChatMessage): string {
    return `${m.createdAt.slice(0, 10)} ${m.createdAt.slice(11, 16)}`;
  }
}
