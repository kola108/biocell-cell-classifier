import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { signal } from '@angular/core';
import { MainContainer } from './main.container';
import { AlbumStore } from '../../core/data-access/album/album.store';
import { AuthStore } from '../../core/data-access/auth/auth.store';
import { CommunicationStore } from '../../core/data-access/communication/communication.store';
import type { AlbumTest } from '../../core/http/api.types';

function fakeComm(): any {
  return {
    conversations: signal([]),
    activeUser: signal<string | null>(null),
    messages: signal([]),
    attachments: signal({}),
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
  };
}

const mk = (over: Partial<AlbumTest>): AlbumTest => ({
  id: 't',
  owner: 'user1',
  title: 'T',
  description: '',
  system: 'General',
  createdAt: '2026-06-20T13:00:00.000Z',
  updatedAt: '2026-06-20T13:00:00.000Z',
  images: [{ id: 'i1', ext: 'png', bytes: 1, magnification: '200x', acceptable: null, taughtAt: null }],
  diagnosisAllowed: false,
  diagnoses: {},
  ...over,
});

function fakeAlbum(tests: AlbumTest[]): any {
  return {
    tests: signal<AlbumTest[]>(tests),
    thumbs: signal({}),
    error: signal<string | null>(null),
    isLoading: signal(false),
    isSaving: signal(false),
    analysis: signal(null),
    isAnalyzing: signal(false),
    isCorrecting: signal(false),
    diagnosis: signal(null),
    isDiagnosing: signal(false),
    diagnose: vi.fn(() => Promise.resolve()),
    teachDiagnosis: vi.fn(() => Promise.resolve()),
    clearDiagnosis: vi.fn(),
    aiAnalysis: signal(null),
    isAiAnalyzing: signal(false),
    aiAnalyze: vi.fn(() => Promise.resolve()),
    clearAiAnalysis: vi.fn(),
    correct: vi.fn(),
    markImage: vi.fn(() => Promise.resolve()),
    teachImage: vi.fn(() => Promise.resolve()),
    markGroup: vi.fn(() => Promise.resolve()),
    teachGroup: vi.fn(() => Promise.resolve()),
    message: signal<string | null>(null),
    maxUploadBytes: signal(5 * 1024 * 1024),
    maxImagesPerRequest: signal(20),
    editImages: signal([]),
    isLoadingImages: signal(false),
    editNuclearPairs: signal([]),
    nuclearResult: signal(null),
    isNuclearAnalyzing: signal(false),
    addNuclearPair: vi.fn(() => Promise.resolve()),
    removeNuclearPair: vi.fn(() => Promise.resolve()),
    analyzeNuclear: vi.fn(() => Promise.resolve()),
    teachNuclear: vi.fn(() => Promise.resolve()),
    clearNuclearResult: vi.fn(),
    learning: signal([]),
    diagnosisLearning: signal([]),
    isLoadingLearning: signal(false),
    load: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    analyze: vi.fn(),
    teach: vi.fn(),
    clearAnalysis: vi.fn(),
    loadImagesFor: vi.fn(),
    clearEditImages: vi.fn(),
    loadLearning: vi.fn(() => Promise.resolve()),
    clearLearning: vi.fn(),
  };
}

function setup(isAdmin: boolean, tests: AlbumTest[]): { fixture: ComponentFixture<MainContainer>; album: any; inst: any } {
  const album = fakeAlbum(tests);
  const auth = {
    isAdmin: signal(isAdmin),
    user: signal({ username: 'user1', role: isAdmin ? 'admin' : 'user' }),
    credits: signal(100),
    refresh: vi.fn(() => Promise.resolve()),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: AlbumStore, useValue: album },
      { provide: AuthStore, useValue: auth },
      { provide: CommunicationStore, useValue: fakeComm() },
    ],
  });
  const fixture = TestBed.createComponent(MainContainer);
  fixture.detectChanges();
  return { fixture, album, inst: fixture.componentInstance as any };
}

