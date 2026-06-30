import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

/** A chat message is either free text or a (resolvable) permission request. */
export type MessageKind = 'text' | 'request';
export type RequestStatus = 'pending' | 'approved' | 'denied';

/**
 * One message in a conversation. A conversation is always between the admin and
 * a single non-admin user, so `user` (the non-admin participant) is the
 * conversation key — both sides' messages share it.
 */
export interface ChatMessage {
  id: string;
  /** Conversation key: the non-admin participant's username. */
  user: string;
  /** Username of whoever wrote the message. */
  sender: string;
  senderRole: 'admin' | 'user';
  body: string;
  kind: MessageKind;
  /** File extension of an attached image, or null. Bytes live on disk by id. */
  attachmentExt: string | null;
  // Permission-request fields (kind === 'request'): asks the admin to allow
  // diagnosis on a probe whose images aren't all verified good.
  testId: string | null;
  testTitle: string | null;
  requestStatus: RequestStatus | null;
  createdAt: string;
  resolvedAt: string | null;
}

/** Admin overview: one row per user who has any messages. */
export interface ConversationSummary {
  user: string;
  lastBody: string;
  lastAt: string;
  count: number;
  /** Permission requests still awaiting an admin decision. */
  pendingRequests: number;
}

export interface SendMessageInput {
  user: string;
  sender: string;
  senderRole: 'admin' | 'user';
  body: string;
  attachment?: { data: Buffer; ext: string } | null;
}

export interface CreateRequestInput {
  user: string;
  testId: string;
  testTitle: string;
  body: string;
}

/**
 * Admin↔user messaging with image attachments and diagnosis-permission requests.
 * A user only ever talks to the admin; the admin talks to many users. Access
 * control (who may read/write which conversation) is enforced in the routes.
 */
export interface CommunicationService {
  /** A conversation's messages, oldest first. */
  list(user: string): Promise<ChatMessage[]>;
  /** Admin overview of all conversations, most-recently-active first. */
  conversations(): Promise<ConversationSummary[]>;
  send(input: SendMessageInput): Promise<ChatMessage>;
  createRequest(input: CreateRequestInput): Promise<ChatMessage>;
  getRequest(requestId: string): Promise<ChatMessage | null>;
  /** Approve/deny a pending request; no-op return if already resolved/missing. */
  resolveRequest(requestId: string, approve: boolean): Promise<ChatMessage | null>;
  getAttachment(messageId: string): Promise<{ ext: string; data: Buffer } | null>;
}

/**
 * File-backed messaging: metadata in messages.jsonl, attachment bytes under
 * attachments/<messageId>.<ext>. Mutating ops are serialized (one at a time)
 * and writes retry on transient Windows file locks (EBUSY/EPERM), mirroring
 * the album service.
 */
export class FileCommunicationService implements CommunicationService {
  private mutations: Promise<unknown> = Promise.resolve();

  constructor(private readonly dir: string) {}

  private get indexFile(): string {
    return join(this.dir, 'messages.jsonl');
  }

  private attachmentPath(messageId: string, ext: string): string {
    return join(this.dir, 'attachments', `${messageId}.${ext}`);
  }

