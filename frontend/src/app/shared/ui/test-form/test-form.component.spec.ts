import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { TestFormComponent, type ExistingImage, type TestFormSubmit } from './test-form.component';

describe('TestFormComponent', () => {
  beforeEach(() => {
    (URL as any).createObjectURL = vi.fn(() => 'blob:new');
    (URL as any).revokeObjectURL = vi.fn();
  });

  function create(mode: 'create' | 'edit' = 'create'): ComponentFixture<TestFormComponent> {
    const fixture = TestBed.createComponent(TestFormComponent);
    fixture.componentRef.setInput('mode', mode);
    fixture.detectChanges();
    return fixture;
  }

  const existing = (over: Partial<ExistingImage> = {}): ExistingImage => ({
    id: 'i1',
    url: 'blob:1',
    magnification: '200x',
    acceptable: null,
    taughtAt: null,
    diagnosisTaughtAt: null,
    ...over,
  });

  it('create: requires title + ≥1 image; emits new images tagged by magnification group', () => {
    const fixture = create('create');
    const inst = fixture.componentInstance as any;
    let submitted: TestFormSubmit | null = null;
    inst.save.subscribe((s: TestFormSubmit) => (submitted = s));

    inst.onTitle({ target: { value: 'Sample' } });
    inst.onSubmit(new Event('submit'));
    expect(submitted).toBeNull(); // no images yet

    const f200 = new File(['x'], 'a.png', { type: 'image/png' });
    const f400 = new File(['y'], 'b.png', { type: 'image/png' });
    inst.onFiles({ target: { files: [f200], value: '' } }, '200x');
    inst.onFiles({ target: { files: [f400], value: '' } }, '400x');
    inst.onDescription({ target: { value: 'desc' } });
    fixture.detectChanges();
    inst.onSubmit(new Event('submit'));
    expect(submitted).toEqual({
      title: 'Sample',
      description: 'desc',
      system: 'General',
      newImages: [
        { file: f200, magnification: '200x', acceptable: null },
        { file: f400, magnification: '400x', acceptable: null },
      ],
      removedImageIds: [],
      diagnoses: {},
      questionnaire: null,
      nuclearPairs: [],
      notes: '',
    });
  });

  it('create: equalizer values are staged and flow out on submit', () => {
    const fixture = create('create');
    fixture.componentRef.setInput('canManageMarks', true);
    fixture.componentRef.setInput('initialTitle', 'P');
    fixture.detectChanges();
    const inst = fixture.componentInstance as any;
    inst.onFiles({ target: { files: [new File(['x'], 'a.png')], value: '' } }, '200x');
    fixture.detectChanges();
    inst.onEqualizerSave({ 'Liver disease': 0.5 });
    expect(inst.pendingDiagnosesCount()).toBe(1);
    let submitted: TestFormSubmit | null = null;
    inst.save.subscribe((s: TestFormSubmit) => (submitted = s));
    inst.onSubmit(new Event('submit'));
    expect(submitted!.diagnoses).toEqual({ 'Liver disease': 0.5 });
  });

  it('create: questionnaire is staged and flows out on submit', () => {
    const fixture = create('create');
    fixture.componentRef.setInput('initialTitle', 'P');
    fixture.detectChanges();
    const inst = fixture.componentInstance as any;
    inst.onFiles({ target: { files: [new File(['x'], 'a.png')], value: '' } }, '200x');
    fixture.detectChanges();
    const q = { sex: 'female', operations: [], injuries: [], pastDiseases: [], chronicDiseases: [], complaints: [], badHabits: [], qualityOfPregnancy: [], single: {}, consent: true };
    inst.onQuestionnaireSave(q);
    let submitted: TestFormSubmit | null = null;
    inst.save.subscribe((s: TestFormSubmit) => (submitted = s));
    inst.onSubmit(new Event('submit'));
    expect(submitted!.questionnaire).toEqual(q);
  });

  it('edit: questionnaire save emits saveQuestionnaire immediately (not staged)', () => {
    const fixture = create('edit');
    fixture.detectChanges();
    const inst = fixture.componentInstance as any;
    let emitted: unknown;
    inst.saveQuestionnaire.subscribe((q: unknown) => (emitted = q));
    const q = { sex: 'male', operations: [], injuries: [], pastDiseases: [], chronicDiseases: [], complaints: [], badHabits: [], qualityOfPregnancy: [], single: {}, consent: true };
    inst.onQuestionnaireSave(q);
    expect(emitted).toEqual(q);
  });

  it('nuclear: saving a marked pair emits two PNG files and closes the slideshow', () => {
    const fixture = create('edit');
    const inst = fixture.componentInstance as any;
    // simulate the frames already extracted from a video
    inst.nuclearBlobs = [new Blob(['1'], { type: 'image/png' }), new Blob(['2'], { type: 'image/png' })];
    inst.nuclearFrames.set(['blob:1', 'blob:2']);

    let pair: { left: File; right: File } | undefined;
    inst.addNuclearPair.subscribe((p: { left: File; right: File }) => (pair = p));
    inst.onNuclearSave({ left: 0, right: 1 });
    expect(pair?.left).toBeInstanceOf(File);
    expect(pair?.right).toBeInstanceOf(File);
    expect(inst.nuclearFrames().length).toBe(0); // closed after save
    expect(inst.mergingPair()).toBe(true); // loading overlay shows until the merge is ready
  });

  it('nuclear: the loading overlay clears if the upload errors out', () => {
    const fixture = create('edit');
    const inst = fixture.componentInstance as any;
    inst.nuclearBlobs = [new Blob(['1'], { type: 'image/png' }), new Blob(['2'], { type: 'image/png' })];
    inst.nuclearFrames.set(['blob:1', 'blob:2']);
    inst.onNuclearSave({ left: 0, right: 1 });
    expect(inst.mergingPair()).toBe(true);
    fixture.componentRef.setInput('error', 'Upload failed');
    fixture.detectChanges();
    expect(inst.mergingPair()).toBe(false);
  });

  it('nuclear: a stalled round-trip can’t hang — the failsafe force-clears the overlay', () => {
    vi.useFakeTimers();
    try {
      const fixture = create('edit');
      const inst = fixture.componentInstance as any;
      inst.nuclearBlobs = [new Blob(['1'], { type: 'image/png' }), new Blob(['2'], { type: 'image/png' })];
      inst.nuclearFrames.set(['blob:1', 'blob:2']);
      inst.onNuclearSave({ left: 0, right: 1 });
      expect(inst.mergingPair()).toBe(true);
      // No pair arrives and no error is set (e.g. the upload never returns).
      vi.advanceTimersByTime(30001);
      expect(inst.mergingPair()).toBe(false);
      expect(inst.mergeFailed()).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('nuclear: create mode offers the video control and stages a picked pair for upload on save', () => {
    const fixture = create('create');
    const inst = fixture.componentInstance as any;
    const el = fixture.nativeElement as HTMLElement;
    // The control is available while creating (no longer gated to edit mode).
    expect(el.querySelector('input[type="file"][accept*="video"]')).toBeTruthy();

    // Pick a pair: in create mode it stages locally (no upload emitted) and shows up for compositing.
    let emitted = false;
    inst.addNuclearPair.subscribe(() => (emitted = true));
    inst.nuclearBlobs = [new Blob(['1'], { type: 'image/png' }), new Blob(['2'], { type: 'image/png' })];
    inst.nuclearFrames.set(['blob:1', 'blob:2']);
    inst.onNuclearSave({ left: 0, right: 1 });
    expect(emitted).toBe(false); // create mode does NOT upload immediately
    expect(inst.allNuclearPairs().length).toBe(1);

    // The staged pair flows out on submit so the store can upload it after creating the probe.
    let submitted: TestFormSubmit | null = null;
    inst.save.subscribe((s: TestFormSubmit) => (submitted = s));
    inst.onTitle({ target: { value: 'P' } });
    inst.onFiles({ target: { files: [new File(['x'], 'a.png', { type: 'image/png' })], value: '' } }, '200x');
    fixture.detectChanges();
    inst.onSubmit(new Event('submit'));
    expect(submitted!.nuclearPairs.length).toBe(1);
    expect(submitted!.nuclearPairs[0].left).toBeInstanceOf(File);
  });

  it('notes: admin can edit and save specialist notes (emits saveNotes in edit mode)', () => {
    const fixture = create('edit');
    fixture.componentRef.setInput('canManageMarks', true);
    fixture.componentRef.setInput('initialNotes', 'seed');
    fixture.detectChanges();
    const inst = fixture.componentInstance as any;
    const el = fixture.nativeElement as HTMLElement;
    const ta = el.querySelector('.notes textarea') as HTMLTextAreaElement;
    expect(ta.disabled).toBe(false);
    expect(inst.notes()).toBe('seed');
    let saved: string | null = null;
    inst.saveNotes.subscribe((s: string) => (saved = s));
    inst.onNotes({ target: { value: 'updated note' } });
    inst.onNotesSave();
    expect(saved).toBe('updated note');
  });

  it('notes: a non-admin sees notes read-only (disabled, no save button)', () => {
    const fixture = create('edit');
    fixture.componentRef.setInput('canManageMarks', false);
    fixture.componentRef.setInput('initialNotes', 'admin note');
    fixture.detectChanges();
    const inst = fixture.componentInstance as any;
    const el = fixture.nativeElement as HTMLElement;
    const ta = el.querySelector('.notes textarea') as HTMLTextAreaElement;
    expect(ta.disabled).toBe(true);
    expect(inst.notes()).toBe('admin note');
    expect(el.querySelector('.notes__save')).toBeNull();
  });

  it('nuclear: empty video selection is ignored; bad indices don’t emit; pctOf handles null', () => {
    const fixture = create('edit');
    const inst = fixture.componentInstance as any;
    let added = 0;
    inst.addNuclearPair.subscribe(() => (added += 1));
    void inst.onVideoFile({ target: { files: [], value: '' } }); // no file → early return
    expect(inst.nuclearFrames().length).toBe(0);
    inst.nuclearBlobs = [new Blob(['1'], { type: 'image/png' })];
    inst.onNuclearSave({ left: 0, right: 9 }); // right out of range → no emit
    expect(added).toBe(0);
    expect(inst.pctOf(null, 'Active nuclei')).toBe('0%');
  });

  it('nuclear: renders pairs with results and emits remove (analyze lives on the card now)', () => {
    const fixture = create('edit');
    fixture.componentRef.setInput('nuclearPairs', [
      { id: 'p1', leftUrl: 'blob:l', rightUrl: 'blob:r', result: { 'Active nuclei': 0.7, 'Passive nuclei': 0.3 } },
    ]);
    fixture.detectChanges();
    const inst = fixture.componentInstance as any;
    expect(inst.pctOf({ 'Active nuclei': 0.7 }, 'Active nuclei')).toBe('70%');
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.cnav__pair').length).toBe(1);
    expect(el.querySelector('.cnav__analyze')).toBeNull(); // analyze button moved to the probe card

    let removed: string | undefined;
    inst.removeNuclearPair.subscribe((id: string) => (removed = id));
    (el.querySelector('.cnav__pair .preview-remove') as HTMLButtonElement).click();
    expect(removed).toBe('p1');
  });

  it('nuclear: shows the red/green overlay once merged and opens it (no mark buttons)', () => {
    const fixture = create('edit');
    fixture.componentRef.setInput('canManageMarks', true);
    fixture.componentRef.setInput('nuclearPairs', [{ id: 'p1', leftUrl: 'blob:l', rightUrl: 'blob:r', result: null }]);
    fixture.detectChanges();
    const inst = fixture.componentInstance as any;
    const el = fixture.nativeElement as HTMLElement;

    // While compositing, a spinner placeholder stands in for the overlay.
    expect(el.querySelector('.cnav__merged')).toBeNull();
    expect(inst.mergedUrl('p1')).toBeNull();

    // Seed the composite as if the merge finished, then it renders + opens.
    inst.mergedUrls.set({ p1: 'blob:merged' });
    fixture.detectChanges();
    const merged = el.querySelector('.cnav__merged') as HTMLButtonElement;
    expect(merged).toBeTruthy();
    expect((merged.querySelector('img') as HTMLImageElement).getAttribute('src')).toBe('blob:merged');

    merged.click();
    fixture.detectChanges();
    expect(inst.viewing()).toEqual({ url: 'blob:merged', existingId: null, newIndex: null, acceptable: null, markable: false });
    // Overlay preview is not markable even though the admin can manage marks.
    expect(el.querySelector('.viewer__mark')).toBeNull();
  });

  it('nuclear: composites a pair to an overlay URL and revokes it when the pair is removed', async () => {
    const origCreate = document.createElement.bind(document);
    const origImage = globalThis.Image;
    const origCreateUrl = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    let created = 0;
    const revoked: string[] = [];
    URL.createObjectURL = vi.fn(() => `blob:merged-${++created}`);
    URL.revokeObjectURL = vi.fn((u: string) => void revoked.push(u));
    globalThis.Image = class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 2;
      naturalHeight = 1;
      set src(_v: string) {
        queueMicrotask(() => this.onload?.());
      }
    } as unknown as typeof Image;
    const ctx = {
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: () => ({ data: new Uint8ClampedArray([10, 10, 10, 255, 20, 20, 20, 255]) }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: vi.fn(),
    };
    document.createElement = ((tag: string) =>
      tag === 'canvas'
        ? ({ width: 0, height: 0, getContext: () => ctx, toBlob: (cb: BlobCallback) => cb(new Blob(['x'], { type: 'image/png' })) } as unknown as HTMLElement)
        : origCreate(tag)) as typeof document.createElement;

    try {
      const fixture = create('edit');
      const inst = fixture.componentInstance as any;
      inst.pendingAutoPreview = true; // simulate a just-saved pair
      inst.mergingPair.set(true); // loading overlay is up while it uploads + composites
      fixture.componentRef.setInput('nuclearPairs', [{ id: 'p1', leftUrl: 'blob:l', rightUrl: 'blob:r', result: null }]);
      fixture.detectChanges();

      await new Promise((r) => setTimeout(r)); // let the async merge resolve
      fixture.detectChanges();
      expect(inst.mergedUrl('p1')).toBe('blob:merged-1');
      // Auto-preview: the overlay opened full-screen the moment it was composited; loading overlay cleared.
      expect(inst.viewing()).toEqual({ url: 'blob:merged-1', existingId: null, newIndex: null, acceptable: null, markable: false });
      expect(inst.mergingPair()).toBe(false);
      inst.viewing.set(null);

      // Removing the pair revokes + drops its composite.
      fixture.componentRef.setInput('nuclearPairs', []);
      fixture.detectChanges();
      expect(inst.mergedUrl('p1')).toBeNull();
      expect(revoked).toContain('blob:merged-1');

      fixture.destroy();
    } finally {
      document.createElement = origCreate;
      globalThis.Image = origImage;
      URL.createObjectURL = origCreateUrl;
      URL.revokeObjectURL = origRevoke;
    }
  });

  it('camera capture stages a file for the open magnification (no-op when none is open)', () => {
    const fixture = create('edit');
    const inst = fixture.componentInstance as any;
    inst.onCameraCapture(new File(['x'], 'a.png')); // no camera open → ignored
    expect(inst.newFor('200x').length).toBe(0);
    inst.openCamera('200x');
    expect(inst.cameraMag()).toBe('200x');
    inst.onCameraCapture(new File(['x'], 'b.png')); // open → staged into that group
    expect(inst.newFor('200x').length).toBe(1);
  });

  it('nuclear: a pair whose frames fail to decode shows no overlay and stays retryable', async () => {
    const origImage = globalThis.Image;
    globalThis.Image = class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 0;
      naturalHeight = 0;
      set src(_v: string) {
        queueMicrotask(() => this.onerror?.());
      }
    } as unknown as typeof Image;
    try {
      const fixture = create('edit');
      const inst = fixture.componentInstance as any;
      inst.pendingAutoPreview = true; // just-saved
      inst.mergingPair.set(true); // loading overlay up
      fixture.componentRef.setInput('nuclearPairs', [{ id: 'p1', leftUrl: 'blob:l', rightUrl: 'blob:r', result: null }]);
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r));
      fixture.detectChanges();
      expect(inst.mergedUrl('p1')).toBeNull();
      expect((fixture.nativeElement as HTMLElement).querySelector('.cnav__merging')).toBeTruthy();
      // A failed composite still clears the loading overlay (no stuck spinner).
      expect(inst.mergingPair()).toBe(false);
    } finally {
      globalThis.Image = origImage;
    }
  });

  it('nuclear: the loading overlay clears even when compositing throws (no stuck spinner)', async () => {
    const origCreate = document.createElement.bind(document);
    const origImage = globalThis.Image;
    globalThis.Image = class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 2;
      naturalHeight = 1;
      set src(_v: string) {
        queueMicrotask(() => this.onload?.());
      }
    } as unknown as typeof Image;
    const ctx = {
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: () => ({ data: new Uint8ClampedArray([10, 10, 10, 255, 20, 20, 20, 255]) }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: vi.fn(),
    };
    document.createElement = ((tag: string) =>
      tag === 'canvas'
        ? ({
            width: 0,
            height: 0,
            getContext: () => ctx,
            toBlob: () => {
              throw new Error('canvas too large');
            },
          } as unknown as HTMLElement)
        : origCreate(tag)) as typeof document.createElement;
    try {
      const fixture = create('edit');
      const inst = fixture.componentInstance as any;
      inst.pendingAutoPreview = true; // just-saved
      inst.mergingPair.set(true); // loading overlay up
      fixture.componentRef.setInput('nuclearPairs', [{ id: 'p1', leftUrl: 'blob:l', rightUrl: 'blob:r', result: null }]);
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r));
      fixture.detectChanges();
      expect(inst.mergedUrl('p1')).toBeNull();
      expect(inst.mergingPair()).toBe(false);
    } finally {
      document.createElement = origCreate;
      globalThis.Image = origImage;
    }
  });

  it('edit: equalizer save emits saveDiagnoses immediately (not staged)', () => {
    const fixture = create('edit');
    fixture.componentRef.setInput('canManageMarks', true);
    fixture.detectChanges();
    const inst = fixture.componentInstance as any;
    let emitted: Record<string, number> | undefined;
    inst.saveDiagnoses.subscribe((d: Record<string, number>) => (emitted = d));
    inst.onEqualizerSave({ Healthy: 0.3 });
    expect(emitted).toEqual({ Healthy: 0.3 });
    expect(inst.pendingDiagnosesCount()).toBe(0);
  });

  it('edit: shows existing images per group and can remove one', () => {
    const fixture = create('edit');
    fixture.componentRef.setInput('initialTitle', 'Old');
    fixture.componentRef.setInput('existingImages', [
      existing({ id: 'i1', magnification: '200x' }),
      existing({ id: 'i2', magnification: '400x' }),
    ]);
    fixture.detectChanges();
    const inst = fixture.componentInstance as any;
    expect(inst.existingFor('200x').length).toBe(1);
    expect(inst.existingFor('400x').length).toBe(1);

    let submitted: TestFormSubmit | null = null;
    inst.save.subscribe((s: TestFormSubmit) => (submitted = s));
    inst.removeExisting('i1');
    fixture.detectChanges();
    expect(inst.existingFor('200x').length).toBe(0);
    inst.onSubmit(new Event('submit'));
    expect(submitted).toEqual({ title: 'Old', description: '', system: 'General', newImages: [], removedImageIds: ['i1'], diagnoses: {}, questionnaire: null, nuclearPairs: [], notes: '' });
  });

  it('carries the probe system through and emits group actions for a magnification', () => {
    const fixture = create('edit');
    fixture.componentRef.setInput('canManageMarks', true);
    fixture.componentRef.setInput('initialTitle', 'X');
    fixture.componentRef.setInput('initialSystem', 'Respiratory');
    fixture.componentRef.setInput('existingImages', [existing({ id: 'i1', magnification: '200x', acceptable: true })]);
    fixture.detectChanges();
    const inst = fixture.componentInstance;
    const el = fixture.nativeElement as HTMLElement;

    // system is seeded from the input and emitted unchanged (no selector in the UI)
    let submitted: TestFormSubmit | null = null;
    inst.save.subscribe((s) => (submitted = s));
    (inst as any).onSubmit(new Event('submit'));
    expect(submitted!.system).toBe('Respiratory');

    // group mark/teach emit for the right magnification
    let group: { magnification: string; acceptable: boolean } | undefined;
    let taughtMag: string | undefined;
    inst.markGroup.subscribe((g) => (group = g));
    inst.teachGroup.subscribe((m) => (taughtMag = m));
    const byText = (t: string) => Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === t)!;
    byText('All Good').click();
    expect(group).toEqual({ magnification: '200x', acceptable: true });
    byText('Teach all').click();
    expect(taughtMag).toBe('200x');
  });

  it('group All Good / All Bad also stages newly-added (unsaved) images of that magnification', () => {
    const fixture = create('create'); // create mode: every image is new, no saved test yet
    fixture.componentRef.setInput('canManageMarks', true);
    fixture.componentRef.setInput('initialTitle', 'X');
    fixture.detectChanges();
    const inst = fixture.componentInstance as any;
    inst.onFiles({ target: { files: [new File(['x'], 'a.png')], value: '' } }, '200x');
    inst.onFiles({ target: { files: [new File(['y'], 'b.png')], value: '' } }, '400x');
    fixture.detectChanges();

    // marking is still emitted for saved images, AND new images update locally
    let group: { magnification: string; acceptable: boolean } | undefined;
    inst.markGroup.subscribe((g: { magnification: string; acceptable: boolean }) => (group = g));
    const el = fixture.nativeElement as HTMLElement;
    const groupBtn = (mag: '200x' | '400x', t: string): HTMLButtonElement =>
      Array.from(el.querySelectorAll('.img-group'))
        .find((g) => g.querySelector('.img-label')?.textContent?.includes(mag === '200x' ? '200X' : '400X'))!
        .querySelectorAll('.group-actions button')[t === 'All Good' ? 0 : 1] as HTMLButtonElement;

    groupBtn('200x', 'All Good').click();
    expect(group).toEqual({ magnification: '200x', acceptable: true });
    expect(inst.newFor('200x')[0].acceptable).toBe(true);
    expect(inst.newFor('400x')[0].acceptable).toBe(null); // other group untouched

    groupBtn('400x', 'All Bad').click();
    expect(group).toEqual({ magnification: '400x', acceptable: false });
    expect(inst.newFor('400x')[0].acceptable).toBe(false);

    // staged verdicts flow through on save
    let submitted: TestFormSubmit | null = null;
    inst.save.subscribe((s: TestFormSubmit) => (submitted = s));
    inst.onSubmit(new Event('submit'));
    expect(submitted!.newImages.map((n) => n.acceptable)).toEqual([true, false]);
  });

  it('admin per-image controls: mark emits a verdict; Teach is gated on being marked', () => {
    const fixture = create('edit');
    fixture.componentRef.setInput('canManageMarks', true);
    fixture.componentRef.setInput('existingImages', [existing({ id: 'i1', acceptable: true })]);
    fixture.detectChanges();
    const inst = fixture.componentInstance;
    let marked: { imageId: string; acceptable: boolean | null } | undefined;
    let taught: string | undefined;
    inst.markImage.subscribe((e) => (marked = e));
    inst.teachImage.subscribe((id) => (taught = id));

    const el = fixture.nativeElement as HTMLElement;
    const byText = (t: string) => Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === t)!;
    byText('Bad').click();
    expect(marked).toEqual({ imageId: 'i1', acceptable: false });
    byText('Teach').click();
    expect(taught).toBe('i1');
  });

  it('Teach is disabled for an unmarked image', () => {
    const fixture = create('edit');
    fixture.componentRef.setInput('canManageMarks', true);
    fixture.componentRef.setInput('existingImages', [existing({ id: 'i1', acceptable: null })]);
    fixture.detectChanges();
    const teachBtn = Array.from(fixture.nativeElement.querySelectorAll('button')).find(
      (b) => (b as HTMLButtonElement).textContent?.trim() === 'Teach',
    ) as HTMLButtonElement;
    expect(teachBtn.disabled).toBe(true);
  });

  it('admin can mark a newly-loaded image good/bad; the verdict rides along on submit', () => {
    const fixture = create('create');
    fixture.componentRef.setInput('canManageMarks', true);
    fixture.componentRef.setInput('initialTitle', 'S');
    fixture.detectChanges();
    const inst = fixture.componentInstance as any;
    inst.onFiles({ target: { files: [new File(['x'], 'a.png')], value: '' } }, '200x');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const good = Array.from(el.querySelectorAll('.img-mark button')).find((b) => b.textContent?.trim() === 'Good') as HTMLButtonElement;
    good.click();
    fixture.detectChanges();
    expect(el.querySelector('.mark-badge')?.textContent).toContain('Good');

    let submitted: TestFormSubmit | null = null;
    inst.save.subscribe((s: TestFormSubmit) => (submitted = s));
    inst.onSubmit(new Event('submit'));
    expect(submitted!.newImages[0]?.acceptable).toBe(true);
  });

  it('marking from the viewer also works for a newly-loaded image', () => {
    const fixture = create('create');
    fixture.componentRef.setInput('canManageMarks', true);
    fixture.detectChanges();
    const inst = fixture.componentInstance as any;
    inst.onFiles({ target: { files: [new File(['x'], 'a.png')], value: '' } }, '200x');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('.preview__open') as HTMLButtonElement).click(); // open the new image
    fixture.detectChanges();
    (el.querySelector('.viewer__mark--bad') as HTMLButtonElement).click();
    expect(inst.newFor('200x')[0].acceptable).toBe(false);
  });

  it('rejects an oversized image and blocks submit', () => {
    const fixture = create('create');
    fixture.componentRef.setInput('maxImageBytes', 10);
    fixture.detectChanges();
    const inst = fixture.componentInstance as any;
    inst.onTitle({ target: { value: 'Sample' } });
    inst.onFiles({ target: { files: [new File([new Uint8Array(50)], 'big.png')], value: '' } }, '200x');
    expect(inst.sizeError()).toContain('limit');
    expect(inst.canSubmit()).toBe(false);
  });

  it('removeNew drops a newly added image', () => {
    const fixture = create('create');
    const inst = fixture.componentInstance as any;
    inst.onFiles({ target: { files: [new File(['x'], 'a.png')], value: '' } }, '200x');
    fixture.detectChanges();
    expect(inst.newFor('200x').length).toBe(1);
    inst.removeNew(0);
    fixture.detectChanges();
    expect(inst.newFor('200x').length).toBe(0);
  });

  it('clicking a preview image opens the zoomable viewer', () => {
    const fixture = create('create');
    const inst = fixture.componentInstance as any;
    inst.onFiles({ target: { files: [new File(['x'], 'a.png')], value: '' } }, '200x');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.viewer')).toBeNull();
    (fixture.nativeElement.querySelector('.preview__open') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(inst.viewing()?.url).toBe('blob:new');
    expect(fixture.nativeElement.querySelector('.viewer')).toBeTruthy();
  });

  it('admin can mark the image from the zoom viewer (emits for the opened image)', () => {
    const fixture = create('edit');
    fixture.componentRef.setInput('canManageMarks', true);
    fixture.componentRef.setInput('existingImages', [existing({ id: 'i1', magnification: '200x', acceptable: null })]);
    fixture.detectChanges();
    const inst = fixture.componentInstance;
    let marked: { imageId: string; acceptable: boolean | null } | undefined;
    inst.markImage.subscribe((e) => (marked = e));

    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('.preview__open') as HTMLButtonElement).click(); // open i1 in the viewer
    fixture.detectChanges();
    const good = el.querySelector('.viewer__mark--good') as HTMLButtonElement;
    expect(good).toBeTruthy();
    good.click();
    expect(marked).toEqual({ imageId: 'i1', acceptable: true });
  });

  it('emits cancel', () => {
    const fixture = create('create');
    let cancelled = false;
    fixture.componentInstance.cancelled.subscribe(() => (cancelled = true));
    (fixture.nativeElement.querySelector('button.logout') as HTMLButtonElement).click();
    expect(cancelled).toBe(true);
  });
});
