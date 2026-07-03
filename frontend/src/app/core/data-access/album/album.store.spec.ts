import { TestBed } from '@angular/core/testing';
import { AlbumStore } from './album.store';
import { ApiClient } from '../../http/api-client.service';
import type { AlbumImage, AlbumTest } from '../../http/api.types';

const makeImage = (over: Partial<AlbumImage> = {}): AlbumImage => ({
  id: 'i1',
  ext: 'png',
  bytes: 1,
  magnification: '200x',
  acceptable: null,
  taughtAt: null,
  diagnosisTaughtAt: null,
  ...over,
});

const makeTest = (over: Partial<AlbumTest> = {}): AlbumTest => ({
  id: 't1',
  owner: 'mama',
  title: 'A',
  description: 'd',
  system: 'General',
  createdAt: '2026-06-18T13:00:00.000Z',
  updatedAt: '2026-06-18T13:00:00.000Z',
  images: [makeImage()],
  diagnosisAllowed: false,
  diagnoses: {},
  nuclearPairs: [],
  ...over,
});

const upload = (mag: '200x' | '400x' = '200x') => ({ file: new File(['x'], 'a.png'), magnification: mag, acceptable: null });

function setup(api: Partial<ApiClient>): AlbumStore {
  TestBed.configureTestingModule({ providers: [{ provide: ApiClient, useValue: api }] });
  return TestBed.inject(AlbumStore);
}

