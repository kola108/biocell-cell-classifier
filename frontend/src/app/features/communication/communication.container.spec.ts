import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { CommunicationContainer } from './communication.container';
import { CommunicationStore } from '../../core/data-access/communication/communication.store';
import { AuthStore } from '../../core/data-access/auth/auth.store';
import type { ChatMessage, ConversationSummary } from '../../core/http/api.types';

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

function fakeComm(over: Record<string, unknown> = {}): any {
  return {
    conversations: signal<ConversationSummary[]>([]),
    activeUser: signal<string | null>(null),
    messages: signal<ChatMessage[]>([]),
    attachments: signal<Record<string, string>>({}),
    isLoading: signal(false),
    isSending: signal(false),
    error: signal<string | null>(null),
    notice: signal<string | null>(null),
    pendingRequests: signal(0),
    loadConversations: vi.fn(() => Promise.resolve()),
    openConversation: vi.fn(() => Promise.resolve()),
    refresh: vi.fn(() => Promise.resolve()),
    sendMessage: vi.fn(() => Promise.resolve(true)),
    resolveRequest: vi.fn(() => Promise.resolve()),
    clear: vi.fn(),
    ...over,
  };
}

describe('CommunicationContainer', () => {
  let fixture: ComponentFixture<CommunicationContainer> | null = null;

  function render(admin: boolean, comm = fakeComm()): { fixture: ComponentFixture<CommunicationContainer>; comm: any; inst: any } {
    TestBed.configureTestingModule({
      providers: [
        { provide: CommunicationStore, useValue: comm },
        { provide: AuthStore, useValue: { isAdmin: () => admin } },
      ],
    });
    fixture = TestBed.createComponent(CommunicationContainer);
    fixture.detectChanges();
    return { fixture, comm, inst: fixture.componentInstance as any };
  }

  afterEach(() => {
    fixture?.destroy(); // triggers ngOnDestroy → clears the poll timer + store
    fixture = null;
  });

  it('a user opens their own thread on init and sees the composer (no conversation list)', () => {
    const { comm, fixture: fx } = render(false);
    expect(comm.openConversation).toHaveBeenCalledWith(null);
    expect(comm.loadConversations).not.toHaveBeenCalled();
    const el = fx.nativeElement as HTMLElement;
    expect(el.querySelector('.chat-list')).toBeNull();
    expect(el.querySelector('.chat-composer')).toBeTruthy();
  });

  it('an admin loads conversations and picks one to open', () => {
    const comm = fakeComm({ conversations: signal([{ user: 'user1', lastBody: 'hi', lastAt: '', count: 1, pendingRequests: 2 }]) });
    const { fixture: fx } = render(true, comm);
    expect(comm.loadConversations).toHaveBeenCalled();
    const el = fx.nativeElement as HTMLElement;
    // no conversation selected → prompt; a pending badge shows on the list item
    expect(el.querySelector('.chat-empty')).toBeTruthy();
    expect(el.querySelector('.chat-badge')?.textContent).toContain('2');
    (el.querySelector('.chat-list__item') as HTMLButtonElement).click();
    expect(comm.openConversation).toHaveBeenCalledWith('user1');
  });

  it('sends a message and clears the draft on success', async () => {
    const comm = fakeComm({ activeUser: signal('user1'), sendMessage: vi.fn(() => Promise.resolve(true)) });
    const { inst } = render(true, comm);
    inst.draft.set('hello there');
    await inst.send();
    expect(comm.sendMessage).toHaveBeenCalledWith('hello there', undefined);
    expect(inst.draft()).toBe('');
  });

  it('does not send an empty message', async () => {
    const comm = fakeComm({ activeUser: signal('user1') });
    const { inst } = render(true, comm);
    await inst.send();
    expect(comm.sendMessage).not.toHaveBeenCalled();
  });

  it('attaches a selected image and keeps the draft when the send fails', async () => {
    const comm = fakeComm({ sendMessage: vi.fn(() => Promise.resolve(false)) });
    const { inst } = render(false, comm);
    const file = new File(['x'], 'a.png');
    inst.onFile({ target: { files: [file] } } as unknown as Event);
    expect(inst.attachmentName()).toBe('a.png');
    inst.draft.set('caption');
    await inst.send();
    expect(comm.sendMessage).toHaveBeenCalledWith('caption', file);
    expect(inst.draft()).toBe('caption'); // not cleared because send returned false
  });

  it('admin can approve/deny a pending permission request', () => {
    const comm = fakeComm({
      activeUser: signal('user1'),
      messages: signal([msg({ id: 'r1', kind: 'request', testTitle: 'Probe A', requestStatus: 'pending' })]),
    });
    const { fixture: fx, inst } = render(true, comm);
    const el = fx.nativeElement as HTMLElement;
    expect(el.querySelector('.chat-request')?.textContent).toContain('Probe A');
    const approve = Array.from(el.querySelectorAll('.chat-request__actions button')).find((b) => b.textContent?.trim() === 'Approve') as HTMLButtonElement;
    approve.click();
    expect(comm.resolveRequest).toHaveBeenCalledWith('r1', true);
    inst.deny('r1');
    expect(comm.resolveRequest).toHaveBeenCalledWith('r1', false);
  });

  it('offers a link to open the probe behind a request', () => {
    const comm = fakeComm({
      activeUser: signal('user1'),
      messages: signal([msg({ id: 'r1', kind: 'request', testId: 't1', testTitle: 'test1', requestStatus: 'pending' })]),
    });
    const { fixture: fx, inst } = render(true, comm);
    let opened: string | undefined;
    inst.openProbe.subscribe((id: string) => (opened = id));
    const link = Array.from((fx.nativeElement as HTMLElement).querySelectorAll('.chat-link')).find((b) =>
      b.textContent?.includes('View probe'),
    ) as HTMLButtonElement;
    expect(link).toBeTruthy();
    link.click();
    expect(opened).toBe('t1');
  });

  it('viewProbe ignores a request with no probe id', () => {
    const { inst } = render(false);
    let opened = 0;
    inst.openProbe.subscribe(() => (opened += 1));
    inst.viewProbe(msg({ testId: null }));
    expect(opened).toBe(0);
  });

  it('a user sees the request status instead of approve/deny controls', () => {
    const comm = fakeComm({
      messages: signal([msg({ id: 'r1', kind: 'request', requestStatus: 'pending' }), msg({ id: 'r2', kind: 'request', requestStatus: 'approved' })]),
    });
    const { fixture: fx } = render(false, comm);
    const el = fx.nativeElement as HTMLElement;
    expect(el.querySelector('.chat-request__actions')).toBeNull();
    expect(el.textContent).toContain('Pending');
    expect(el.querySelector('.chat-status--ok')?.textContent).toContain('Approved');
  });

  it('renders an image attachment that opens then closes the viewer; mine() aligns by role', () => {
    const comm = fakeComm({
      messages: signal([msg({ id: 'm2', body: '', attachmentExt: 'png' }), msg({ id: 'm3', sender: 'mama', senderRole: 'admin' })]),
      attachments: signal({ m2: 'blob:img' }),
    });
    const { fixture: fx, inst } = render(false, comm);
    const el = fx.nativeElement as HTMLElement;
    const imgBtn = el.querySelector('.chat-img') as HTMLButtonElement;
    expect(imgBtn).toBeTruthy();
    imgBtn.click();
    expect(inst.viewing()).toBe('blob:img');
    // closing the viewer resets it
    fx.debugElement.query(By.css('app-image-viewer')).componentInstance.closed.emit();
    expect(inst.viewing()).toBeNull();
    // user's own message is "mine"; the admin's is not
    expect(inst.mine(msg())).toBe(true);
    expect(inst.mine(msg({ senderRole: 'admin' }))).toBe(false);
  });

  it('typing in the composer updates the draft and Send dispatches it', async () => {
    const comm = fakeComm({ sendMessage: vi.fn(() => Promise.resolve(true)) });
    const { fixture: fx, inst } = render(false, comm);
    const el = fx.nativeElement as HTMLElement;
    const textarea = el.querySelector('textarea') as HTMLTextAreaElement;
    textarea.value = 'typed message';
    textarea.dispatchEvent(new Event('input'));
    fx.detectChanges();
    expect(inst.draft()).toBe('typed message');
    await inst.send();
    expect(comm.sendMessage).toHaveBeenCalledWith('typed message', undefined);
  });

  it('shows a spinner while the thread is loading', () => {
    const comm = fakeComm({ isLoading: signal(true) });
    const { fixture: fx } = render(false, comm);
    expect((fx.nativeElement as HTMLElement).querySelector('.loading-row')).toBeTruthy();
  });
});
