import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AlbumContainer } from './album.container';
import { AlbumStore } from '../../core/data-access/album/album.store';
import { AuthStore } from '../../core/data-access/auth/auth.store';
import { CommunicationStore } from '../../core/data-access/communication/communication.store';
import type { AlbumTest } from '../../core/http/api.types';

const TEST: AlbumTest = {
  id: 't1',
  owner: 'user1',
  title: 'A',
  description: 'd',
  system: 'General',
  createdAt: '2026-06-18T13:00:00.000Z',
  updatedAt: '2026-06-18T13:00:00.000Z',
  images: [{ id: 'i1', ext: 'png', bytes: 1, magnification: '200x', acceptable: null, taughtAt: null }],
  diagnosisAllowed: false,
  diagnoses: {},
};

function fakeAlbum(): any {
  return {
    tests: signal<AlbumTest[]>([]),
    error: signal<string | null>(null),
    isLoading: signal(false),
    isSaving: signal(false),
    analysis: signal<unknown>(null),
    isAnalyzing: signal(false),
    isCorrecting: signal(false),
    diagnosis: signal<unknown>(null),
    isDiagnosing: signal(false),
    diagnose: vi.fn(() => Promise.resolve()),
    teachDiagnosis: vi.fn(() => Promise.resolve()),
    setDiagnoses: vi.fn(() => Promise.resolve()),
    setQuestionnaire: vi.fn(() => Promise.resolve()),
    clearDiagnosis: vi.fn(),
    clearMessage: vi.fn(),
    correct: vi.fn(),
    message: signal<string | null>(null),
    maxUploadBytes: signal(5 * 1024 * 1024),
    maxImagesPerRequest: signal(20),
    editImages: signal<unknown[]>([]),
    isLoadingImages: signal(false),
    editNuclearPairs: signal<unknown[]>([]),
    nuclearResult: signal<unknown>(null),
    isNuclearAnalyzing: signal(false),
    addNuclearPair: vi.fn(() => Promise.resolve()),
    removeNuclearPair: vi.fn(() => Promise.resolve()),
    analyzeNuclear: vi.fn(() => Promise.resolve()),
    teachNuclear: vi.fn(() => Promise.resolve()),
    saveReport: vi.fn(() => Promise.resolve(true)),
    generateReport: vi.fn(() =>
      Promise.resolve({ ...TEST, report: { patientName: 'A', sex: null, age: 40, diseases: [], nucleiActivePercent: null, biologicalAge: null, notes: '' } }),
    ),
    aiAnalysis: signal<unknown>(null),
    isAiAnalyzing: signal(false),
    aiAnalyze: vi.fn(() => Promise.resolve()),
    clearAiAnalysis: vi.fn(),
    clearNuclearResult: vi.fn(),
    load: vi.fn(),
    create: vi.fn(() => Promise.resolve(true)),
    update: vi.fn(() => Promise.resolve(true)),
    remove: vi.fn(),
    analyze: vi.fn(() => Promise.resolve()),
    markImage: vi.fn(() => Promise.resolve()),
    teachImage: vi.fn(() => Promise.resolve()),
    markGroup: vi.fn(() => Promise.resolve()),
    teachGroup: vi.fn(() => Promise.resolve()),
    clearAnalysis: vi.fn(),
    loadImagesFor: vi.fn(),
    clearEditImages: vi.fn(),
  };
}

function fakeComm(): any {
  return {
    notice: signal<string | null>(null),
    error: signal<string | null>(null),
    requestPermission: vi.fn(() => Promise.resolve(true)),
  };
}

function setup(
  isAdmin = false,
  album: any = fakeAlbum(),
  credits = 100,
  openTest: string | null = null,
): { fixture: ComponentFixture<AlbumContainer>; album: any; comm: any } {
  const auth = {
    isAdmin: signal(isAdmin),
    user: signal({ username: 'user1', role: isAdmin ? 'admin' : 'user' }),
    credits: signal(credits),
    refresh: vi.fn(() => Promise.resolve()),
  };
  const comm = fakeComm();
  TestBed.configureTestingModule({
    providers: [
      { provide: AlbumStore, useValue: album },
      { provide: AuthStore, useValue: auth },
      { provide: CommunicationStore, useValue: comm },
    ],
  });
  const fixture = TestBed.createComponent(AlbumContainer);
  fixture.componentRef.setInput('openTest', openTest);
  fixture.detectChanges();
  return { fixture, album, comm };
}