describe('AlbumStore', () => {
  beforeEach(() => {
    (URL as any).createObjectURL = vi.fn(() => 'blob:x');
    (URL as any).revokeObjectURL = vi.fn();
  });

  it('load populates tests (metadata only — no per-test image fetch)', async () => {
    const testImage = vi.fn(() => Promise.resolve(new Blob(['x'])));
    const store = setup({ listTests: () => Promise.resolve({ tests: [makeTest()] }), testImage });
    await store.load();
    expect(store.tests().length).toBe(1);
    expect(testImage).not.toHaveBeenCalled();
  });

  it('loads upload limits from the API', async () => {
    const store = setup({
      listTests: () => Promise.resolve({ tests: [] }),
      limits: () => Promise.resolve({ maxUploadBytes: 1234, maxImagesPerRequest: 7 }),
    });
    await store.load();
    expect(store.maxUploadBytes()).toBe(1234);
    expect(store.maxImagesPerRequest()).toBe(7);
  });

  it('load records an error on failure', async () => {
    const store = setup({ listTests: () => Promise.reject({ status: 0 }) });
    await store.load();
    expect(store.error()).toBeTruthy();
  });

  it('create posts the images (with magnifications) then reloads', async () => {
    const createTest = vi.fn(() => Promise.resolve({ test: makeTest() }));
    const store = setup({ createTest, listTests: () => Promise.resolve({ tests: [makeTest()] }) });
    expect(await store.create('Title', 'desc', 'Blood', [upload('400x')])).toBe(true);
    expect(createTest).toHaveBeenCalledWith(expect.any(String), [upload('400x')], 'Title', 'desc', 'Blood');
    expect(store.tests().length).toBe(1);
  });

  it('create persists staged diagnoses on the new probe', async () => {
    const createTest = vi.fn(() => Promise.resolve({ test: makeTest({ id: 'new1' }) }));
    const setDiagnoses = vi.fn(() => Promise.resolve({ test: makeTest({ id: 'new1' }), verified: true, taught: 2 }));
    const store = setup({ createTest, setDiagnoses, listTests: () => Promise.resolve({ tests: [] }) });
    await store.create('Title', 'desc', 'Blood', [upload('400x')], { 'Liver disease': 0.5 });
    expect(setDiagnoses).toHaveBeenCalledWith(expect.any(String), 'new1', { 'Liver disease': 0.5 });
  });

  it('create persists a staged questionnaire on the new probe', async () => {
    const createTest = vi.fn(() => Promise.resolve({ test: makeTest({ id: 'new1' }) }));
    const setQuestionnaire = vi.fn(() => Promise.resolve({ test: makeTest({ id: 'new1' }) }));
    const store = setup({ createTest, setQuestionnaire, listTests: () => Promise.resolve({ tests: [] }) });
    const q = { sex: 'female' as const, operations: [], injuries: [], pastDiseases: [], chronicDiseases: [], complaints: [], badHabits: [], qualityOfPregnancy: [], single: {}, consent: true };
    await store.create('Title', 'desc', 'Blood', [upload('400x')], {}, q);
    expect(setQuestionnaire).toHaveBeenCalledWith(expect.any(String), 'new1', q);
  });

  it('create applies admin specialist notes after the probe is created', async () => {
    const createTest = vi.fn(() => Promise.resolve({ test: makeTest({ id: 'new1' }) }));
    const setNotes = vi.fn(() => Promise.resolve({ test: makeTest({ id: 'new1' }) }));
    const store = setup({ createTest, setNotes, listTests: () => Promise.resolve({ tests: [] }) });
    await store.create('Title', 'desc', 'Blood', [upload('400x')], {}, null, [], 'specialist note');
    expect(setNotes).toHaveBeenCalledWith(expect.any(String), 'new1', 'specialist note');
  });

  it('create skips notes when blank', async () => {
    const createTest = vi.fn(() => Promise.resolve({ test: makeTest({ id: 'new1' }) }));
    const setNotes = vi.fn(() => Promise.resolve({ test: makeTest({ id: 'new1' }) }));
    const store = setup({ createTest, setNotes, listTests: () => Promise.resolve({ tests: [] }) });
    await store.create('Title', 'desc', 'Blood', [upload('400x')], {}, null, [], '   ');
    expect(setNotes).not.toHaveBeenCalled();
  });

  it('create uploads nuclear pairs staged during creation, after the probe exists', async () => {
    const createTest = vi.fn(() => Promise.resolve({ test: makeTest({ id: 'new1' }) }));
    const addNuclearPair = vi.fn(() => Promise.resolve({ test: makeTest({ id: 'new1' }) }));
    const store = setup({ createTest, addNuclearPair, listTests: () => Promise.resolve({ tests: [] }) });
    const f = new File(['x'], 'nuclear.png', { type: 'image/png' });
    await store.create('Title', 'desc', 'Blood', [upload('400x')], {}, null, [{ left: f, right: f }]);
    expect(addNuclearPair).toHaveBeenCalledWith(expect.any(String), 'new1', f, f);
  });

  it('create is a no-op without images or title', async () => {
    const createTest = vi.fn();
    const store = setup({ createTest });
    expect(await store.create('T', 'd', 'General', [])).toBe(false);
    expect(await store.create('   ', 'd', 'General', [upload()])).toBe(false);
    expect(createTest).not.toHaveBeenCalled();
  });

  it('update patches text, adds new images, removes flagged ones, then reloads', async () => {
    const updateTest = vi.fn(() => Promise.resolve({ test: makeTest() }));
    const addTestImages = vi.fn(() => Promise.resolve({ test: makeTest() }));
    const removeTestImage = vi.fn(() => Promise.resolve({ test: makeTest() }));
    const store = setup({ updateTest, addTestImages, removeTestImage, listTests: () => Promise.resolve({ tests: [makeTest()] }) });
    expect(await store.update('t1', 'New', 'd', 'Respiratory', [upload('400x')], ['i9'])).toBe(true);
    expect(updateTest).toHaveBeenCalledWith(expect.any(String), 't1', { title: 'New', description: 'd', system: 'Respiratory' });
    expect(removeTestImage).toHaveBeenCalled();
    expect(addTestImages).toHaveBeenCalledWith(expect.any(String), 't1', [upload('400x')]);
  });

  it('loadImagesFor builds object URLs with per-image metadata; clearEditImages resets', async () => {
    const store = setup({ testImage: () => Promise.resolve(new Blob(['x'])) });
    await store.loadImagesFor(makeTest({ images: [makeImage({ id: 'i1', magnification: '400x', acceptable: true }), makeImage({ id: 'i2' })] }));
    expect(store.editImages().length).toBe(2);
    expect(store.editImages()[0]?.magnification).toBe('400x');
    expect(store.editImages()[0]?.acceptable).toBe(true);
    store.clearEditImages();
    expect(store.editImages().length).toBe(0);
  });

  it('remove deletes and drops it from state', async () => {
    const store = setup({ listTests: () => Promise.resolve({ tests: [makeTest()] }), deleteTest: () => Promise.resolve({ ok: true }) });
    await store.load();
    await store.remove('t1');
    expect(store.tests().length).toBe(0);
  });

  it('markImage updates the image verdict in state', async () => {
    const marked = makeTest({ images: [makeImage({ acceptable: true })] });
    const store = setup({ listTests: () => Promise.resolve({ tests: [makeTest()] }), markImage: () => Promise.resolve({ test: marked }) });
    await store.load();
    await store.markImage('t1', 'i1', true);
    expect(store.tests()[0]?.images[0]?.acceptable).toBe(true);
  });

  it('teachImage stamps the image taught and sets a message', async () => {
    const taught = makeTest({ images: [makeImage({ acceptable: true, taughtAt: '2026-06-20T10:00:00.000Z' })] });
    const store = setup({
      listTests: () => Promise.resolve({ tests: [makeTest({ images: [makeImage({ acceptable: true })] })] }),
      teachImage: () => Promise.resolve({ test: taught }),
    });
    await store.load();
    await store.teachImage('t1', 'i1');
    expect(store.tests()[0]?.images[0]?.taughtAt).toBeTruthy();
    expect(store.message()).toContain('taught');
    store.clearMessage();
    expect(store.message()).toBeNull();
  });

  it('markGroup marks every image of a magnification; teachGroup teaches the marked ones', async () => {
    const test = makeTest({
      images: [makeImage({ id: 'a', magnification: '200x' }), makeImage({ id: 'b', magnification: '200x' }), makeImage({ id: 'c', magnification: '400x' })],
    });
    const markImage = vi.fn(() => Promise.resolve({ test }));
    const teachImage = vi.fn(() => Promise.resolve({ test }));
    const store = setup({ listTests: () => Promise.resolve({ tests: [test] }), markImage, teachImage });
    await store.load();
    await store.markGroup('t1', '200x', true);
    expect(markImage).toHaveBeenCalledTimes(2); // only the two 200x images

    // mark the 200x images so teachGroup has something to teach
    test.images[0]!.acceptable = true;
    test.images[1]!.acceptable = true;
    await store.teachGroup('t1', '200x');
    expect(teachImage).toHaveBeenCalledTimes(2);
  });

  it('loadLearning groups taught images by system × magnification × verdict', async () => {
    const tests = [
      makeTest({
        id: 't1',
        system: 'Respiratory',
        images: [makeImage({ id: 'a', magnification: '200x', acceptable: true, taughtAt: 'x' }), makeImage({ id: 'b', magnification: '400x', acceptable: false, taughtAt: 'x' }), makeImage({ id: 'c', acceptable: null })],
      }),
    ];
    const store = setup({ listTests: () => Promise.resolve({ tests }), testImage: () => Promise.resolve(new Blob(['x'])) });
    await store.load();
    await store.loadLearning();
    const labels = store.learning().map((c) => c.label);
    expect(labels).toEqual(['Respiratory · 200x · Good images', 'Respiratory · 400x · Bad images']);
    expect(store.learning()[0]?.images.length).toBe(1);
    store.clearLearning();
    expect(store.learning().length).toBe(0);
  });

  it('loadLearning groups diagnosis-taught images by condition (fit > 0 only)', async () => {
    const tests = [
      makeTest({
        id: 't1',
        diagnoses: { 'Liver diseases': 0.5, 'Cardiovascular system diseases': 0.3, Healthy: 0 },
        images: [makeImage({ id: 'a', acceptable: true, diagnosisTaughtAt: 'x' }), makeImage({ id: 'b', acceptable: true, diagnosisTaughtAt: 'x' })],
      }),
    ];
    const store = setup({ listTests: () => Promise.resolve({ tests }), testImage: () => Promise.resolve(new Blob(['x'])) });
    await store.load();
    await store.loadLearning();
    // sorted alphabetically; Healthy (fit 0) excluded
    expect(store.diagnosisLearning().map((c) => c.condition)).toEqual(['Cardiovascular system diseases', 'Liver diseases']);
    expect(store.diagnosisLearning()[0]?.images.length).toBe(2);
    store.clearLearning();
    expect(store.diagnosisLearning().length).toBe(0);
  });

  it('analyze stores per-image results; clearAnalysis resets', async () => {
    const store = setup({
      analyzeTest: () => Promise.resolve({ results: [{ imageId: 'i1', magnification: '200x', label: 'healthy', confidence: 0.9, scores: { healthy: 0.9 } }] }),
      listTests: () => Promise.resolve({ tests: [makeTest()] }),
    });
    await store.analyze(makeTest());
    expect(store.analysis()?.results.length).toBe(1);
    store.clearAnalysis();
    expect(store.analysis()).toBeNull();
  });

  it('correct re-teaches an image, replaces that result and sets a message', async () => {
    const correctPrediction = vi.fn(() =>
      Promise.resolve({ ok: true, label: 'X', result: { label: 'X', confidence: 0.95, scores: { X: 0.95 } }, exampleCount: 5 }),
    );
    const store = setup({
      analyzeTest: () => Promise.resolve({ results: [{ imageId: 'i1', label: 'A', confidence: 0.6, scores: { A: 0.6, X: 0.4 } }] }),
      listTests: () => Promise.resolve({ tests: [makeTest()] }),
      correctPrediction,
    });
    await store.analyze(makeTest());
    await store.correct('i1', 0, 'X');
    expect(correctPrediction).toHaveBeenCalledWith(expect.any(String), 't1', 'i1', 'X');
    expect(store.analysis()?.results[0]?.label).toBe('X');
    expect(store.message()).toContain('Corrected');
  });

  it('markGroup / teachGroup are no-ops for an unknown test', async () => {
    const markImage = vi.fn();
    const teachImage = vi.fn();
    const store = setup({ markImage, teachImage });
    await store.markGroup('nope', '200x', true);
    await store.teachGroup('nope', '200x');
    expect(markImage).not.toHaveBeenCalled();
    expect(teachImage).not.toHaveBeenCalled();
  });

  it('markGroup marks each image of a magnification, and is a no-op for a missing test', async () => {
    const t = makeTest({ images: [makeImage({ id: 'i1', magnification: '200x' }), makeImage({ id: 'i3', magnification: '400x' })] });
    const markImage = vi.fn(() => Promise.resolve({ test: t }));
    const store = setup({ listTests: () => Promise.resolve({ tests: [t] }), markImage });
    await store.load();
    await store.markGroup('t1', '200x', true);
    expect(markImage).toHaveBeenCalledTimes(1); // only the 200x image
    await store.markGroup('missing', '200x', true);
    expect(markImage).toHaveBeenCalledTimes(1); // unchanged
  });

  it('teachGroup teaches only the marked images of a magnification', async () => {
    const t = makeTest({
      images: [
        makeImage({ id: 'i1', magnification: '200x', acceptable: true }),
        makeImage({ id: 'i2', magnification: '200x', acceptable: null }),
        makeImage({ id: 'i3', magnification: '400x', acceptable: true }),
      ],
    });
    const teachImage = vi.fn(() => Promise.resolve({ test: t }));
    const store = setup({ listTests: () => Promise.resolve({ tests: [t] }), teachImage });
    await store.load();
    await store.teachGroup('t1', '200x');
    expect(teachImage).toHaveBeenCalledTimes(1); // only i1 (200x + marked); skips i2 (unmarked) and i3 (400x)
  });

  it('diagnose stores the per-condition result; clearDiagnosis resets', async () => {
    const store = setup({ diagnose: () => Promise.resolve({ conditions: [{ label: 'Healthy', score: 0.9 }] }) });
    await store.diagnose(makeTest());
    expect(store.diagnosis()?.conditions.length).toBe(1);
    store.clearDiagnosis();
    expect(store.diagnosis()).toBeNull();
  });

  it('teachDiagnosis sets a message', async () => {
    const store = setup({ teachDiagnosis: () => Promise.resolve({ ok: true, condition: 'Healthy', taught: 3 }) });
    await store.teachDiagnosis('t1', 'Healthy');
    expect(store.message()).toContain('Healthy');
  });

  it('diagnose records an error on failure', async () => {
    const store = setup({ diagnose: () => Promise.reject({ status: 409 }) });
    await store.diagnose(makeTest());
    expect(store.error()).toBeTruthy();
  });

  it('setDiagnoses replaces the test and reports teaching when verified', async () => {
    const updated = makeTest({ id: 't1', diagnoses: { 'Liver disease': 0.5 } });
    const store = setup({
      listTests: () => Promise.resolve({ tests: [makeTest({ id: 't1' })] }),
      setDiagnoses: () => Promise.resolve({ test: updated, verified: true, taught: 4 }),
    });
    await store.load();
    await store.setDiagnoses('t1', { 'Liver disease': 0.5 });
    expect(store.message()).toContain('Diagnosis model');
    expect(store.tests().find((t) => t.id === 't1')?.diagnoses).toEqual({ 'Liver disease': 0.5 });
  });

  it('setDiagnoses tells the admin to verify first when the probe is not all-good', async () => {
    const store = setup({ setDiagnoses: () => Promise.resolve({ test: makeTest({ id: 't1' }), verified: false, taught: 0 }) });
    await store.setDiagnoses('t1', { 'Liver disease': 0.5 });
    expect(store.message()).toContain('Mark every image good');
  });

  it('setDiagnoses records an error on failure', async () => {
    const store = setup({ setDiagnoses: () => Promise.reject({ status: 400 }) });
    await store.setDiagnoses('t1', {});
    expect(store.error()).toBeTruthy();
  });

  it('loadImagesFor resolves nuclear pair preview URLs', async () => {
    const pair = { id: 'p1', left: { id: 'l1', ext: 'png', bytes: 1 }, right: { id: 'r1', ext: 'png', bytes: 1 }, createdAt: '2026-06-18T13:00:00.000Z', result: null };
    const store = setup({ testImage: () => Promise.resolve(new Blob(['x'])), nuclearImage: () => Promise.resolve(new Blob(['y'])) });
    await store.loadImagesFor(makeTest({ images: [], nuclearPairs: [pair] }));
    expect(store.editNuclearPairs().length).toBe(1);
    expect(store.editNuclearPairs()[0]?.leftUrl).toBeTruthy();
  });

  it('addNuclearPair + removeNuclearPair replace the test and reload previews', async () => {
    const withPair = makeTest({ id: 't1', nuclearPairs: [{ id: 'p1', left: { id: 'l1', ext: 'png', bytes: 1 }, right: { id: 'r1', ext: 'png', bytes: 1 }, createdAt: '2026-06-18T13:00:00.000Z', result: null }] });
    const addNuclearPair = vi.fn(() => Promise.resolve({ test: withPair }));
    const removeNuclearPair = vi.fn(() => Promise.resolve({ test: makeTest({ id: 't1' }) }));
    const store = setup({ addNuclearPair, removeNuclearPair, nuclearImage: () => Promise.resolve(new Blob(['y'])) });
    const f = new File(['x'], 'a.png');
    await store.addNuclearPair('t1', f, f);
    expect(addNuclearPair).toHaveBeenCalled();
    expect(store.editNuclearPairs().length).toBe(1);
    await store.removeNuclearPair('t1', 'p1');
    expect(store.editNuclearPairs().length).toBe(0);
  });

  it('analyzeNuclear stores the result; clearNuclearResult resets it', async () => {
    const store = setup({ analyzeNuclear: () => Promise.resolve({ result: { 'Active nuclei': 0.7, 'Passive nuclei': 0.3 }, pairs: [] }) });
    await store.analyzeNuclear(makeTest());
    expect(store.nuclearResult()?.result['Active nuclei']).toBe(0.7);
    // 70% activity maps onto the reference curve's aging branch ≈ 27 years.
    expect(store.nuclearBiologicalAge()).toBe(27);
    store.clearNuclearResult();
    expect(store.nuclearResult()).toBeNull();
    expect(store.nuclearBiologicalAge()).toBeNull();
  });

  it('analyzeNuclear records an error on failure', async () => {
    const store = setup({ analyzeNuclear: () => Promise.reject({ status: 402 }) });
    await store.analyzeNuclear(makeTest());
    expect(store.error()).toBeTruthy();
  });

  it('teachNuclear sets a message and persists the weights on the probe', async () => {
    const weighted = makeTest({ id: 't1', nuclearWeights: { 'Active nuclei': 0.6, 'Passive nuclei': 0.4 } });
    const store = setup({
      listTests: () => Promise.resolve({ tests: [makeTest({ id: 't1' })] }),
      teachNuclear: () => Promise.resolve({ ok: true, taught: 6, classes: ['Active nuclei'], test: weighted }),
    });
    await store.load();
    await store.teachNuclear('t1', { 'Active nuclei': 0.6, 'Passive nuclei': 0.4 });
    expect(store.message()).toBeTruthy();
    expect(store.tests().find((t) => t.id === 't1')?.nuclearWeights).toEqual({ 'Active nuclei': 0.6, 'Passive nuclei': 0.4 });
  });

  it('addNuclearPair records an error on failure', async () => {
    const store = setup({ addNuclearPair: () => Promise.reject({ status: 400 }) });
    await store.addNuclearPair('t1', new File(['x'], 'a.png'), new File(['x'], 'b.png'));
    expect(store.error()).toBeTruthy();
  });

  it('addNuclearPair surfaces an error when the new pair’s frames cannot be fetched back', async () => {
    const withPair = makeTest({ id: 't1', nuclearPairs: [{ id: 'p1', left: { id: 'l1', ext: 'png', bytes: 1 }, right: { id: 'r1', ext: 'png', bytes: 1 }, createdAt: 'x', result: null }] });
    const store = setup({ addNuclearPair: () => Promise.resolve({ test: withPair }), nuclearImage: () => Promise.reject(new Error('gone')) });
    await store.addNuclearPair('t1', new File(['x'], 'a.png'), new File(['x'], 'b.png'));
    expect(store.editNuclearPairs().length).toBe(0);
    expect(store.error()).toBeTruthy();
  });

  it('removeNuclearPair records an error on failure', async () => {
    const store = setup({ removeNuclearPair: () => Promise.reject({ status: 404 }) });
    await store.removeNuclearPair('t1', 'p1');
    expect(store.error()).toBeTruthy();
  });

  it('teachNuclear records an error on failure', async () => {
    const store = setup({ teachNuclear: () => Promise.reject({ status: 403 }) });
    await store.teachNuclear('t1', { 'Active nuclei': 1 });
    expect(store.error()).toBeTruthy();
  });

  it('loadImagesFor skips a nuclear pair whose frames cannot be read', async () => {
    const pair = { id: 'p1', left: { id: 'l1', ext: 'png', bytes: 1 }, right: { id: 'r1', ext: 'png', bytes: 1 }, createdAt: 'x', result: null };
    const store = setup({ testImage: () => Promise.resolve(new Blob(['x'])), nuclearImage: () => Promise.reject(new Error('gone')) });
    await store.loadImagesFor(makeTest({ images: [], nuclearPairs: [pair] }));
    expect(store.editNuclearPairs().length).toBe(0);
  });

  it('setQuestionnaire replaces the test and sets a message', async () => {
    const q = { sex: 'female' as const, operations: [], injuries: [], pastDiseases: [], chronicDiseases: [], complaints: [], badHabits: [], qualityOfPregnancy: [], single: {}, consent: true };
    const updated = makeTest({ id: 't1', questionnaire: { ...q } });
    const store = setup({
      listTests: () => Promise.resolve({ tests: [makeTest({ id: 't1' })] }),
      setQuestionnaire: () => Promise.resolve({ test: updated }),
    });
    await store.load();
    await store.setQuestionnaire('t1', q);
    expect(store.message()).toBeTruthy();
    expect(store.tests().find((t) => t.id === 't1')?.questionnaire?.sex).toBe('female');
  });

  it('setQuestionnaire records an error on failure', async () => {
    const q = { sex: 'female' as const, operations: [], injuries: [], pastDiseases: [], chronicDiseases: [], complaints: [], badHabits: [], qualityOfPregnancy: [], single: {}, consent: true };
    const store = setup({ setQuestionnaire: () => Promise.reject({ status: 400 }) });
    await store.setQuestionnaire('t1', q);
    expect(store.error()).toBeTruthy();
  });

  it('saveReport replaces the test, sets a message, returns true', async () => {
    const report = { patientName: 'P', sex: null, age: 40, diseases: [], nucleiActivePercent: null, biologicalAge: null, notes: '' };
    const updated = makeTest({ id: 't1', report });
    const store = setup({
      listTests: () => Promise.resolve({ tests: [makeTest({ id: 't1' })] }),
      saveReport: () => Promise.resolve({ test: updated }),
    });
    await store.load();
    const ok = await store.saveReport('t1', report);
    expect(ok).toBe(true);
    expect(store.message()).toBeTruthy();
    expect(store.tests().find((t) => t.id === 't1')?.report?.patientName).toBe('P');
  });

  it('saveReport returns false + records an error on failure', async () => {
    const report = { patientName: 'P', sex: null, age: 40, diseases: [], nucleiActivePercent: null, biologicalAge: null, notes: '' };
    const store = setup({ saveReport: () => Promise.reject({ status: 400 }) });
    expect(await store.saveReport('t1', report)).toBe(false);
    expect(store.error()).toBeTruthy();
  });

  it('setNotes replaces the test and sets a message', async () => {
    const updated = makeTest({ id: 't1', notes: 'Reviewed by specialist.' });
    const store = setup({
      listTests: () => Promise.resolve({ tests: [makeTest({ id: 't1' })] }),
      setNotes: () => Promise.resolve({ test: updated }),
    });
    await store.load();
    await store.setNotes('t1', 'Reviewed by specialist.');
    expect(store.message()).toBeTruthy();
    expect(store.tests().find((t) => t.id === 't1')?.notes).toBe('Reviewed by specialist.');
  });

  it('setNotes records an error on failure', async () => {
    const store = setup({ setNotes: () => Promise.reject({ status: 403 }) });
    await store.setNotes('t1', 'x');
    expect(store.error()).toBeTruthy();
  });

  it('aiAnalyze (§4E) saves the result on aiAnalysis() and replaces the test', async () => {
    const aiObservations = {
      cytology: { summary: 'note', available: true, images: [] },
      nuclear: { summary: 'note', available: true },
      ph: { summary: 'note', available: true },
      questionnaire: { summary: 'note', available: true },
      synthesis: 'overall',
      caveat: 'not a diagnosis',
      generatedAt: '2026-06-26T00:00:00.000Z',
    };
    const updated = makeTest({ id: 't1', aiObservations });
    const store = setup({
      listTests: () => Promise.resolve({ tests: [makeTest({ id: 't1' })] }),
      aiAnalyze: () => Promise.resolve({ test: updated }),
    });
    await store.load();
    await store.aiAnalyze(makeTest({ id: 't1' }));
    expect(store.aiAnalysis()?.observations.synthesis).toBe('overall');
    expect(store.tests().find((t) => t.id === 't1')?.aiObservations?.synthesis).toBe('overall');
    expect(store.isAiAnalyzing()).toBe(false);
  });

  it('aiAnalyze records an error on failure and leaves aiAnalysis() null', async () => {
    const store = setup({ aiAnalyze: () => Promise.reject({ status: 503 }) });
    await store.aiAnalyze(makeTest({ id: 't1' }));
    expect(store.aiAnalysis()).toBeNull();
    expect(store.error()).toBeTruthy();
    expect(store.isAiAnalyzing()).toBe(false);
  });

  it('correct is a no-op when there is no analysis open', async () => {
    const correctPrediction = vi.fn();
    const store = setup({ correctPrediction });
    await store.correct('i1', 0, 'X');
    expect(correctPrediction).not.toHaveBeenCalled();
  });

  it('markImage records an error on failure', async () => {
    const store = setup({ markImage: () => Promise.reject({ status: 400 }) });
    await store.markImage('t1', 'i1', true);
    expect(store.error()).toBeTruthy();
  });

  it('teachImage records an error on failure', async () => {
    const store = setup({ teachImage: () => Promise.reject({ status: 400 }) });
    await store.teachImage('t1', 'i1');
    expect(store.error()).toBeTruthy();
  });

  it('correct records an error on failure', async () => {
    const store = setup({
      analyzeTest: () => Promise.resolve({ results: [{ imageId: 'i1', label: 'A', confidence: 0.6, scores: { A: 0.6 } }] }),
      listTests: () => Promise.resolve({ tests: [makeTest()] }),
      correctPrediction: () => Promise.reject({ status: 400 }),
    });
    await store.analyze(makeTest());
    await store.correct('i1', 0, 'X');
    expect(store.error()).toBeTruthy();
  });
});
