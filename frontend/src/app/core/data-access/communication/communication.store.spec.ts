import { TestBed } from '@angular/core/testing';
import { CommunicationStore } from './communication.store';
import { ApiClient } from '../../http/api-client.service';
import { AuthStore } from '../auth/auth.store';
import type { ChatMessage, ConversationSummary } from '../../http/api.types';

const msg = (over: Partial<ChatMessage> = {}): ChatMessage => ({
  id: 'm1',
  user: 'user1',
  sender: 'user1',
  senderRole: 'user',
  body: 'hi',
  kind: 'text',
  attachmentExt: null,
  testId: null,
  testTitle: null,
  requestStatus: null,
  createdAt: '2026-06-22T10:00:00.000Z',
  resolvedAt: null,
  ...over,
});

const convo = (over: Partial<ConversationSummary> = {}): ConversationSummary => ({
  user: 'user1',
  lastBody: 'hi',
  lastAt: '2026-06-22T10:00:00.000Z',
  count: 1,
  pendingRequests: 0,
  ...over,
});

function setup(api: Partial<ApiClient>, isAdmin = false): CommunicationStore {
  TestBed.configureTestingModule({
    providers: [
      { provide: ApiClient, useValue: api },
      { provide: AuthStore, useValue: { isAdmin: () => isAdmin } },
    ],
  });
  return TestBed.inject(CommunicationStore);
}