  async list(user: string): Promise<ChatMessage[]> {
    return (await this.readIndex())
      .filter((m) => m.user === user)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async conversations(): Promise<ConversationSummary[]> {
    const byUser = new Map<string, ChatMessage[]>();
    for (const m of await this.readIndex()) {
      const list = byUser.get(m.user) ?? [];
      list.push(m);
      byUser.set(m.user, list);
    }
    const summaries: ConversationSummary[] = [];
    for (const [user, msgs] of byUser) {
      msgs.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const last = msgs[msgs.length - 1]!;
      summaries.push({
        user,
        lastBody: last.kind === 'request' ? '🔓 Permission request' : last.attachmentExt && !last.body ? '📷 Image' : last.body,
        lastAt: last.createdAt,
        count: msgs.length,
        pendingRequests: msgs.filter((m) => m.kind === 'request' && m.requestStatus === 'pending').length,
      });
    }
    return summaries.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  }

  send(input: SendMessageInput): Promise<ChatMessage> {
    return this.enqueue(async () => {
      const id = randomUUID();
      let attachmentExt: string | null = null;
      if (input.attachment) {
        attachmentExt = input.attachment.ext;
        await mkdir(join(this.dir, 'attachments'), { recursive: true });
        await this.writeFileSafe(this.attachmentPath(id, attachmentExt), input.attachment.data);
      }
      const message: ChatMessage = {
        id,
        user: input.user,
        sender: input.sender,
        senderRole: input.senderRole,
        body: input.body,
        kind: 'text',
        attachmentExt,
        testId: null,
        testTitle: null,
        requestStatus: null,
        createdAt: new Date().toISOString(),
        resolvedAt: null,
      };
      const all = await this.readIndex();
      all.push(message);
      await this.rewrite(all);
      return message;
    });
  }

  createRequest(input: CreateRequestInput): Promise<ChatMessage> {
    return this.enqueue(async () => {
      const message: ChatMessage = {
        id: randomUUID(),
        user: input.user,
        sender: input.user,
        senderRole: 'user',
        body: input.body,
        kind: 'request',
        attachmentExt: null,
        testId: input.testId,
        testTitle: input.testTitle,
        requestStatus: 'pending',
        createdAt: new Date().toISOString(),
        resolvedAt: null,
      };
      const all = await this.readIndex();
      all.push(message);
      await this.rewrite(all);
      return message;
    });
  }

  async getRequest(requestId: string): Promise<ChatMessage | null> {
    return (await this.readIndex()).find((m) => m.id === requestId && m.kind === 'request') ?? null;
  }

  resolveRequest(requestId: string, approve: boolean): Promise<ChatMessage | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((m) => m.id === requestId && m.kind === 'request');
      if (index < 0) {
        return null;
      }
      const message = all[index]!;
      if (message.requestStatus === 'pending') {
        message.requestStatus = approve ? 'approved' : 'denied';
        message.resolvedAt = new Date().toISOString();
        all[index] = message;
        await this.rewrite(all);
      }
      return message;
    });
  }

  async getAttachment(messageId: string): Promise<{ ext: string; data: Buffer } | null> {
    const message = (await this.readIndex()).find((m) => m.id === messageId);
    if (!message || !message.attachmentExt) {
      return null;
    }
    try {
      const data = await readFile(this.attachmentPath(messageId, message.attachmentExt));
      return { ext: message.attachmentExt, data };
    } catch {
      return null;
    }
  }

  private async readIndex(): Promise<ChatMessage[]> {
    try {
      const raw = await readFile(this.indexFile, 'utf8');
      return raw
        .split('\n')
        .filter((l) => l.trim().length > 0)
        .map((l) => JSON.parse(l) as ChatMessage);
    } catch {
      return [];
    }
  }

  private async rewrite(messages: ChatMessage[]): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    await this.writeFileSafe(this.indexFile, messages.map((m) => JSON.stringify(m)).join('\n') + (messages.length ? '\n' : ''));
  }

  /** Write a file, retrying briefly on transient Windows locks (EBUSY/EPERM). */
  private async writeFileSafe(path: string, data: string | Buffer): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      try {
        await writeFile(path, data);
        return;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if ((code === 'EBUSY' || code === 'EPERM') && attempt < 6) {
          await new Promise((resolve) => setTimeout(resolve, 40 * (attempt + 1)));
          continue;
        }
        throw err;
      }
    }
  }

  /** Run mutating ops one at a time (queued), regardless of prior success/failure. */
  private enqueue<T>(op: () => Promise<T>): Promise<T> {
    const result = this.mutations.then(op, op);
    this.mutations = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}