describe('MainContainer', () => {
  it('loads the album on init and shows the date groups', () => {
    const { fixture, album } = setup(false, [mk({ id: 'a' }), mk({ id: 'b' })]);
    expect(album.load).toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('app-album-groups')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-album-container')).toBeNull();
  });

  it('openProbe deep-links to the album tab and opens that probe’s detail view', () => {
    const { fixture, inst } = setup(true, [mk({ id: 'p1', owner: 'user1', createdAt: '2026-06-20T10:00:00.000Z' })]);
    inst.tab.set('communication');
    inst.openProbe('p1');
    fixture.detectChanges();
    expect(inst.tab()).toBe('album');
    expect(inst.openTestId()).toBe('p1');
    expect(inst.opened()).toMatchObject({ date: '2026-06-20', owner: 'user1' });
    const album = fixture.nativeElement.querySelector('app-album-container');
    expect(album).toBeTruthy();
    // an unknown id is ignored
    inst.openProbe('nope');
    expect(inst.openTestId()).toBe('p1');
  });

  it('openProbe builds a user bucket (no owner) for non-admins', () => {
    const { inst } = setup(false, [mk({ id: 'p1', owner: 'user1', createdAt: '2026-06-20T10:00:00.000Z' })]);
    inst.openProbe('p1');
    expect(inst.opened()).toMatchObject({ date: '2026-06-20', owner: null });
    expect(inst.tab()).toBe('album');
  });

  it('groups a user’s tests by date', () => {
    const { inst } = setup(false, [
      mk({ id: 'a', createdAt: '2026-06-20T10:00:00.000Z' }),
      mk({ id: 'b', createdAt: '2026-06-20T12:00:00.000Z' }),
      mk({ id: 'c', createdAt: '2026-06-19T09:00:00.000Z' }),
    ]);
    const groups = inst.groups();
    expect(groups.length).toBe(2);
    expect(groups[0]).toMatchObject({ date: '2026-06-20', label: '20.06.2026', count: 2, owner: null });
    expect(groups[1]).toMatchObject({ date: '2026-06-19', count: 1 });
  });

  it('groups by date AND owner for admins, labeling the user', () => {
    const { inst } = setup(true, [
      mk({ id: 'a', owner: 'mama', createdAt: '2026-06-20T10:00:00.000Z' }),
      mk({ id: 'b', owner: 'user1', createdAt: '2026-06-20T11:00:00.000Z' }),
    ]);
    const groups = inst.groups();
    expect(groups.length).toBe(2);
    expect(groups.map((g: any) => g.label).sort()).toEqual(['20.06.2026 · mama', '20.06.2026 · user1']);
    expect(groups.every((g: any) => g.owner !== null)).toBe(true);
  });

  it('opens a date (clicking its card) into the detail view, and back returns to the groups', () => {
    const { fixture } = setup(false, [mk({ id: 'a' })]);
    const el = fixture.nativeElement as HTMLElement;

    (el.querySelector('.date-card') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('app-album-container')).toBeTruthy();
    expect(el.querySelector('app-album-groups')).toBeNull();

    (el.querySelector('.back-link') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('app-album-groups')).toBeTruthy();
  });

  it('the Add card opens today’s detail straight into the create form', () => {
    const { fixture, inst } = setup(false, []);
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('.add-card') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(inst.createOnOpen()).toBe(true);
    expect(inst.opened()).not.toBeNull();
    expect(el.querySelector('app-album-container')).toBeTruthy();
  });

  it('switches between the Album and Statistics tabs via the tab buttons', () => {
    const { fixture } = setup(false, []);
    const el = fixture.nativeElement as HTMLElement;
    const tabBtn = (name: string): HTMLButtonElement =>
      Array.from(el.querySelectorAll('.tab')).find((b) => b.textContent?.trim() === name) as HTMLButtonElement;

    tabBtn('Statistics').click();
    fixture.detectChanges();
    expect(el.querySelector('app-statistics')).toBeTruthy();
    expect(el.querySelector('app-album-groups')).toBeNull();

    tabBtn('Main album').click();
    fixture.detectChanges();
    expect(el.querySelector('app-album-groups')).toBeTruthy();
  });

  const tabNames = (el: HTMLElement): (string | undefined)[] => Array.from(el.querySelectorAll('.tab')).map((b) => b.textContent?.trim());

  it('hides the Learning tab from non-admins', () => {
    const el = setup(false, []).fixture.nativeElement as HTMLElement;
    expect(tabNames(el)).not.toContain('Learning');
  });

  it('shows and opens the Learning tab for admins', () => {
    const { fixture } = setup(true, []);
    const el = fixture.nativeElement as HTMLElement;
    expect(tabNames(el)).toContain('Learning');
    (Array.from(el.querySelectorAll('.tab')).find((b) => b.textContent?.trim() === 'Learning') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('app-learning-container')).toBeTruthy();
  });

  it('hides the Cytomorphology tab from non-admins', () => {
    const el = setup(false, []).fixture.nativeElement as HTMLElement;
    expect(tabNames(el)).not.toContain('Cytomorphology');
  });

  it('shows the Cytomorphology tab for admins', () => {
    const el = setup(true, []).fixture.nativeElement as HTMLElement;
    expect(tabNames(el)).toContain('Cytomorphology');
  });
});