describe('CommunicationStore', () => {
  beforeEach(() => {
    (URL as any).createObjectURL = vi.fn(() => 'blob:x');
    (URL as any).revokeObjectURL = vi.fn();
  });

  it('admin loadConversations populates the list and sums pending requests', async () => {
    const store = setup(
      { listConversations: () => Promise.resolve({ conversations: [convo({ pendingRequests: 2 }), convo({ user: 'user2', pendingRequests: 1 })] }) },
      true,
    );
    await store.loadConversations();
    expect(store.conversations().length).toBe(2);
    expect(store.pendingRequests()).toBe(3);
  });

  it('loadConversations records an error on failure', async () => {
    const store = setup({ listConversations: () => Promise.reject({ status: 0 }) }, true);
    await store.loadConversations();
    expect(store.error()).toBeTruthy();
  });

  it('admin openConversation loads the thread for that user and fetches image attachments', async () => {
    const listMessages = vi.fn(() => Promise.resolve({ messages: [msg(), msg({ id: 'm2', attachmentExt: 'png' })] }));
    const messageImage = vi.fn(() => Promise.resolve(new Blob(['x'])));
    const store = setup({ listMessages, messageImage }, true);
    await store.openConversation('user1');
    expect(listMessages).toHaveBeenCalledWith(expect.any(String), 'user1');
    expect(store.messages().length).toBe(2);
    expect(store.attachments()['m2']).toBe('blob:x');
    expect(messageImage).toHaveBeenCalledTimes(1); // only the message with an attachment
  });

  it('a user opens their own thread (no target user)', async () => {
    const listMessages = vi.fn(() => Promise.resolve({ messages: [msg()] }));
    const store = setup({ listMessages }, false);
    await store.openConversation(null);
    expect(listMessages).toHaveBeenCalledWith(expect.any(String), undefined);
    expect(store.messages().length).toBe(1);
  });

  it('openConversation records an error and clears loading on failure', async () => {
    const store = setup({ listMessages: () => Promise.reject({ status: 0 }) }, false);
    await store.openConversation(null);
    expect(store.error()).toBeTruthy();
    expect(store.isLoading()).toBe(false);
  });

  it('admin refresh with no conversation selected reloads conversations but not messages', async () => {
    const listMessages = vi.fn();
    const store = setup({ listConversations: () => Promise.resolve({ conversations: [] }), listMessages }, true);
    await store.refresh();
    expect(listMessages).not.toHaveBeenCalled();
    expect(store.messages()).toEqual([]);
  });

  it('user refresh reloads their own thread (skips the admin overview)', async () => {
    const listMessages = vi.fn(() => Promise.resolve({ messages: [msg()] }));
    const listConversations = vi.fn();
    const store = setup({ listMessages, listConversations }, false);
    await store.refresh();
    expect(listMessages).toHaveBeenCalledWith(expect.any(String), undefined);
    expect(listConversations).not.toHaveBeenCalled();
  });

  it('admin sendMessage posts to the active conversation and refreshes the overview', async () => {
    const sendMessage = vi.fn(() => Promise.resolve({ message: msg() }));
    const listMessages = vi.fn(() => Promise.resolve({ messages: [msg()] }));
    const listConversations = vi.fn(() => Promise.resolve({ conversations: [] }));
    const store = setup({ sendMessage, listMessages, listConversations }, true);
    await store.openConversation('user1');
    expect(await store.sendMessage('hello')).toBe(true);
    expect(sendMessage).toHaveBeenCalledWith(expect.any(String), 'hello', 'user1', undefined);
    expect(listConversations).toHaveBeenCalled();
  });

  it('admin sendMessage with no conversation selected is a no-op', async () => {
    const sendMessage = vi.fn();
    const store = setup({ sendMessage }, true);
    expect(await store.sendMessage('x')).toBe(false);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('user sendMessage attaches an image and targets their own thread', async () => {
    const sendMessage = vi.fn(() => Promise.resolve({ message: msg() }));
    const listMessages = vi.fn(() => Promise.resolve({ messages: [] }));
    const store = setup({ sendMessage, listMessages }, false);
    const file = new File(['x'], 'a.png');
    expect(await store.sendMessage('caption', file)).toBe(true);
    expect(sendMessage).toHaveBeenCalledWith(expect.any(String), 'caption', undefined, file);
  });

  it('sendMessage records an error on failure', async () => {
    const store = setup({ sendMessage: () => Promise.reject({ status: 500 }) }, false);
    expect(await store.sendMessage('x')).toBe(false);
    expect(store.error()).toBeTruthy();
    expect(store.isSending()).toBe(false);
  });

  it('requestPermission sets a notice on success', async () => {
    const requestPermission = vi.fn(() => Promise.resolve({ message: msg({ kind: 'request' }) }));
    const store = setup({ requestPermission }, false);
    expect(await store.requestPermission('t1')).toBe(true);
    expect(requestPermission).toHaveBeenCalledWith(expect.any(String), 't1');
    expect(store.notice()).toContain('Request sent');
  });

  it('requestPermission records an error on failure', async () => {
    const store = setup({ requestPermission: () => Promise.reject({ status: 403 }) }, false);
    expect(await store.requestPermission('t1')).toBe(false);
    expect(store.error()).toBeTruthy();
  });

  it('admin resolveRequest calls the API and reloads thread + overview', async () => {
    const resolveRequest = vi.fn(() => Promise.resolve({ message: msg({ kind: 'request', requestStatus: 'approved' }) }));
    const listMessages = vi.fn(() => Promise.resolve({ messages: [] }));
    const listConversations = vi.fn(() => Promise.resolve({ conversations: [] }));
    const store = setup({ resolveRequest, listMessages, listConversations }, true);
    await store.openConversation('user1');
    await store.resolveRequest('r1', true);
    expect(resolveRequest).toHaveBeenCalledWith(expect.any(String), 'r1', true);
    expect(listConversations).toHaveBeenCalled();
  });

  it('resolveRequest records an error on failure', async () => {
    const store = setup({ resolveRequest: () => Promise.reject({ status: 0 }) }, true);
    await store.resolveRequest('r1', false);
    expect(store.error()).toBeTruthy();
  });

  it('skips an unreadable attachment without failing the thread load', async () => {
    const listMessages = vi.fn(() => Promise.resolve({ messages: [msg({ id: 'm2', attachmentExt: 'png' })] }));
    const messageImage = vi.fn(() => Promise.reject({ status: 404 }));
    const store = setup({ listMessages, messageImage }, false);
    await store.openConversation(null);
    expect(store.messages().length).toBe(1);
    expect(store.attachments()['m2']).toBeUndefined();
  });

  it('clear revokes attachment URLs and resets the open thread', async () => {
    const listMessages = vi.fn(() => Promise.resolve({ messages: [msg({ id: 'm2', attachmentExt: 'png' })] }));
    const messageImage = vi.fn(() => Promise.resolve(new Blob(['x'])));
    const store = setup({ listMessages, messageImage }, false);
    await store.openConversation(null);
    expect(store.attachments()['m2']).toBe('blob:x');
    store.clear();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
    expect(store.messages()).toEqual([]);
    expect(store.activeUser()).toBeNull();
  });
});
