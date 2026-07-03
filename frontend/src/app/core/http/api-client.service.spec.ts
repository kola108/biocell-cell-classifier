import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApiClient } from './api-client.service';

describe('ApiClient', () => {
  let api: ApiClient;
  let httpMock: HttpTestingController;
  const base = 'http://localhost:3000/v1';
  const file = new File(['x'], 'cell.png', { type: 'image/png' });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ApiClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('POST /auth/login with credentials', async () => {
    const p = api.login(base, 'mama', 'demo-admin-pw');
    const req = httpMock.expectOne(`${base}/auth/login`);
    expect(req.request.body).toEqual({ username: 'mama', password: 'demo-admin-pw' });
    req.flush({ token: 't', user: { username: 'mama', role: 'admin' } });
    await p;
  });

  it('GET /health', async () => {
    const p = api.health(base);
    const req = httpMock.expectOne(`${base}/health`);
    expect(req.request.method).toBe('GET');
    req.flush({ ok: true, modelLoaded: true, classes: ['a'], diagnosisLoaded: false, diagnosisClasses: [], nuclearLoaded: false, nuclearClasses: [], aiObservationsAvailable: false });
    await p;
  });

  it('GET /limits', async () => {
    const p = api.limits(base);
    const req = httpMock.expectOne(`${base}/limits`);
    expect(req.request.method).toBe('GET');
    req.flush({ maxUploadBytes: 5242880, maxImagesPerRequest: 20 });
    await p;
  });

  it('POST /predict with multiple images', async () => {
    const p = api.predict(base, [file, file]);
    const req = httpMock.expectOne(`${base}/predict`);
    const body = req.request.body as FormData;
    expect(body instanceof FormData).toBe(true);
    expect(body.getAll('images').length).toBe(2);
    req.flush({ results: [{ label: 'a', confidence: 1, scores: { a: 1 } }] });
    await p;
  });

  it('POST /teach with images + label', async () => {
    const p = api.teach(base, [file], 'healthy');
    const req = httpMock.expectOne(`${base}/teach`);
    expect((req.request.body as FormData).get('label')).toBe('healthy');
    req.flush({ ok: true, label: 'healthy', added: 1, exampleCount: 1 });
    await p;
  });

  it('POST /album creates a probe (images + per-image magnifications + title + description)', async () => {
    const p = api.createTest(base, [{ file, magnification: '200x', acceptable: true }, { file, magnification: '400x', acceptable: null }], 'Sample', 'desc', 'Respiratory');
    const req = httpMock.expectOne(`${base}/album`);
    const body = req.request.body as FormData;
    expect(body.get('title')).toBe('Sample');
    expect(body.get('description')).toBe('desc');
    expect(body.get('system')).toBe('Respiratory');
    expect(body.getAll('images').length).toBe(2);
    expect(body.getAll('magnifications')).toEqual(['200x', '400x']);
    expect(body.getAll('acceptables')).toEqual(['good', 'unmarked']);
    req.flush({ test: { id: 't1' } });
    await p;
  });

  it('GET /album with an owner filter', async () => {
    const p = api.listTests(base, 'user1');
    const req = httpMock.expectOne(`${base}/album?owner=user1`);
    expect(req.request.method).toBe('GET');
    req.flush({ tests: [] });
    await p;
  });

  it('GET /album/:testId/images/:imageId as a blob', async () => {
    const p = api.testImage(base, 't1', 'i1');
    const req = httpMock.expectOne(`${base}/album/t1/images/i1`);
    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob(['x']));
    await p;
  });

  it('PATCH /album/:testId edits title/description', async () => {
    const p = api.updateTest(base, 't1', { title: 'New' });
    const req = httpMock.expectOne(`${base}/album/t1`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ title: 'New' });
    req.flush({ test: { id: 't1' } });
    await p;
  });

  it('POST /album/:testId/images adds images with magnifications', async () => {
    const p = api.addTestImages(base, 't1', [{ file, magnification: '400x', acceptable: false }]);
    const req = httpMock.expectOne(`${base}/album/t1/images`);
    expect(req.request.method).toBe('POST');
    expect((req.request.body as FormData).getAll('images').length).toBe(1);
    expect((req.request.body as FormData).get('magnifications')).toBe('400x');
    expect((req.request.body as FormData).get('acceptables')).toBe('bad');
    req.flush({ test: { id: 't1' } });
    await p;
  });

  it('PATCH /album/:testId/images/:imageId/mark sets a verdict', async () => {
    const p = api.markImage(base, 't1', 'i1', true);
    const req = httpMock.expectOne(`${base}/album/t1/images/i1/mark`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ acceptable: true });
    req.flush({ test: { id: 't1' } });
    await p;
  });

  it('POST /album/:testId/images/:imageId/teach teaches one image', async () => {
    const p = api.teachImage(base, 't1', 'i1');
    const req = httpMock.expectOne(`${base}/album/t1/images/i1/teach`);
    expect(req.request.method).toBe('POST');
    req.flush({ test: { id: 't1' } });
    await p;
  });

  it('DELETE /album/:testId/images/:imageId removes one image', async () => {
    const p = api.removeTestImage(base, 't1', 'i1');
    const req = httpMock.expectOne(`${base}/album/t1/images/i1`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ test: { id: 't1' } });
    await p;
  });

  it('DELETE /album/:testId', async () => {
    const p = api.deleteTest(base, 't1');
    const req = httpMock.expectOne(`${base}/album/t1`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ ok: true });
    await p;
  });

  it('POST /album/:testId/analyze', async () => {
    const p = api.analyzeTest(base, 't1');
    const req = httpMock.expectOne(`${base}/album/t1/analyze`);
    expect(req.request.method).toBe('POST');
    req.flush({ results: [] });
    await p;
  });

  it('POST /album/:testId/images/:imageId/correct', async () => {
    const p = api.correctPrediction(base, 't1', 'i1', '400x · Good images');
    const req = httpMock.expectOne(`${base}/album/t1/images/i1/correct`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ label: '400x · Good images' });
    req.flush({ ok: true, label: '400x · Good images', result: { label: '400x · Good images', confidence: 1, scores: {} }, exampleCount: 3 });
    await p;
  });

  it('POST /album/:testId/diagnose', async () => {
    const p = api.diagnose(base, 't1');
    const req = httpMock.expectOne(`${base}/album/t1/diagnose`);
    expect(req.request.method).toBe('POST');
    req.flush({ conditions: [{ label: 'Healthy', score: 0.5 }] });
    await p;
  });

  it('POST /album/:testId/diagnose/teach', async () => {
    const p = api.teachDiagnosis(base, 't1', 'Healthy');
    const req = httpMock.expectOne(`${base}/album/t1/diagnose/teach`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ condition: 'Healthy' });
    req.flush({ ok: true, condition: 'Healthy', taught: 2 });
    await p;
  });

  it('PATCH /album/:testId/diagnoses sets hand-picked diagnoses', async () => {
    const p = api.setDiagnoses(base, 't1', { 'Liver disease': 0.5 });
    const req = httpMock.expectOne(`${base}/album/t1/diagnoses`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ diagnoses: { 'Liver disease': 0.5 } });
    req.flush({ test: { id: 't1' }, verified: true, taught: 2 });
    await p;
  });

  it('nuclear: POST a pair, DELETE a pair, GET a frame, analyze, teach', async () => {
    const f = new File(['x'], 'l.png', { type: 'image/png' });
    const add = api.addNuclearPair(base, 't1', f, f);
    let req = httpMock.expectOne(`${base}/album/t1/nuclear-pairs`);
    expect(req.request.method).toBe('POST');
    req.flush({ test: { id: 't1' } });
    await add;

    const del = api.removeNuclearPair(base, 't1', 'p1');
    req = httpMock.expectOne(`${base}/album/t1/nuclear-pairs/p1`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ test: { id: 't1' } });
    await del;

    const img = api.nuclearImage(base, 't1', 'i1');
    req = httpMock.expectOne(`${base}/album/t1/nuclear-images/i1`);
    req.flush(new Blob(['x']));
    await img;

    const an = api.analyzeNuclear(base, 't1');
    req = httpMock.expectOne(`${base}/album/t1/nuclear/analyze`);
    expect(req.request.method).toBe('POST');
    req.flush({ result: { 'Active nuclei': 0.6 }, pairs: [] });
    await an;

    const teach = api.teachNuclear(base, 't1', { 'Active nuclei': 1 });
    req = httpMock.expectOne(`${base}/album/t1/nuclear/teach`);
    expect(req.request.body).toEqual({ values: { 'Active nuclei': 1 } });
    req.flush({ ok: true, taught: 4, classes: ['Active nuclei'] });
    await teach;
  });

  it('PUT /album/:testId/questionnaire saves the questionnaire', async () => {
    const q = { sex: 'female' as const, operations: [], injuries: [], pastDiseases: [], chronicDiseases: [], complaints: [], badHabits: [], qualityOfPregnancy: [], single: {}, consent: true };
    const p = api.setQuestionnaire(base, 't1', q);
    const req = httpMock.expectOne(`${base}/album/t1/questionnaire`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(q);
    req.flush({ test: { id: 't1' } });
    await p;
  });

  it('GET /users', async () => {
    const p = api.listUsers(base);
    const req = httpMock.expectOne(`${base}/users`);
    expect(req.request.method).toBe('GET');
    req.flush({ users: [{ username: 'mama', role: 'admin' }] });
    await p;
  });

  it('POST /users creates a user', async () => {
    const p = api.createUser(base, 'bob', 'secret', 'user');
    const req = httpMock.expectOne(`${base}/users`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ username: 'bob', password: 'secret', role: 'user' });
    req.flush({ user: { username: 'bob', role: 'user', credits: 0 } });
    await p;
  });

  it('GET /auth/me returns the current user', async () => {
    const p = api.me(base);
    const req = httpMock.expectOne(`${base}/auth/me`);
    expect(req.request.method).toBe('GET');
    req.flush({ user: { username: 'mama', role: 'admin', credits: 50 } });
    expect((await p).user.credits).toBe(50);
  });

  it('PATCH /users/:username updates a user', async () => {
    const p = api.updateUser(base, 'bob', { role: 'admin' });
    const req = httpMock.expectOne(`${base}/users/bob`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ role: 'admin' });
    req.flush({ user: { username: 'bob', role: 'admin' } });
    await p;
  });

  it('DELETE /users/:username removes a user', async () => {
    const p = api.deleteUser(base, 'bob');
    const req = httpMock.expectOne(`${base}/users/bob`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ ok: true });
    await p;
  });

  it('POST /model/save', async () => {
    const p = api.saveModel(base);
    const req = httpMock.expectOne(`${base}/model/save`);
    req.flush({ ok: true, path: '/p' });
    await p;
  });

  // --- Communication ---
  it('GET /conversations', async () => {
    const p = api.listConversations(base);
    const req = httpMock.expectOne(`${base}/conversations`);
    expect(req.request.method).toBe('GET');
    req.flush({ conversations: [] });
    await p;
  });

  it('GET /messages for the current user (no target)', async () => {
    const p = api.listMessages(base);
    const req = httpMock.expectOne(`${base}/messages`);
    expect(req.request.method).toBe('GET');
    req.flush({ messages: [] });
    await p;
  });

  it('GET /messages?user= for an admin-selected conversation', async () => {
    const p = api.listMessages(base, 'user1');
    const req = httpMock.expectOne(`${base}/messages?user=user1`);
    req.flush({ messages: [] });
    await p;
  });

  it('POST /messages with body only', async () => {
    const p = api.sendMessage(base, 'hello', 'user1');
    const req = httpMock.expectOne(`${base}/messages`);
    const body = req.request.body as FormData;
    expect(body.get('body')).toBe('hello');
    expect(body.get('user')).toBe('user1');
    expect(body.get('images')).toBeNull();
    req.flush({ message: { id: 'm1' } });
    await p;
  });

  it('POST /messages with an image attachment (no target user → omitted)', async () => {
    const p = api.sendMessage(base, 'see this', undefined, file);
    const req = httpMock.expectOne(`${base}/messages`);
    const body = req.request.body as FormData;
    expect(body.get('user')).toBeNull();
    expect(body.getAll('images').length).toBe(1);
    req.flush({ message: { id: 'm1' } });
    await p;
  });

  it('GET /messages/:id/image as a blob', async () => {
    const p = api.messageImage(base, 'm1');
    const req = httpMock.expectOne(`${base}/messages/m1/image`);
    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob(['x']));
    await p;
  });

  it('POST /permission-requests', async () => {
    const p = api.requestPermission(base, 't1');
    const req = httpMock.expectOne(`${base}/permission-requests`);
    expect(req.request.body).toEqual({ testId: 't1' });
    req.flush({ message: { id: 'm1' } });
    await p;
  });

  it('POST /permission-requests/:id/resolve', async () => {
    const p = api.resolveRequest(base, 'r1', true);
    const req = httpMock.expectOne(`${base}/permission-requests/r1/resolve`);
    expect(req.request.body).toEqual({ approve: true });
    req.flush({ message: { id: 'r1' } });
    await p;
  });

  // --- Cytomorphology reference parameters (§4E etalons) ---
  it('cytomorphology-params: GET list, POST add (multipart), DELETE, GET image (blob)', async () => {
    const list = api.listCytomorphologyParams(base);
    let req = httpMock.expectOne(`${base}/cytomorphology-params`);
    expect(req.request.method).toBe('GET');
    req.flush({ params: [] });
    await list;

    const add = api.addCytomorphologyParam(base, 'Oval nuclear form', 'Smooth, symmetric outline.', file);
    req = httpMock.expectOne(`${base}/cytomorphology-params`);
    expect(req.request.method).toBe('POST');
    const body = req.request.body as FormData;
    expect(body.get('name')).toBe('Oval nuclear form');
    expect(body.get('description')).toBe('Smooth, symmetric outline.');
    expect(body.getAll('images').length).toBe(1);
    req.flush({ param: { id: 'p1', name: 'Oval nuclear form', description: 'Smooth, symmetric outline.', ext: 'png', createdAt: '2026-06-26T00:00:00.000Z' } });
    await add;

    const del = api.removeCytomorphologyParam(base, 'p1');
    req = httpMock.expectOne(`${base}/cytomorphology-params/p1`);
    expect(req.request.method).toBe('DELETE');
    req.flush({ ok: true });
    await del;

    const img = api.cytomorphologyParamImage(base, 'p1');
    req = httpMock.expectOne(`${base}/cytomorphology-params/p1/image`);
    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob(['x']));
    await img;
  });

  it('cytomorphology-params: PATCH sends only the provided fields', async () => {
    const nameOnly = api.updateCytomorphologyParam(base, 'p1', { name: 'Round nuclear form' });
    let req = httpMock.expectOne(`${base}/cytomorphology-params/p1`);
    expect(req.request.method).toBe('PATCH');
    let body = req.request.body as FormData;
    expect(body.get('name')).toBe('Round nuclear form');
    expect(body.has('description')).toBe(false);
    expect(body.has('images')).toBe(false);
    req.flush({ param: { id: 'p1', name: 'Round nuclear form', description: '', ext: 'png', createdAt: '2026-06-26T00:00:00.000Z' } });
    await nameOnly;

    const withImage = api.updateCytomorphologyParam(base, 'p1', { description: 'New description.', image: file });
    req = httpMock.expectOne(`${base}/cytomorphology-params/p1`);
    body = req.request.body as FormData;
    expect(body.has('name')).toBe(false);
    expect(body.get('description')).toBe('New description.');
    expect(body.getAll('images').length).toBe(1);
    req.flush({ param: { id: 'p1', name: 'Round nuclear form', description: 'New description.', ext: 'png', createdAt: '2026-06-26T00:00:00.000Z' } });
    await withImage;
  });
});