describe('AlbumContainer', () => {
  it('loads on init', () => {
    expect(setup().album.load).toHaveBeenCalled();
  });

  it('opens the create form via the add card', () => {
    const { fixture } = setup();
    (fixture.nativeElement.querySelector('.add-card') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-test-form')).toBeTruthy();
  });

  it('Analyze opens a confirm dialog, and confirming runs the action', () => {
    const album = fakeAlbum();
    album.tests.set([TEST]);
    const { fixture } = setup(true, album);
    const el = fixture.nativeElement as HTMLElement;

    (el.querySelector('[aria-label="Analyze"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('app-confirm-dialog')).toBeTruthy();
    expect(album.analyze).not.toHaveBeenCalled(); // not until confirmed

    (el.querySelector('app-confirm-dialog button') as HTMLButtonElement).click(); // first = confirm
    fixture.detectChanges();
    expect(album.analyze).toHaveBeenCalledWith(TEST);
    expect(el.querySelector('app-confirm-dialog')).toBeNull();
  });

  it('edit opens the form directly (no confirm dialog)', () => {
    const album = fakeAlbum();
    album.tests.set([TEST]);
    const { fixture } = setup(true, album);
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[aria-label="Edit"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('app-test-form')).toBeTruthy();
    expect(el.querySelector('app-confirm-dialog')).toBeNull();
  });

  it('askRemove is a danger confirm that deletes on confirm; cancel aborts', () => {
    const { fixture, album } = setup(true);
    const inst = fixture.componentInstance as any;
    inst.askRemove(TEST);
    expect(inst.pending().danger).toBe(true);
    inst.runConfirm();
    expect(album.remove).toHaveBeenCalledWith('t1');
    expect(inst.pending()).toBeNull();

    inst.askAnalyze(TEST);
    inst.cancelConfirm();
    expect(inst.pending()).toBeNull();
  });

  it('shows the analysis modal and closes it', () => {
    const album = fakeAlbum();
    album.analysis.set({ test: TEST, results: [{ label: 'healthy', confidence: 0.9, scores: { healthy: 0.9 } }] });
    const { fixture } = setup(false, album);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Analysis');
    const close = Array.from(el.querySelectorAll('.modal__panel button')).find((b) =>
      b.textContent?.includes('Close'),
    ) as HTMLButtonElement;
    close.click();
    expect(album.clearAnalysis).toHaveBeenCalled();
  });

  it('canManage: a user manages only their own tests', () => {
    const inst = setup(false).fixture.componentInstance as any;
    expect(inst.canManage({ owner: 'user1' })).toBe(true);
    expect(inst.canManage({ owner: 'someone' })).toBe(false);
  });

  it('canManage: an admin manages any test', () => {
    const inst = setup(true).fixture.componentInstance as any;
    expect(inst.canManage({ owner: 'someone' })).toBe(true);
  });

  it('onSave creates when not editing and updates (with image changes) when editing', async () => {
    const { fixture, album } = setup();
    const inst = fixture.componentInstance as any;
    const newImages = [{ file: new File(['x'], 'a.png'), magnification: '200x' as const, acceptable: null }];
    await inst.onSave({ title: 'T', description: 'd', system: 'Blood', newImages, removedImageIds: [], diagnoses: { 'Liver disease': 0.4 }, questionnaire: null, nuclearPairs: [], notes: '' });
    expect(album.create).toHaveBeenCalledWith('T', 'd', 'Blood', newImages, { 'Liver disease': 0.4 }, null, [], '');

    inst.editing.set(TEST);
    inst.formMode.set('edit');
    await inst.onSave({ title: 'T2', description: 'd2', system: 'Respiratory', newImages, removedImageIds: ['i1'], diagnoses: {}, questionnaire: null, nuclearPairs: [], notes: '' });
    expect(album.update).toHaveBeenCalledWith('t1', 'T2', 'd2', 'Respiratory', newImages, ['i1']);
  });

  it('opening edit loads the test images; closing clears them', () => {
    const { fixture, album } = setup(true);
    const inst = fixture.componentInstance as any;
    inst.openEdit(TEST);
    expect(album.loadImagesFor).toHaveBeenCalledWith(TEST);
    inst.closeForm();
    expect(album.clearEditImages).toHaveBeenCalled();
  });

  it('filters to the given date (+owner) and shows a back link that emits back', () => {
    const album = fakeAlbum();
    album.tests.set([
      { ...TEST, id: 'keep', owner: 'mama', createdAt: '2026-06-20T09:00:00.000Z' },
      { ...TEST, id: 'wrongDay', owner: 'mama', createdAt: '2026-06-19T09:00:00.000Z' },
      { ...TEST, id: 'wrongOwner', owner: 'user1', createdAt: '2026-06-20T09:00:00.000Z' },
    ]);
    const { fixture } = setup(true, album);
    fixture.componentRef.setInput('dateKey', '2026-06-20');
    fixture.componentRef.setInput('owner', 'mama');
    fixture.detectChanges();
    const inst = fixture.componentInstance as any;
    expect(inst.visibleTests().map((t: AlbumTest) => t.id)).toEqual(['keep']);
    expect(inst.heading()).toBe('20.06.2026 · mama');

    let backed = false;
    fixture.componentInstance.back.subscribe(() => (backed = true));
    (fixture.nativeElement.querySelector('.back-link') as HTMLButtonElement).click();
    expect(backed).toBe(true);
  });

  it('shows no back link when not filtered by a date', () => {
    const { fixture } = setup(false);
    expect(fixture.nativeElement.querySelector('.back-link')).toBeNull();
  });

  it('admin sees the equalizer in analysis; correcting calls the store with image id, index and class', () => {
    const album = fakeAlbum();
    album.analysis.set({
      test: TEST,
      results: [{ imageId: 'i1', magnification: '200x', label: 'A', confidence: 0.6, scores: { A: 0.6, B: 0.4 } }],
    });
    const { fixture } = setup(true, album);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-score-equalizer')).toBeTruthy();

    (el.querySelector('app-score-equalizer button') as HTMLButtonElement).click();
    expect(album.correct).toHaveBeenCalledWith('i1', 0, 'A');
  });

  it('forwards per-image mark/teach to the store with the edited test id, and ignores them when nothing is open', () => {
    const { fixture, album } = setup(true);
    const inst = fixture.componentInstance as any;
    inst.editing.set(TEST);
    inst.onMarkImage({ imageId: 'i1', acceptable: false });
    expect(album.markImage).toHaveBeenCalledWith('t1', 'i1', false);
    inst.onTeachImage('i1');
    expect(album.teachImage).toHaveBeenCalledWith('t1', 'i1');

    inst.editing.set(null);
    inst.onMarkImage({ imageId: 'i9', acceptable: true });
    inst.onTeachImage('i9');
    expect(album.markImage).toHaveBeenCalledTimes(1);
    expect(album.teachImage).toHaveBeenCalledTimes(1);
  });

  it('forwards group mark/teach to the store with the edited test id', () => {
    const { fixture, album } = setup(true);
    const inst = fixture.componentInstance as any;
    inst.editing.set(TEST);
    inst.onMarkGroup({ magnification: '200x', acceptable: true });
    expect(album.markGroup).toHaveBeenCalledWith('t1', '200x', true);
    inst.onTeachGroup('400x');
    expect(album.teachGroup).toHaveBeenCalledWith('t1', '400x');
  });

  it('Analyze is free — shown even for a non-admin with no credits; Diagnose is hidden when too few', () => {
    const broke = fakeAlbum();
    broke.tests.set([TEST]); // TEST = all good → verdict good
    const { fixture } = setup(false, broke, 0);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[aria-label="Analyze"]')).toBeTruthy(); // free, always available
    expect(el.querySelector('[aria-label="Diagnose"]')).toBeNull(); // needs credits
  });

  it('Diagnose confirms then runs', async () => {
    const { fixture, album } = setup(true);
    const inst = fixture.componentInstance as any;
    inst.askDiagnose(TEST);
    expect(inst.pending().confirmLabel).toBe('Diagnose');
    inst.runConfirm();
    expect(album.diagnose).toHaveBeenCalledWith(TEST);
  });

  it('the diagnose confirm mentions the credit cost for non-admins', () => {
    const inst = setup(false).fixture.componentInstance as any;
    inst.askDiagnose(TEST);
    expect(inst.pending().message).toContain('credits');
  });

  it('a user can request diagnosis access via a confirm', () => {
    const { fixture, comm } = setup(false);
    const inst = fixture.componentInstance as any;
    expect(inst.canRequestAccess()).toBe(true);
    inst.askRequestAccess(TEST);
    expect(inst.pending().confirmLabel).toBe('Send request');
    inst.runConfirm();
    expect(comm.requestPermission).toHaveBeenCalledWith('t1');
  });

  it('admins do not get the request-access affordance (they grant directly)', () => {
    expect((setup(true).fixture.componentInstance as any).canRequestAccess()).toBe(false);
  });

  it('openTest deep-link opens that probe editor on mount', () => {
    const album = fakeAlbum();
    album.tests.set([TEST]);
    const { fixture } = setup(true, album, 100, 't1');
    const inst = fixture.componentInstance as any;
    expect(inst.editing()?.id).toBe('t1');
    expect(inst.formMode()).toBe('edit');
    expect(album.loadImagesFor).toHaveBeenCalled();
  });

  it('onSaveDiagnoses saves the equalizer values for the edited probe', () => {
    const album = fakeAlbum();
    album.tests.set([TEST]);
    const { fixture } = setup(true, album, 100, 't1');
    const inst = fixture.componentInstance as any;
    inst.onSaveDiagnoses({ 'Liver disease': 0.5 });
    expect(album.setDiagnoses).toHaveBeenCalledWith('t1', { 'Liver disease': 0.5 });
  });

  it('onSaveQuestionnaire saves the questionnaire for the edited probe', () => {
    const album = fakeAlbum();
    album.tests.set([TEST]);
    const { fixture } = setup(true, album, 100, 't1');
    const inst = fixture.componentInstance as any;
    const q = { sex: 'female', operations: [], injuries: [], pastDiseases: [], chronicDiseases: [], complaints: [], badHabits: [], qualityOfPregnancy: [], single: {}, consent: true };
    inst.onSaveQuestionnaire(q);
    expect(album.setQuestionnaire).toHaveBeenCalledWith('t1', q);
  });

  it('nuclear: add/remove/teach forward to the store, and analyze confirms (with cost for users)', () => {
    const album = fakeAlbum();
    album.tests.set([TEST]);
    const { fixture } = setup(false, album, 100, 't1'); // non-admin → cost shown
    const inst = fixture.componentInstance as any;
    const f = new File(['x'], 'a.png');
    inst.onAddNuclearPair({ left: f, right: f });
    expect(album.addNuclearPair).toHaveBeenCalledWith('t1', f, f);
    inst.onRemoveNuclearPair('p1');
    expect(album.removeNuclearPair).toHaveBeenCalledWith('t1', 'p1');
    inst.onTeachNuclear({ 'Active nuclei': 1 });
    expect(album.teachNuclear).toHaveBeenCalledWith('t1', { 'Active nuclei': 1 });

    inst.askAnalyzeNuclear(TEST);
    expect(inst.pending().message).toContain('10 credits');
    inst.runConfirm();
    expect(album.analyzeNuclear).toHaveBeenCalledWith(TEST);
  });

  it('report: open derives a model, save persists + reseeds, close clears', async () => {
    const album = fakeAlbum();
    album.tests.set([TEST]);
    const { fixture } = setup(true, album);
    const inst = fixture.componentInstance as any;

    inst.openReport(TEST);
    expect(inst.reportModel()?.patientName).toBe('A');
    expect(inst.reporting()?.id).toBe('t1');

    const report = { patientName: 'A', sex: null, age: 40, diseases: [], nucleiActivePercent: null, biologicalAge: null, notes: '' };
    await inst.onSaveReport(report);
    expect(album.saveReport).toHaveBeenCalledWith('t1', report);
    expect(inst.reportModel()).toBeTruthy(); // reseeded from the updated probe

    inst.closeReport();
    expect(inst.reporting()).toBeNull();
    expect(inst.reportModel()).toBeNull();
  });

  it('report: no saved report → confirm with cost, then generate opens the preview', async () => {
    const album = fakeAlbum();
    const { fixture } = setup(false, album); // non-admin → cost shown
    const inst = fixture.componentInstance as any;
    inst.onReportAction(TEST); // TEST has no report
    expect(inst.pending().message).toContain('100');
    inst.runConfirm();
    await Promise.resolve();
    await Promise.resolve();
    expect(album.generateReport).toHaveBeenCalledWith('t1');
    expect(inst.reportModel()?.patientName).toBe('A');
  });

  it('report: a failed generate (null) does not open the preview', async () => {
    const album = fakeAlbum();
    album.generateReport = vi.fn(() => Promise.resolve(null));
    const inst = setup(true, album).fixture.componentInstance as any;
    await inst['runGenerate']('t1');
    expect(inst.reportModel()).toBeNull();
  });

  it('AI analyze (§4E): confirm dialog carries no cost notice (admin-only feature is free)', () => {
    const inst = setup(false).fixture.componentInstance as any; // non-admin viewer; action itself is still free
    inst.askAiAnalyze(TEST);
    expect(inst.pending().message).not.toContain('credits');
    expect(inst.pending().confirmLabel).toBe('AI analyze');
  });

  it('AI analyze (§4E): confirming calls album.aiAnalyze with the probe — no report needed first', () => {
    const album = fakeAlbum();
    const inst = setup(true, album).fixture.componentInstance as any;
    inst.askAiAnalyze(TEST);
    inst.runConfirm();
    expect(album.aiAnalyze).toHaveBeenCalledWith(TEST);
  });

  it('report: an existing saved report opens directly (no confirm)', () => {
    const withReport = { ...TEST, report: { patientName: 'Saved', sex: null, age: 40, diseases: [], nucleiActivePercent: null, biologicalAge: null, notes: '' } };
    const inst = setup(true, fakeAlbum()).fixture.componentInstance as any;
    inst.onReportAction(withReport);
    expect(inst.pending()).toBeNull();
    expect(inst.reportModel()?.patientName).toBe('Saved');
  });

  it('openCreate opens a blank form; pct/diagScores format; onCorrect forwards', () => {
    const { fixture, album } = setup(true);
    const inst = fixture.componentInstance as any;
    inst.openCreate();
    expect(inst.editing()).toBeNull();
    expect(inst.formMode()).toBe('create');
    expect(inst.pct(0.5)).toBe('50%');
    expect(inst.diagScores([{ label: 'Liver diseases', score: 0.3 }])).toEqual({ 'Liver diseases': 0.3 });
    inst.onCorrect('i1', 0, 'Healthy');
    expect(album.correct).toHaveBeenCalledWith('i1', 0, 'Healthy');
  });

  it('openTest deep-link reloads and no-ops when the probe is absent', async () => {
    const album = fakeAlbum(); // no tests loaded
    const { fixture } = setup(true, album, 100, 'ghost');
    await fixture.whenStable();
    expect(album.load).toHaveBeenCalled();
    expect((fixture.componentInstance as any).formMode()).toBeNull();
  });

  it('shows the in-flight spinners while analyzing and diagnosing', () => {
    const album = fakeAlbum();
    album.isAnalyzing.set(true);
    album.isDiagnosing.set(true);
    const el = setup(false, album).fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Analyzing');
    expect(el.textContent).toContain('Diagnosing');
  });

  it('shows the diagnosis modal with the conditions', () => {
    const album = fakeAlbum();
    album.diagnosis.set({ test: TEST, conditions: [{ label: 'Healthy', score: 0.8 }] });
    const { fixture } = setup(false, album);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Diagnosis');
  });

  it('non-admin sees read-only score bars in analysis (no equalizer)', () => {
    const album = fakeAlbum();
    album.analysis.set({ test: TEST, results: [{ label: 'A', confidence: 0.6, scores: { A: 0.6 } }] });
    const { fixture } = setup(false, album);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-score-equalizer')).toBeNull();
    expect(el.querySelector('app-score-bars')).toBeTruthy();
  });
});
