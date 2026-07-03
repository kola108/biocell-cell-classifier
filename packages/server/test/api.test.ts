import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp, type AppOptions } from '../src/app.js';
import type { MlService, Prediction } from '../src/ml.js';
import type { AuthService } from '../src/auth-service.js';
import type { AlbumService, AlbumTest, CreateTestInput, NewImage, NewNuclearPair, Questionnaire, StoredImage, UpdateTestInput } from '../src/album-service.js';
import type { PublicUser, UserService } from '../src/user-service.js';
import type { CreditEntry, CreditLedgerService } from '../src/credit-ledger-service.js';
import type { PhysiologyEdge, PhysiologyService } from '../src/physiology.js';
import type { CytomorphologyParam, CytomorphologyParamPatch, CytomorphologyService } from '../src/cytomorphology-service.js';
import type { AiObservationService, AiObservations, ObservationInput } from '../src/ai-observation.js';

class FakePhysiology implements PhysiologyService {
  edges: PhysiologyEdge[] = [];
  async init(): Promise<void> {
    /* nothing to load for the fake */
  }
  getEdges(): PhysiologyEdge[] {
    return this.edges;
  }
  async setEdges(edges: PhysiologyEdge[]): Promise<PhysiologyEdge[]> {
    this.edges = edges;
    return edges;
  }
}

/** Canned, always-succeeding AI observations — no real API key needed to run tests. */
class FakeAi implements AiObservationService {
  available = true;
  failSection = false;
  /** Records the last input the route built, so tests can assert on cytology wiring. */
  lastInput: ObservationInput | null = null;

  async generate(input: ObservationInput): Promise<AiObservations> {
    this.lastInput = input;
    return {
      cytology: this.failSection
        ? { summary: '', available: false, images: [] }
        : { summary: 'cytology note', available: true, images: [{ imageId: 'img1', magnification: '200x', findings: [{ name: 'oval', percent: 80 }] }] },
      nuclear: { summary: 'nuclear note', available: true },
      ph: { summary: 'ph note', available: true },
      questionnaire: { summary: 'questionnaire note', available: true },
      synthesis: 'overall summary',
      caveat: 'not a diagnosis',
      generatedAt: '2026-06-26T00:00:00.000Z',
    };
  }
}

/** In-memory cytomorphology reference parameters — no disk I/O needed to run tests. */
class FakeCytomorphology implements CytomorphologyService {
  params: CytomorphologyParam[] = [];
  private images = new Map<string, Buffer>();

  async init(): Promise<void> {
    /* nothing to load for the fake */
  }
  async list(): Promise<CytomorphologyParam[]> {
    return this.params;
  }
  async add(name: string, description: string, file: { data: Buffer; ext: string }): Promise<CytomorphologyParam> {
    const param: CytomorphologyParam = { id: randomUUID(), name, description, ext: file.ext, createdAt: '2026-06-26T00:00:00.000Z' };
    this.params.push(param);
    this.images.set(param.id, file.data);
    return param;
  }
  async update(id: string, patch: CytomorphologyParamPatch): Promise<CytomorphologyParam | null> {
    const index = this.params.findIndex((p) => p.id === id);
    if (index < 0) return null;
    const existing = this.params[index]!;
    if (patch.file) {
      this.images.set(id, patch.file.data);
    }
    const updated: CytomorphologyParam = {
      ...existing,
      name: patch.name ?? existing.name,
      description: patch.description ?? existing.description,
      ext: patch.file?.ext ?? existing.ext,
    };
    this.params[index] = updated;
    return updated;
  }
  async remove(id: string): Promise<void> {
    this.params = this.params.filter((p) => p.id !== id);
    this.images.delete(id);
  }
  async getImage(id: string): Promise<{ ext: string; data: Buffer } | null> {
    const param = this.params.find((p) => p.id === id);
    if (!param) return null;
    return { ext: param.ext, data: this.images.get(id) ?? Buffer.from('img') };
  }
}
import type {
  ChatMessage,
  CommunicationService,
  ConversationSummary,
  CreateRequestInput,
  SendMessageInput,
} from '../src/communication-service.js';
import type { Role } from '../src/users.js';

const ADMIN_TOKEN = 'admin-token';
const USER_TOKEN = 'user-token';
const USER2_TOKEN = 'user2-token';

const baseOpts = (over: Partial<AppOptions> = {}): AppOptions => ({
  maxUploadBytes: 5 * 1024 * 1024,
  maxImagesPerRequest: 20,
  allowedOrigins: [],
  rateLimit: { windowMs: 60_000, max: 10_000 },
  ...over,
});

const fakeAuth: AuthService = {
  async login(username, password) {
    if (username === 'mama' && password === 'demo-admin-pw') {
      return { token: ADMIN_TOKEN, user: { username: 'mama', role: 'admin', credits: 0 } };
    }
    if (username === 'user1' && password === 'user1') {
      return { token: USER_TOKEN, user: { username: 'user1', role: 'user', credits: 0 } };
    }
    return null;
  },
  async verify(token) {
    if (token === ADMIN_TOKEN) return { username: 'mama', role: 'admin' };
    if (token === USER_TOKEN) return { username: 'user1', role: 'user' };
    if (token === USER2_TOKEN) return { username: 'user2', role: 'user' };
    return null;
  },
};

class FakeMl implements MlService {
  modelLoaded = true;
  taught: { label: string; ext: string }[] = [];
  taughtImages: Buffer[] = [];
  getClasses(): string[] {
    return ['healthy', 'abnormal'];
  }
  getExampleCounts(): Record<string, number> {
    return { healthy: this.taught.filter((t) => t.label === 'healthy').length, abnormal: 1 };
  }
  async teach(image: Buffer, label: string, ext: string): Promise<{ label: string; exampleCount: number }> {
    this.taught.push({ label, ext });
    this.taughtImages.push(image);
    return { label, exampleCount: this.taught.length };
  }
  async predict(): Promise<Prediction> {
    return { label: 'healthy', confidence: 0.91, scores: { healthy: 0.91, abnormal: 0.09 } };
  }
  async save(): Promise<{ path: string }> {
    return { path: '/fake/model.json' };
  }
  async load(): Promise<{ classes: string[] }> {
    return { classes: this.getClasses() };
  }
  // --- diagnosis ---
  diagnosisLoaded = true;
  taughtDiagnosis: { condition: string; ext: string }[] = [];
  getDiagnosisClasses(): string[] {
    return ['Healthy', 'Liver diseases', 'Malignant neoplasm'];
  }
  async teachDiagnosis(_image: Buffer, condition: string, ext: string): Promise<{ condition: string; exampleCount: number }> {
    this.taughtDiagnosis.push({ condition, ext });
    return { condition, exampleCount: this.taughtDiagnosis.length };
  }
  async teachDiagnosisBatch(_image: Buffer, ext: string, entries: { label: string; count: number }[]): Promise<void> {
    for (const e of entries) {
      for (let i = 0; i < e.count; i++) this.taughtDiagnosis.push({ condition: e.label, ext });
    }
  }
  async diagnose(): Promise<Prediction> {
    return {
      label: 'Malignant neoplasm',
      confidence: 0.85,
      scores: { Healthy: 0.4, 'Liver diseases': 0.6, 'Malignant neoplasm': 0.85 },
    };
  }
  nuclearLoaded = true;
  taughtNuclear: { label: string; ext: string }[] = [];
  getNuclearClasses(): string[] {
    return ['Active nuclei', 'Passive nuclei'];
  }
  async teachNuclearBatch(_image: Buffer, ext: string, entries: { label: string; count: number }[]): Promise<void> {
    for (const e of entries) {
      for (let i = 0; i < e.count; i++) this.taughtNuclear.push({ label: e.label, ext });
    }
  }
  async analyzeNuclear(): Promise<Prediction> {
    return { label: 'Active nuclei', confidence: 0.7, scores: { 'Active nuclei': 0.7, 'Passive nuclei': 0.3 } };
  }
}

class FakeAlbum implements AlbumService {
  tests: AlbumTest[] = [];
  async create(input: CreateTestInput): Promise<AlbumTest> {
    const now = new Date().toISOString();
    const test: AlbumTest = {
      id: randomUUID(),
      owner: input.owner,
      title: input.title,
      description: input.description,
      system: input.system,
      createdAt: now,
      updatedAt: now,
      images: input.images.map((img: NewImage) => ({
        id: randomUUID(),
        ext: img.ext,
        bytes: img.data.byteLength,
        magnification: img.magnification,
        acceptable: img.acceptable,
        taughtAt: null,
        diagnosisTaughtAt: null,
      })),
      diagnosisAllowed: false,
      diagnoses: {},
      questionnaire: null,
      notes: '',
      nuclearPairs: [],
      nuclearWeights: {},
      report: null,
      aiObservations: null,
    };
    this.tests.push(test);
    return test;
  }
  async addNuclearPair(testId: string, pair: NewNuclearPair): Promise<AlbumTest | null> {
    const test = await this.get(testId);
    if (!test) return null;
    test.nuclearPairs.push({
      id: randomUUID(),
      left: { id: randomUUID(), ext: pair.left.ext, bytes: pair.left.data.byteLength },
      right: { id: randomUUID(), ext: pair.right.ext, bytes: pair.right.data.byteLength },
      createdAt: new Date().toISOString(),
      result: null,
    });
    return test;
  }
  async removeNuclearPair(testId: string, pairId: string): Promise<AlbumTest | null> {
    const test = await this.get(testId);
    if (!test) return null;
    test.nuclearPairs = test.nuclearPairs.filter((p) => p.id !== pairId);
    return test;
  }
  async getNuclearImage(testId: string, imageId: string): Promise<{ ext: string; data: Buffer } | null> {
    const test = await this.get(testId);
    const img = test?.nuclearPairs.flatMap((p) => [p.left, p.right]).find((i) => i.id === imageId);
    return img ? { ext: img.ext, data: Buffer.from('img') } : null;
  }
  async readNuclearImages(testId: string): Promise<{ id: string; ext: string; data: Buffer }[]> {
    const test = await this.get(testId);
    return test ? test.nuclearPairs.flatMap((p) => [p.left, p.right]).map((i) => ({ id: i.id, ext: i.ext, data: Buffer.from('img') })) : [];
  }
  async setNuclearResult(testId: string, pairId: string, result: Record<string, number>): Promise<AlbumTest | null> {
    const test = await this.get(testId);
    const pair = test?.nuclearPairs.find((p) => p.id === pairId);
    if (pair) pair.result = result;
    return test ?? null;
  }
  async setNuclearWeights(testId: string, weights: Record<string, number>): Promise<AlbumTest | null> {
    const test = await this.get(testId);
    if (test) test.nuclearWeights = weights;
    return test ?? null;
  }
  async setReport(testId: string, report: AlbumTest['report']): Promise<AlbumTest | null> {
    const test = await this.get(testId);
    if (test) test.report = report;
    return test ?? null;
  }
  async setAiObservations(testId: string, observations: AlbumTest['aiObservations']): Promise<AlbumTest | null> {
    const test = await this.get(testId);
    if (test) test.aiObservations = observations;
    return test ?? null;
  }
  async list(owner?: string): Promise<AlbumTest[]> {
    return this.tests.filter((t) => (owner ? t.owner === owner : true));
  }
  async get(id: string): Promise<AlbumTest | null> {
    return this.tests.find((t) => t.id === id) ?? null;
  }
  async getImage(testId: string, imageId: string): Promise<{ ext: string; data: Buffer } | null> {
    const test = await this.get(testId);
    const image = test?.images.find((i) => i.id === imageId);
    if (!test || !image) return null;
    return { ext: image.ext, data: Buffer.from('img') };
  }
  async readImages(testId: string): Promise<StoredImage[]> {
    const test = await this.get(testId);
    return test ? test.images.map((i) => ({ ...i, data: Buffer.from('img') })) : [];
  }
  async update(testId: string, patch: UpdateTestInput): Promise<AlbumTest | null> {
    const test = await this.get(testId);
    if (!test) return null;
    if (patch.title !== undefined) test.title = patch.title;
    if (patch.description !== undefined) test.description = patch.description;
    if (patch.system !== undefined) test.system = patch.system;
    return test;
  }
  async addImages(testId: string, images: NewImage[]): Promise<AlbumTest | null> {
    const test = await this.get(testId);
    if (!test) return null;
    for (const img of images)
      test.images.push({ id: randomUUID(), ext: img.ext, bytes: img.data.byteLength, magnification: img.magnification, acceptable: img.acceptable, taughtAt: null, diagnosisTaughtAt: null });
    return test;
  }
  async removeImage(testId: string, imageId: string): Promise<AlbumTest | null> {
    const test = await this.get(testId);
    if (!test) return null;
    test.images = test.images.filter((i) => i.id !== imageId);
    return test;
  }
  async markImage(testId: string, imageId: string, acceptable: boolean | null): Promise<AlbumTest | null> {
    const test = await this.get(testId);
    const image = test?.images.find((i) => i.id === imageId);
    if (image && image.acceptable !== acceptable) {
      image.acceptable = acceptable;
      image.taughtAt = null;
    }
    return test ?? null;
  }
  async markImageTaught(testId: string, imageId: string): Promise<AlbumTest | null> {
    const test = await this.get(testId);
    const image = test?.images.find((i) => i.id === imageId);
    if (image) image.taughtAt = new Date().toISOString();
    return test ?? null;
  }
  async setDiagnosisAllowed(testId: string, allowed: boolean): Promise<AlbumTest | null> {
    const test = await this.get(testId);
    if (test) test.diagnosisAllowed = allowed;
    return test ?? null;
  }
  async setDiagnoses(testId: string, diagnoses: Record<string, number>): Promise<AlbumTest | null> {
    const test = await this.get(testId);
    if (test) test.diagnoses = diagnoses;
    return test ?? null;
  }
  async setQuestionnaire(testId: string, questionnaire: Questionnaire): Promise<AlbumTest | null> {
    const test = await this.get(testId);
    if (test) test.questionnaire = questionnaire;
    return test ?? null;
  }
  async setNotes(testId: string, notes: string): Promise<AlbumTest | null> {
    const test = await this.get(testId);
    if (test) test.notes = notes;
    return test ?? null;
  }
  async stampDiagnosisTaught(testId: string): Promise<AlbumTest | null> {
    const test = await this.get(testId);
    if (test) for (const i of test.images) if (i.acceptable === true) i.diagnosisTaughtAt = new Date().toISOString();
    return test ?? null;
  }
  async remove(id: string): Promise<boolean> {
    const i = this.tests.findIndex((t) => t.id === id);
    if (i < 0) return false;
    this.tests.splice(i, 1);
    return true;
  }
}

class FakeUsers implements UserService {
  store: { username: string; password: string; role: Role; credits: number }[] = [
    { username: 'mama', password: 'demo-admin-pw', role: 'admin', credits: 0 },
    { username: 'user1', password: 'user1', role: 'user', credits: 100 },
  ];
  async init(): Promise<void> {
    /* no setup needed for the in-memory fake */
  }
  private pub(u: { username: string; role: Role; credits: number }): PublicUser {
    return { username: u.username, role: u.role, credits: u.credits };
  }
  list(): PublicUser[] {
    return this.store.map((u) => this.pub(u));
  }
  get(username: string): PublicUser | null {
    const u = this.store.find((x) => x.username === username);
    return u ? this.pub(u) : null;
  }
  has(username: string): boolean {
    return this.store.some((u) => u.username === username);
  }
  async create(username: string, password: string, role: Role, credits: number): Promise<PublicUser | null> {
    if (this.has(username)) return null;
    const u = { username, password, role, credits };
    this.store.push(u);
    return this.pub(u);
  }
  async update(
    username: string,
    patch: { password?: string; role?: Role; credits?: number },
  ): Promise<PublicUser | null> {
    const u = this.store.find((x) => x.username === username);
    if (!u) return null;
    if (patch.role) u.role = patch.role;
    if (patch.password) u.password = patch.password;
    if (patch.credits !== undefined) u.credits = patch.credits;
    return this.pub(u);
  }
  async remove(username: string): Promise<boolean> {
    const before = this.store.length;
    this.store = this.store.filter((u) => u.username !== username);
    return this.store.length < before;
  }
  async verify(username: string, password: string): Promise<PublicUser | null> {
    const u = this.store.find((x) => x.username === username && x.password === password);
    return u ? this.pub(u) : null;
  }
}

class FakeCommunication implements CommunicationService {
  messages: ChatMessage[] = [];
  async list(user: string): Promise<ChatMessage[]> {
    return this.messages.filter((m) => m.user === user).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }
  async conversations(): Promise<ConversationSummary[]> {
    const byUser = new Map<string, ChatMessage[]>();
    for (const m of this.messages) {
      const l = byUser.get(m.user) ?? [];
      l.push(m);
      byUser.set(m.user, l);
    }
    return [...byUser.entries()].map(([user, msgs]) => ({
      user,
      lastBody: msgs[msgs.length - 1]!.body,
      lastAt: msgs[msgs.length - 1]!.createdAt,
      count: msgs.length,
      pendingRequests: msgs.filter((m) => m.kind === 'request' && m.requestStatus === 'pending').length,
    }));
  }
  async send(input: SendMessageInput): Promise<ChatMessage> {
    const m: ChatMessage = {
      id: randomUUID(),
      user: input.user,
      sender: input.sender,
      senderRole: input.senderRole,
      body: input.body,
      kind: 'text',
      attachmentExt: input.attachment?.ext ?? null,
      testId: null,
      testTitle: null,
      requestStatus: null,
      createdAt: new Date().toISOString(),
      resolvedAt: null,
    };
    this.messages.push(m);
    return m;
  }
  async createRequest(input: CreateRequestInput): Promise<ChatMessage> {
    const m: ChatMessage = {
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
    this.messages.push(m);
    return m;
  }
  async getRequest(requestId: string): Promise<ChatMessage | null> {
    return this.messages.find((m) => m.id === requestId && m.kind === 'request') ?? null;
  }
  async resolveRequest(requestId: string, approve: boolean): Promise<ChatMessage | null> {
    const m = this.messages.find((x) => x.id === requestId && x.kind === 'request');
    if (!m) return null;
    if (m.requestStatus === 'pending') {
      m.requestStatus = approve ? 'approved' : 'denied';
      m.resolvedAt = new Date().toISOString();
    }
    return m;
  }
  async getAttachment(messageId: string): Promise<{ ext: string; data: Buffer } | null> {
    const m = this.messages.find((x) => x.id === messageId);
    return m && m.attachmentExt ? { ext: m.attachmentExt, data: Buffer.from('img') } : null;
  }
}

class FakeLedger implements CreditLedgerService {
  entries: CreditEntry[] = [];
  async init(): Promise<void> {
    /* nothing to load for the fake */
  }
  async record(entry: Omit<CreditEntry, 'id' | 'at'>): Promise<CreditEntry> {
    const stored: CreditEntry = { id: `c${this.entries.length}`, at: '2026-06-26T00:00:00.000Z', ...entry };
    this.entries.push(stored);
    return stored;
  }
  list(filter?: { username?: string }): CreditEntry[] {
    const all = filter?.username ? this.entries.filter((e) => e.username === filter.username) : this.entries;
    return [...all].reverse();
  }
}

const makeApp = (ml: MlService = new FakeMl(), album: AlbumService = new FakeAlbum(), over: Partial<AppOptions> = {}) =>
  createApp(ml, fakeAuth, album, new FakeUsers(), new FakeCommunication(), new FakeLedger(), new FakePhysiology(), new FakeAi(), new FakeCytomorphology(), baseOpts(over));

const usersApp = (): { app: ReturnType<typeof createApp>; users: FakeUsers; ledger: FakeLedger } => {
  const users = new FakeUsers();
  const ledger = new FakeLedger();
  return { app: createApp(new FakeMl(), fakeAuth, new FakeAlbum(), users, new FakeCommunication(), ledger, new FakePhysiology(), new FakeAi(), new FakeCytomorphology(), baseOpts()), users, ledger };
};

/** App with handles on the album + comm + users fakes, for chat / permission tests. */
const commApp = (): { app: ReturnType<typeof createApp>; album: FakeAlbum; comm: FakeCommunication; users: FakeUsers } => {
  const album = new FakeAlbum();
  const comm = new FakeCommunication();
  const users = new FakeUsers();
  return { app: createApp(new FakeMl(), fakeAuth, album, users, comm, new FakeLedger(), new FakePhysiology(), new FakeAi(), new FakeCytomorphology(), baseOpts()), album, comm, users };
};

/** App with handles on the album + users + ledger + ai + cytomorphology fakes, for AI Observations tests. */
const observationsApp = (): {
  app: ReturnType<typeof createApp>;
  album: FakeAlbum;
  users: FakeUsers;
  ledger: FakeLedger;
  ai: FakeAi;
  cytomorphology: FakeCytomorphology;
} => {
  const album = new FakeAlbum();
  const users = new FakeUsers();
  const ledger = new FakeLedger();
  const ai = new FakeAi();
  const cytomorphology = new FakeCytomorphology();
  return {
    app: createApp(new FakeMl(), fakeAuth, album, users, new FakeCommunication(), ledger, new FakePhysiology(), ai, cytomorphology, baseOpts()),
    album,
    users,
    ledger,
    ai,
    cytomorphology,
  };
};

// 1x1 PNG — real, valid magic bytes so file-type sniffing passes.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const bearer = (r: request.Test, token: string): request.Test => r.set('authorization', `Bearer ${token}`);
const attachImage = (r: request.Test): request.Test =>
  r.attach('images', PNG, { filename: 'cell.png', contentType: 'image/png' });

// --- Auth ---
test('login succeeds for the admin and returns role', async () => {
  const res = await request(makeApp()).post('/v1/auth/login').send({ username: 'mama', password: 'demo-admin-pw' });
  assert.equal(res.status, 200);
  assert.equal(res.body.user.role, 'admin');
});

test('login fails with bad credentials', async () => {
  const res = await request(makeApp()).post('/v1/auth/login').send({ username: 'mama', password: 'wrong' });
  assert.equal(res.status, 401);
});

// --- Health ---
test('GET /v1/health is public', async () => {
  const res = await request(makeApp()).get('/v1/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.modelLoaded, true);
});

test('GET /v1/limits is public and reports upload limits', async () => {
  const res = await request(makeApp()).get('/v1/limits');
  assert.equal(res.status, 200);
  assert.equal(res.body.maxUploadBytes, 5 * 1024 * 1024);
  assert.equal(res.body.maxImagesPerRequest, 20);
});

// --- Predict (multi-image) ---
test('predict requires a token', async () => {
  const res = await attachImage(request(makeApp()).post('/v1/predict'));
  assert.equal(res.status, 401);
});

test('a user can predict multiple images and gets one result each', async () => {
  const res = await bearer(request(makeApp()).post('/v1/predict'), USER_TOKEN)
    .attach('images', PNG, { filename: 'a.png', contentType: 'image/png' })
    .attach('images', PNG, { filename: 'b.png', contentType: 'image/png' });
  assert.equal(res.status, 200);
  assert.equal(res.body.results.length, 2);
  assert.equal(res.body.results[0].label, 'healthy');
});

test('predict returns 409 when no model is loaded', async () => {
  const fake = new FakeMl();
  fake.modelLoaded = false;
  const res = await attachImage(bearer(request(makeApp(fake)).post('/v1/predict'), USER_TOKEN));
  assert.equal(res.status, 409);
});

// --- Teach (admin only, multi-image) ---
test('teach is forbidden for a user (403)', async () => {
  const res = await bearer(attachImage(request(makeApp()).post('/v1/teach')), USER_TOKEN).field('label', 'healthy');
  assert.equal(res.status, 403);
});

test('an admin can teach multiple images under one label', async () => {
  const fake = new FakeMl();
  const res = await bearer(request(makeApp(fake)).post('/v1/teach'), ADMIN_TOKEN)
    .attach('images', PNG, { filename: 'a.png', contentType: 'image/png' })
    .attach('images', PNG, { filename: 'b.png', contentType: 'image/png' })
    .field('label', 'healthy');
  assert.equal(res.status, 200);
  assert.equal(res.body.added, 2);
  assert.equal(fake.taught.length, 2);
});

test('teach rejects a missing label', async () => {
  const res = await bearer(attachImage(request(makeApp()).post('/v1/teach')), ADMIN_TOKEN);
  assert.equal(res.status, 400);
});

test('uploaded images are grayscaled at ingestion before reaching the model', async () => {
  const fake = new FakeMl();
  const res = await bearer(request(makeApp(fake)).post('/v1/teach'), ADMIN_TOKEN)
    .attach('images', PNG, { filename: 'cell.png', contentType: 'image/png' })
    .field('label', 'healthy');
  assert.equal(res.status, 200);
  assert.equal(fake.taughtImages.length, 1);
  const got = fake.taughtImages[0]!;
  // Still a valid PNG (magic bytes preserved)...
  assert.deepEqual(got.subarray(0, 8), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  // ...but re-encoded by the grayscale step, so not the original upload bytes.
  assert.notEqual(Buffer.compare(got, PNG), 0);
});

// --- Upload validation ---
test('rejects non-image content (magic-byte gate)', async () => {
  const res = await bearer(request(makeApp()).post('/v1/predict'), USER_TOKEN).attach('images', Buffer.from('nope'), {
    filename: 'x.png',
    contentType: 'image/png',
  });
  assert.equal(res.status, 415);
});

test('oversized uploads are rejected with 413', async () => {
  const res = await attachImage(bearer(request(makeApp(new FakeMl(), new FakeAlbum(), { maxUploadBytes: 10 })).post('/v1/predict'), USER_TOKEN));
  assert.equal(res.status, 413);
});

// --- Album (tests = grouped images + title + description) ---
const createTest = (
  app: ReturnType<typeof makeApp>,
  token: string,
  title = 'T1',
  magnifications: ('200x' | '400x')[] = ['200x', '200x'],
  system?: 'General' | 'Respiratory' | 'Blood',
): request.Test => {
  let r = bearer(request(app).post('/v1/album'), token)
    .attach('images', PNG, { filename: 'a.png', contentType: 'image/png' })
    .attach('images', PNG, { filename: 'b.png', contentType: 'image/png' })
    .field('title', title)
    .field('description', 'desc');
  for (const m of magnifications) r = r.field('magnifications', m);
  if (system !== undefined) r = r.field('system', system);
  return r;
};

test('album: a user creates a test with multiple images', async () => {
  const res = await createTest(makeApp(), USER_TOKEN, 'mitosis');
  assert.equal(res.status, 200);
  assert.equal(res.body.test.owner, 'user1');
  assert.equal(res.body.test.title, 'mitosis');
  assert.equal(res.body.test.images.length, 2);
});

test('album: create requires a title', async () => {
  const res = await bearer(request(makeApp()).post('/v1/album'), USER_TOKEN).attach('images', PNG, {
    filename: 'a.png',
    contentType: 'image/png',
  });
  assert.equal(res.status, 400);
});

test('album: users see only their own tests; admins see all', async () => {
  const app = makeApp();
  await createTest(app, USER_TOKEN);
  await createTest(app, USER2_TOKEN);
  assert.equal((await bearer(request(app).get('/v1/album'), USER_TOKEN)).body.tests.length, 1);
  assert.equal((await bearer(request(app).get('/v1/album'), ADMIN_TOKEN)).body.tests.length, 2);
});

test('album: image access is owner-or-admin only', async () => {
  const app = makeApp();
  const test = (await createTest(app, USER_TOKEN)).body.test;
  const url = `/v1/album/${test.id}/images/${test.images[0].id}`;
  assert.equal((await bearer(request(app).get(url), USER_TOKEN)).status, 200);
  assert.equal((await bearer(request(app).get(url), USER2_TOKEN)).status, 403);
  assert.equal((await bearer(request(app).get(url), ADMIN_TOKEN)).status, 200);
});

test('album: bad / missing test id → 400 / 404', async () => {
  const app = makeApp();
  assert.equal((await bearer(request(app).get(`/v1/album/not-a-uuid/images/${randomUUID()}`), USER_TOKEN)).status, 400);
  assert.equal((await bearer(request(app).get(`/v1/album/${randomUUID()}/images/${randomUUID()}`), USER_TOKEN)).status, 404);
});

test('album: owner can edit title/description; another user cannot', async () => {
  const app = makeApp();
  const test = (await createTest(app, USER_TOKEN)).body.test;
  const ok = await bearer(request(app).patch(`/v1/album/${test.id}`), USER_TOKEN).send({ title: 'renamed' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.test.title, 'renamed');
  assert.equal((await bearer(request(app).patch(`/v1/album/${test.id}`), USER2_TOKEN).send({ title: 'x' })).status, 403);
});

test('specialist notes: admin-only to edit; non-admins read-only; persisted + returned', async () => {
  const app = makeApp();
  const test = (await createTest(app, USER_TOKEN)).body.test;
  assert.equal(test.notes, ''); // new probe starts with empty notes
  // a non-admin — even the owner — cannot edit the notes
  assert.equal((await bearer(request(app).patch(`/v1/album/${test.id}/notes`), USER_TOKEN).send({ notes: 'hi' })).status, 403);
  // admin can set them
  const ok = await bearer(request(app).patch(`/v1/album/${test.id}/notes`), ADMIN_TOKEN).send({ notes: 'Reviewed: looks benign.' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.test.notes, 'Reviewed: looks benign.');
  // a non-string / oversized body is rejected
  assert.equal((await bearer(request(app).patch(`/v1/album/${test.id}/notes`), ADMIN_TOKEN).send({ notes: 'x'.repeat(4001) })).status, 400);
  // the owner sees the admin's notes (read-only) on read
  const mine = (await bearer(request(app).get('/v1/album'), USER_TOKEN)).body.tests.find((t: AlbumTest) => t.id === test.id);
  assert.equal(mine.notes, 'Reviewed: looks benign.');
});

test('album: owner can delete their test; another user cannot', async () => {
  const app = makeApp();
  const test = (await createTest(app, USER_TOKEN)).body.test;
  assert.equal((await bearer(request(app).delete(`/v1/album/${test.id}`), USER2_TOKEN)).status, 403);
  assert.equal((await bearer(request(app).delete(`/v1/album/${test.id}`), USER_TOKEN)).status, 200);
});

test('album: owner can add images to a test', async () => {
  const app = makeApp();
  const test = (await createTest(app, USER_TOKEN)).body.test;
  const res = await bearer(request(app).post(`/v1/album/${test.id}/images`), USER_TOKEN).attach('images', PNG, {
    filename: 'c.png',
    contentType: 'image/png',
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.test.images.length, 3);
});

test('album: owner can remove an image; another user cannot', async () => {
  const app = makeApp();
  const test = (await createTest(app, USER_TOKEN)).body.test;
  const imageId = test.images[0].id as string;
  assert.equal((await bearer(request(app).delete(`/v1/album/${test.id}/images/${imageId}`), USER2_TOKEN)).status, 403);
  const res = await bearer(request(app).delete(`/v1/album/${test.id}/images/${imageId}`), USER_TOKEN);
  assert.equal(res.status, 200);
  assert.equal(res.body.test.images.length, 1);
});

test('album: analyze runs per-image, scopes to the probe context, and auto-marks unmarked images', async () => {
  const ml = new FakeMl();
  // Model knows the General · 200x context (good wins); knows nothing about 400x.
  ml.predict = async () => ({
    label: 'General · 200x · Good images',
    confidence: 0.9,
    scores: { 'General · 200x · Good images': 0.9, 'General · 200x · Bad images': 0.1 },
  });
  const app = makeApp(ml);
  const test = (await createTest(app, USER_TOKEN, 'T1', ['200x', '400x'])).body.test;
  const res = await bearer(request(app).post(`/v1/album/${test.id}/analyze`), USER_TOKEN);
  assert.equal(res.status, 200);
  assert.equal(res.body.results.length, 2);
  assert.equal(res.body.results[0].magnification, '200x');
  const after = (await bearer(request(app).get('/v1/album'), USER_TOKEN)).body.tests.find((t: { id: string }) => t.id === test.id);
  // 200x image: in-context good score wins → auto-marked good.
  assert.equal(after.images[0].acceptable, true);
  // 400x image: model has no class for that context → left unmarked.
  assert.equal(after.images[1].acceptable, null);
});

test('album: analyze is free (no credit charge)', async () => {
  const users = new FakeUsers();
  const app = createApp(new FakeMl(), fakeAuth, new FakeAlbum(), users, new FakeCommunication(), new FakeLedger(), new FakePhysiology(), new FakeAi(), new FakeCytomorphology(), baseOpts());
  const test = (await createTest(app, USER_TOKEN)).body.test;
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/analyze`), USER_TOKEN)).status, 200);
  assert.equal(users.get('user1')?.credits, 100); // unchanged — verification is free
});

test('album: diagnose charges a non-admin 100 credits, rejects when too few, and is free for admins', async () => {
  const users = new FakeUsers();
  const app = createApp(new FakeMl(), fakeAuth, new FakeAlbum(), users, new FakeCommunication(), new FakeLedger(), new FakePhysiology(), new FakeAi(), new FakeCytomorphology(), baseOpts());
  const test = (await createTest(app, USER_TOKEN)).body.test;
  // admin verifies the probe (marks every image good) so it can be diagnosed
  for (const img of test.images as { id: string }[]) await markImage(app, ADMIN_TOKEN, test.id, img.id, true);
  // user1 starts at 100 → one diagnose leaves 0
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/diagnose`), USER_TOKEN)).status, 200);
  assert.equal(users.get('user1')?.credits, 0);
  // too few → 402, balance unchanged
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/diagnose`), USER_TOKEN)).status, 402);
  assert.equal(users.get('user1')?.credits, 0);
  // admins diagnose for free
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/diagnose`), ADMIN_TOKEN)).status, 200);
  assert.equal(users.get('mama')?.credits, 0);
});

test('credits: ledger records spends + admin grants and is admin-only, newest first', async () => {
  const users = new FakeUsers();
  const ledger = new FakeLedger();
  const album = new FakeAlbum();
  const app = createApp(new FakeMl(), fakeAuth, album, users, new FakeCommunication(), ledger, new FakePhysiology(), new FakeAi(), new FakeCytomorphology(), baseOpts());
  const test = (await createTest(app, USER_TOKEN)).body.test;
  for (const img of test.images as { id: string }[]) await markImage(app, ADMIN_TOKEN, test.id, img.id, true);

  // a user spends on diagnose → one ledger entry
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/diagnose`), USER_TOKEN)).status, 200);
  // an admin tops up the user → a second entry
  assert.equal((await bearer(request(app).patch('/v1/users/user1'), ADMIN_TOKEN).send({ credits: 500 })).status, 200);

  // non-admins cannot read the ledger
  assert.equal((await bearer(request(app).get('/v1/credits/ledger'), USER_TOKEN)).status, 403);

  const res = await bearer(request(app).get('/v1/credits/ledger'), ADMIN_TOKEN);
  assert.equal(res.status, 200);
  assert.equal(res.body.entries.length, 2);
  // newest first: the admin grant, then the spend
  assert.equal(res.body.entries[0].reason, 'admin_adjust');
  assert.equal(res.body.entries[0].delta, 500);
  assert.equal(res.body.entries[0].by, 'mama');
  assert.equal(res.body.entries[1].reason, 'diagnose');
  assert.equal(res.body.entries[1].delta, -100);
  // filter by user
  const filtered = await bearer(request(app).get('/v1/credits/ledger?username=user1'), ADMIN_TOKEN);
  assert.equal(filtered.body.entries.length, 2);
});

test('album: analyze returns 409 when no model is loaded', async () => {
  const fake = new FakeMl();
  fake.modelLoaded = false;
  const app = makeApp(fake);
  const test = (await createTest(app, USER_TOKEN)).body.test;
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/analyze`), USER_TOKEN)).status, 409);
});

const markImage = (app: ReturnType<typeof makeApp>, token: string, testId: string, imageId: string, acceptable: boolean | null): request.Test =>
  bearer(request(app).patch(`/v1/album/${testId}/images/${imageId}/mark`), token).send({ acceptable });

test('album: magnification is per-image (set on create, aligned to upload order)', async () => {
  const app = makeApp();
  const test = (await createTest(app, USER_TOKEN, 'mixed', ['200x', '400x'])).body.test;
  assert.equal(test.images[0].magnification, '200x');
  assert.equal(test.images[1].magnification, '400x');
  assert.equal(test.images[0].acceptable, null); // starts unmarked
});

test('album: an admin can mark each image good/bad at upload; a user’s upload stays unmarked', async () => {
  const app = makeApp();
  // Admin: per-image acceptables aligned to images.
  const adminTest = (
    await bearer(request(app).post('/v1/album'), ADMIN_TOKEN)
      .attach('images', PNG, { filename: 'a.png', contentType: 'image/png' })
      .attach('images', PNG, { filename: 'b.png', contentType: 'image/png' })
      .field('title', 'T')
      .field('description', 'd')
      .field('magnifications', '200x')
      .field('magnifications', '400x')
      .field('acceptables', 'good')
      .field('acceptables', 'bad')
  ).body.test;
  assert.equal(adminTest.images[0].acceptable, true);
  assert.equal(adminTest.images[1].acceptable, false);

  // User: acceptables are ignored → images unmarked.
  const userTest = (
    await bearer(request(app).post('/v1/album'), USER_TOKEN)
      .attach('images', PNG, { filename: 'a.png', contentType: 'image/png' })
      .field('title', 'T')
      .field('description', 'd')
      .field('magnifications', '200x')
      .field('acceptables', 'good')
  ).body.test;
  assert.equal(userTest.images[0].acceptable, null);
});

test('album: only admins mark an image good/bad', async () => {
  const app = makeApp();
  const test = (await createTest(app, USER_TOKEN)).body.test;
  const imageId = test.images[0].id as string;
  assert.equal((await markImage(app, USER_TOKEN, test.id, imageId, true)).status, 403);
  const ok = await markImage(app, ADMIN_TOKEN, test.id, imageId, true);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.test.images[0].acceptable, true);
  // unknown image id → 404
  assert.equal((await markImage(app, ADMIN_TOKEN, test.id, randomUUID(), true)).status, 404);
});

test('album: per-image teach (admin) labels by system × magnification × verdict', async () => {
  const fake = new FakeMl();
  const app = makeApp(fake);
  const test = (await createTest(app, ADMIN_TOKEN, 'mixed', ['200x', '400x'], 'Respiratory')).body.test;
  assert.equal(test.system, 'Respiratory');
  const [img200, img400] = test.images as { id: string }[];
  const teach = (imageId: string): request.Test => bearer(request(app).post(`/v1/album/${test.id}/images/${imageId}/teach`), ADMIN_TOKEN);

  // unmarked image → rejected
  assert.equal((await teach(img200!.id)).status, 400);
  // a user cannot teach
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/images/${img200!.id}/teach`), USER_TOKEN)).status, 403);

  await markImage(app, ADMIN_TOKEN, test.id, img200!.id, true); // 200x good
  await markImage(app, ADMIN_TOKEN, test.id, img400!.id, false); // 400x bad
  assert.equal((await teach(img200!.id)).body.label, 'Respiratory · 200x · Good images');
  assert.equal((await teach(img400!.id)).body.label, 'Respiratory · 400x · Bad images');
  assert.deepEqual(
    fake.taught.map((t) => t.label).sort(),
    ['Respiratory · 200x · Good images', 'Respiratory · 400x · Bad images'],
  );
});

test('album: system defaults to General, is set on create, and editable via PATCH', async () => {
  const app = makeApp();
  const def = (await createTest(app, USER_TOKEN, 'd')).body.test;
  assert.equal(def.system, 'General');
  const patched = await bearer(request(app).patch(`/v1/album/${def.id}`), USER_TOKEN).send({ system: 'Blood' });
  assert.equal(patched.body.test.system, 'Blood');
  // unknown system on create falls back to General
  const bogus = (await createTest(app, USER_TOKEN, 'b', ['200x', '200x'], 'Nonsense' as 'General')).body.test;
  assert.equal(bogus.system, 'General');
});

test('album: teaching stamps the image as taught; re-marking it clears that stamp', async () => {
  const app = makeApp(new FakeMl());
  const test = (await createTest(app, ADMIN_TOKEN)).body.test;
  const imageId = test.images[0].id as string;
  await markImage(app, ADMIN_TOKEN, test.id, imageId, true);
  const taught = (await bearer(request(app).post(`/v1/album/${test.id}/images/${imageId}/teach`), ADMIN_TOKEN)).body.test;
  assert.ok(taught.images[0].taughtAt, 'image.taughtAt set after teaching');
  // changing the verdict invalidates the taught stamp
  const remarked = (await markImage(app, ADMIN_TOKEN, test.id, imageId, false)).body.test;
  assert.equal(remarked.images[0].taughtAt, null);
});

test('album: diagnose requires a verified probe and returns per-condition fit, sorted', async () => {
  const app = makeApp();
  const test = (await createTest(app, ADMIN_TOKEN)).body.test;
  // unverified (images unmarked) → 409
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/diagnose`), ADMIN_TOKEN)).status, 409);
  for (const img of test.images as { id: string }[]) await markImage(app, ADMIN_TOKEN, test.id, img.id, true);
  const res = await bearer(request(app).post(`/v1/album/${test.id}/diagnose`), ADMIN_TOKEN);
  assert.equal(res.status, 200);
  assert.equal(res.body.conditions[0].label, 'Malignant neoplasm'); // 0.85 is highest
  assert.ok(res.body.conditions[0].score >= res.body.conditions[1].score);
});

test('album: diagnose returns 409 when no diagnosis model is loaded', async () => {
  const ml = new FakeMl();
  ml.diagnosisLoaded = false;
  const app = makeApp(ml);
  const test = (await createTest(app, ADMIN_TOKEN)).body.test;
  for (const img of test.images as { id: string }[]) await markImage(app, ADMIN_TOKEN, test.id, img.id, true);
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/diagnose`), ADMIN_TOKEN)).status, 409);
});

test('album: admin teaches a probe diagnosis from its good images', async () => {
  const ml = new FakeMl();
  const app = makeApp(ml);
  const test = (await createTest(app, ADMIN_TOKEN)).body.test;
  // no good images yet → 400
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/diagnose/teach`), ADMIN_TOKEN).send({ condition: 'Healthy' })).status, 400);
  for (const img of test.images as { id: string }[]) await markImage(app, ADMIN_TOKEN, test.id, img.id, true);
  // a user cannot teach diagnosis
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/diagnose/teach`), USER_TOKEN).send({ condition: 'Healthy' })).status, 403);
  // unknown condition → 400
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/diagnose/teach`), ADMIN_TOKEN).send({ condition: 'Nope' })).status, 400);
  // valid → teaches both good images under the condition
  const res = await bearer(request(app).post(`/v1/album/${test.id}/diagnose/teach`), ADMIN_TOKEN).send({ condition: 'Liver diseases' });
  assert.equal(res.status, 200);
  assert.equal(res.body.taught, 2);
  assert.equal(ml.taughtDiagnosis.length, 2);
  assert.ok(ml.taughtDiagnosis.every((t) => t.condition === 'Liver diseases'));
});

test('album: the equalizer teaches the diagnosis model from a verified probe (weighted by fit)', async () => {
  const ml = new FakeMl();
  const app = makeApp(ml);
  const test = (await createTest(app, ADMIN_TOKEN)).body.test; // 2 images
  const url = `/v1/album/${test.id}/diagnoses`;
  // a user cannot set diagnoses
  assert.equal((await bearer(request(app).patch(url), USER_TOKEN).send({ diagnoses: { 'Liver diseases': 0.5 } })).status, 403);
  // values outside [0,1] are rejected
  assert.equal((await bearer(request(app).patch(url), ADMIN_TOKEN).send({ diagnoses: { 'Liver diseases': 2 } })).status, 400);

  // probe not yet verified → values stored (UI memory) but nothing taught
  const notYet = await bearer(request(app).patch(url), ADMIN_TOKEN).send({ diagnoses: { 'Liver diseases': 0.5, 'Made up': 0.9 } });
  assert.equal(notYet.status, 200);
  assert.equal(notYet.body.verified, false);
  assert.equal(notYet.body.taught, 0);
  assert.deepEqual(notYet.body.test.diagnoses, { 'Liver diseases': 0.5 }); // unknown condition dropped
  assert.equal(ml.taughtDiagnosis.length, 0);

  // verify the probe, then teaching kicks in — weighted by fit (round(fit × 4) copies × 2 images)
  for (const img of test.images as { id: string }[]) await markImage(app, ADMIN_TOKEN, test.id, img.id, true);
  const taught = await bearer(request(app).patch(url), ADMIN_TOKEN).send({ diagnoses: { 'Liver diseases': 0.5, 'Malignant neoplasm': 0.25 } });
  assert.equal(taught.status, 200);
  assert.equal(taught.body.verified, true);
  // 0.5→2 copies, 0.25→1 copy; ×2 images = 4 + 2 = 6
  assert.equal(taught.body.taught, 6);
  assert.equal(ml.taughtDiagnosis.filter((t) => t.condition === 'Liver diseases').length, 4);
  assert.equal(ml.taughtDiagnosis.filter((t) => t.condition === 'Malignant neoplasm').length, 2);

  // diagnose now scores against the trained model (not the stored numbers)
  const diag = await bearer(request(app).post(`/v1/album/${test.id}/diagnose`), ADMIN_TOKEN);
  assert.equal(diag.status, 200);
  assert.ok(diag.body.conditions.length > 0);
});

test('album: questionnaire requires mandatory fields + GDPR consent, then saves', async () => {
  const app = makeApp();
  const test = (await createTest(app, USER_TOKEN, 'mitosis')).body.test;
  const url = `/v1/album/${test.id}/questionnaire`;
  const valid = {
    sex: 'female',
    age: 42,
    notes: 'Patient reported intermittent discomfort.',
    operations: [{ year: 2025, area: 'breast', severity: 'hard' }],
    complaints: [{ area: 'liver', severity: 'light' }],
    badHabits: [{ type: 'smoking', frequency: 'often' }],
    single: { diuresis: 'normal' },
    consent: true,
  };
  // missing GDPR consent → 400
  assert.equal((await bearer(request(app).put(url), USER_TOKEN).send({ ...valid, consent: false })).status, 400);
  // invalid sex → 400
  assert.equal((await bearer(request(app).put(url), USER_TOKEN).send({ ...valid, sex: 'nope' })).status, 400);
  // out-of-range age → 400
  assert.equal((await bearer(request(app).put(url), USER_TOKEN).send({ ...valid, age: 200 })).status, 400);
  // over-length free notes → 400
  assert.equal((await bearer(request(app).put(url), USER_TOKEN).send({ ...valid, notes: 'x'.repeat(2001) })).status, 400);
  // valid → 200, stored on the probe
  const res = await bearer(request(app).put(url), USER_TOKEN).send(valid);
  assert.equal(res.status, 200);
  assert.equal(res.body.test.questionnaire.sex, 'female');
  assert.equal(res.body.test.questionnaire.age, 42);
  assert.equal(res.body.test.questionnaire.notes, 'Patient reported intermittent discomfort.');
  assert.equal(res.body.test.questionnaire.operations[0].area, 'breast');
  assert.equal(res.body.test.questionnaire.single.diuresis, 'normal');
  // age + notes are optional → omitting them defaults to null / ''
  const noAge = await bearer(request(app).put(url), USER_TOKEN).send({ ...valid, age: undefined, notes: undefined });
  assert.equal(noAge.status, 200);
  assert.equal(noAge.body.test.questionnaire.age, null);
  assert.equal(noAge.body.test.questionnaire.notes, '');
  // a user cannot touch someone else's probe
  assert.equal((await bearer(request(app).put(url), USER2_TOKEN).send(valid)).status, 403);
});

test('album: admin corrects the model from an image (re-teaches under the chosen class)', async () => {
  const fake = new FakeMl();
  const app = makeApp(fake);
  const test = (await createTest(app, ADMIN_TOKEN)).body.test;
  const imageId = test.images[0].id as string;
  const url = `/v1/album/${test.id}/images/${imageId}/correct`;

  // non-admins cannot correct
  assert.equal((await bearer(request(app).post(url), USER_TOKEN).send({ label: 'abnormal' })).status, 403);
  // a label outside the model's classes is rejected
  assert.equal((await bearer(request(app).post(url), ADMIN_TOKEN).send({ label: 'nope' })).status, 400);
  // a malformed image id is rejected
  assert.equal(
    (await bearer(request(app).post(`/v1/album/${test.id}/images/not-a-uuid/correct`), ADMIN_TOKEN).send({ label: 'abnormal' })).status,
    400,
  );
  // a valid correction re-teaches the image under the chosen class and returns a re-prediction
  const res = await bearer(request(app).post(url), ADMIN_TOKEN).send({ label: 'abnormal' });
  assert.equal(res.status, 200);
  assert.equal(res.body.label, 'abnormal');
  assert.ok(res.body.result.label);
  assert.equal(fake.taught.at(-1)?.label, 'abnormal');
});

// --- Communication (admin ↔ user chat + permission requests) ---
test('messages: conversations overview is admin-only', async () => {
  const { app } = commApp();
  assert.equal((await bearer(request(app).get('/v1/conversations'), USER_TOKEN)).status, 403);
  assert.equal((await bearer(request(app).get('/v1/conversations'), ADMIN_TOKEN)).status, 200);
});

test('messages: user talks only to admin; admin talks to many users', async () => {
  const { app } = commApp();
  // a user cannot pick a recipient — their messages always land in their own conversation
  const sent = await bearer(request(app).post('/v1/messages'), USER_TOKEN).send({ user: 'someone-else', body: 'hi admin' });
  assert.equal(sent.status, 201);
  assert.equal(sent.body.message.user, 'user1');
  assert.equal(sent.body.message.senderRole, 'user');

  // admin replies into user1's conversation, and also messages a second user
  assert.equal((await bearer(request(app).post('/v1/messages'), ADMIN_TOKEN).send({ user: 'user1', body: 'hello user1' })).status, 201);
  await bearer(request(app).post('/v1/users'), ADMIN_TOKEN).send({ username: 'user2', password: 'pass', role: 'user' });
  assert.equal((await bearer(request(app).post('/v1/messages'), ADMIN_TOKEN).send({ user: 'user2', body: 'hello user2' })).status, 201);

  // user1 sees their two-message thread; admin sees two distinct conversations
  const thread = await bearer(request(app).get('/v1/messages'), USER_TOKEN);
  assert.equal(thread.body.messages.length, 2);
  const convos = await bearer(request(app).get('/v1/conversations'), ADMIN_TOKEN);
  assert.deepEqual(convos.body.conversations.map((c: ConversationSummary) => c.user).sort(), ['user1', 'user2']);

  // admin must target a real user; unknown/empty target → 400; admin must pass ?user= to read
  assert.equal((await bearer(request(app).post('/v1/messages'), ADMIN_TOKEN).send({ user: 'ghost', body: 'x' })).status, 400);
  assert.equal((await bearer(request(app).get('/v1/messages'), ADMIN_TOKEN)).status, 400);
});

test('messages: empty message rejected; image attachment round-trips with access control', async () => {
  const { app } = commApp();
  // empty (no body, no image) → 400
  assert.equal((await bearer(request(app).post('/v1/messages'), USER_TOKEN).send({ body: '' })).status, 400);
  // attach an image
  const withImg = await bearer(request(app).post('/v1/messages'), USER_TOKEN)
    .field('body', 'look at this cell')
    .attach('images', PNG, { filename: 'cell.png', contentType: 'image/png' });
  assert.equal(withImg.status, 201);
  const msgId = withImg.body.message.id as string;
  assert.equal(withImg.body.message.attachmentExt, 'png');
  // owner + admin can fetch the attachment; another user cannot
  assert.equal((await bearer(request(app).get(`/v1/messages/${msgId}/image`), USER_TOKEN)).status, 200);
  assert.equal((await bearer(request(app).get(`/v1/messages/${msgId}/image`), ADMIN_TOKEN)).status, 200);
  assert.equal((await bearer(request(app).get(`/v1/messages/${msgId}/image`), USER2_TOKEN)).status, 403);
});

test('permission request: user requests, admin approves, diagnosis unlocks on that probe', async () => {
  const { app, album } = commApp();
  const test = (await createTest(app, USER_TOKEN)).body.test; // owned by user1, images unmarked
  // unverified → diagnose 409
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/diagnose`), USER_TOKEN)).status, 409);

  // user can only request for their OWN probe
  const adminTest = (await createTest(app, ADMIN_TOKEN)).body.test;
  assert.equal((await bearer(request(app).post('/v1/permission-requests'), USER_TOKEN).send({ testId: adminTest.id })).status, 403);
  assert.equal((await bearer(request(app).post('/v1/permission-requests'), USER_TOKEN).send({ testId: randomUUID() })).status, 404);

  const reqRes = await bearer(request(app).post('/v1/permission-requests'), USER_TOKEN).send({ testId: test.id });
  assert.equal(reqRes.status, 201);
  const requestId = reqRes.body.message.id as string;
  assert.equal(reqRes.body.message.kind, 'request');
  assert.equal(reqRes.body.message.requestStatus, 'pending');

  // the request shows up in the conversation timeline + admin overview
  const thread = await bearer(request(app).get('/v1/messages?user=user1'), ADMIN_TOKEN);
  assert.ok(thread.body.messages.some((m: ChatMessage) => m.id === requestId));
  const convos = await bearer(request(app).get('/v1/conversations'), ADMIN_TOKEN);
  assert.equal(convos.body.conversations.find((c: ConversationSummary) => c.user === 'user1')?.pendingRequests, 1);

  // resolve guards: non-admin → 403, unknown id → 404, bad body → 400
  assert.equal((await bearer(request(app).post(`/v1/permission-requests/${requestId}/resolve`), USER_TOKEN).send({ approve: true })).status, 403);
  assert.equal((await bearer(request(app).post(`/v1/permission-requests/${randomUUID()}/resolve`), ADMIN_TOKEN).send({ approve: true })).status, 404);
  assert.equal((await bearer(request(app).post(`/v1/permission-requests/${requestId}/resolve`), ADMIN_TOKEN).send({ approve: 'yes' })).status, 400);

  // approve → the probe's diagnosisAllowed flips and diagnosis now runs (over all images)
  const resolved = await bearer(request(app).post(`/v1/permission-requests/${requestId}/resolve`), ADMIN_TOKEN).send({ approve: true });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.body.message.requestStatus, 'approved');
  assert.equal((await album.get(test.id))?.diagnosisAllowed, true);
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/diagnose`), USER_TOKEN)).status, 200);
});

test('permission request: denial leaves diagnosis locked', async () => {
  const { app, album } = commApp();
  const test = (await createTest(app, USER_TOKEN)).body.test;
  const requestId = (await bearer(request(app).post('/v1/permission-requests'), USER_TOKEN).send({ testId: test.id })).body.message.id as string;
  const denied = await bearer(request(app).post(`/v1/permission-requests/${requestId}/resolve`), ADMIN_TOKEN).send({ approve: false });
  assert.equal(denied.body.message.requestStatus, 'denied');
  assert.equal((await album.get(test.id))?.diagnosisAllowed, false);
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/diagnose`), USER_TOKEN)).status, 409);
});

// --- Misc ---
// --- User administration (admin only) ---
test('users: listing is admin-only', async () => {
  const { app } = usersApp();
  assert.equal((await bearer(request(app).get('/v1/users'), USER_TOKEN)).status, 403);
  const res = await bearer(request(app).get('/v1/users'), ADMIN_TOKEN);
  assert.equal(res.status, 200);
  assert.equal(res.body.users.length, 2);
  assert.equal(res.body.users[0].password, undefined); // never leak hashes
});

test('users: admin creates a user; duplicate → 409; weak password → 400', async () => {
  const { app, users } = usersApp();
  const res = await bearer(request(app).post('/v1/users'), ADMIN_TOKEN).send({ username: 'bob', password: 'secret', role: 'user' });
  assert.equal(res.status, 201);
  assert.equal(res.body.user.username, 'bob');
  assert.ok(users.has('bob'));
  assert.equal(
    (await bearer(request(app).post('/v1/users'), ADMIN_TOKEN).send({ username: 'bob', password: 'secret', role: 'user' })).status,
    409,
  );
  assert.equal(
    (await bearer(request(app).post('/v1/users'), ADMIN_TOKEN).send({ username: 'x', password: '1', role: 'user' })).status,
    400,
  );
});

test('users: admin updates a user; 404 for unknown', async () => {
  const { app } = usersApp();
  const ok = await bearer(request(app).patch('/v1/users/user1'), ADMIN_TOKEN).send({ role: 'admin' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.role, 'admin');
  assert.equal((await bearer(request(app).patch('/v1/users/ghost'), ADMIN_TOKEN).send({ role: 'user' })).status, 404);
});

test('users: admin sets and updates credit points, and they surface via /auth/me', async () => {
  const { app } = usersApp();
  // create with credits
  const created = await bearer(request(app).post('/v1/users'), ADMIN_TOKEN).send({
    username: 'bob',
    password: 'secret',
    role: 'user',
    credits: 200,
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.user.credits, 200);
  // bump credits via update
  const updated = await bearer(request(app).patch('/v1/users/bob'), ADMIN_TOKEN).send({ credits: 350 });
  assert.equal(updated.body.user.credits, 350);
  // negative credits rejected
  assert.equal((await bearer(request(app).patch('/v1/users/bob'), ADMIN_TOKEN).send({ credits: -5 })).status, 400);
  // /auth/me reflects the user's credits (admin token → mama, default 0)
  const me = await bearer(request(app).get('/v1/auth/me'), ADMIN_TOKEN);
  assert.equal(me.body.user.credits, 0);
});

test('users: admin deletes a user but not themselves', async () => {
  const { app } = usersApp();
  assert.equal((await bearer(request(app).delete('/v1/users/mama'), ADMIN_TOKEN)).status, 400); // self
  assert.equal((await bearer(request(app).delete('/v1/users/user1'), ADMIN_TOKEN)).status, 200);
  assert.equal((await bearer(request(app).delete('/v1/users/user1'), ADMIN_TOKEN)).status, 404);
});

test('users: a non-admin cannot create users', async () => {
  const { app } = usersApp();
  const res = await bearer(request(app).post('/v1/users'), USER_TOKEN).send({ username: 'z', password: 'zzzz', role: 'user' });
  assert.equal(res.status, 403);
});

// --- Phase 3: Cells Nuclear Activity ---
const addPair = (app: ReturnType<typeof makeApp>, token: string, testId: string): request.Test =>
  bearer(request(app).post(`/v1/album/${testId}/nuclear-pairs`), token)
    .attach('images', PNG, { filename: 'l.png', contentType: 'image/png' })
    .attach('images', PNG, { filename: 'r.png', contentType: 'image/png' });

test('nuclear: add a pair (two frames), reject wrong count, then remove it', async () => {
  const app = makeApp();
  const test = (await createTest(app, USER_TOKEN)).body.test;
  const added = await addPair(app, USER_TOKEN, test.id);
  assert.equal(added.status, 201);
  assert.equal(added.body.test.nuclearPairs.length, 1);
  const pairId = added.body.test.nuclearPairs[0].id as string;

  // exactly two frames required
  const one = await bearer(request(app).post(`/v1/album/${test.id}/nuclear-pairs`), USER_TOKEN).attach('images', PNG, { filename: 'x.png', contentType: 'image/png' });
  assert.equal(one.status, 400);

  const removed = await bearer(request(app).delete(`/v1/album/${test.id}/nuclear-pairs/${pairId}`), USER_TOKEN);
  assert.equal(removed.status, 200);
  assert.equal(removed.body.test.nuclearPairs.length, 0);
});

test('nuclear: analyze returns active/passive %, charges non-admins, and stores per-pair result', async () => {
  const users = new FakeUsers();
  const album = new FakeAlbum();
  const app = createApp(new FakeMl(), fakeAuth, album, users, new FakeCommunication(), new FakeLedger(), new FakePhysiology(), new FakeAi(), new FakeCytomorphology(), baseOpts());
  const test = (await createTest(app, USER_TOKEN)).body.test;
  await addPair(app, USER_TOKEN, test.id);

  const res = await bearer(request(app).post(`/v1/album/${test.id}/nuclear/analyze`), USER_TOKEN);
  assert.equal(res.status, 200);
  assert.ok(res.body.result['Active nuclei'] > res.body.result['Passive nuclei']);
  assert.equal(res.body.pairs.length, 1);
  assert.equal(users.get('user1')?.credits, 90); // 100 - 10

  // no pairs → 409
  const empty = (await createTest(app, USER_TOKEN, 'empty')).body.test;
  assert.equal((await bearer(request(app).post(`/v1/album/${empty.id}/nuclear/analyze`), ADMIN_TOKEN)).status, 409);
});

test('nuclear: analyze blocks users without enough credits', async () => {
  const users = new FakeUsers();
  await users.update('user1', { credits: 5 });
  const app = createApp(new FakeMl(), fakeAuth, new FakeAlbum(), users, new FakeCommunication(), new FakeLedger(), new FakePhysiology(), new FakeAi(), new FakeCytomorphology(), baseOpts());
  const test = (await createTest(app, USER_TOKEN)).body.test;
  await addPair(app, USER_TOKEN, test.id);
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/nuclear/analyze`), USER_TOKEN)).status, 402);
});

test('nuclear: admin teaches from pair frames via the equalizer; users cannot teach', async () => {
  const ml = new FakeMl();
  const app = makeApp(ml);
  const test = (await createTest(app, ADMIN_TOKEN)).body.test;
  await addPair(app, ADMIN_TOKEN, test.id);

  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/nuclear/teach`), USER_TOKEN).send({ values: { 'Active nuclei': 1 } })).status, 403);

  const res = await bearer(request(app).post(`/v1/album/${test.id}/nuclear/teach`), ADMIN_TOKEN).send({ values: { 'Active nuclei': 1, 'Passive nuclei': 0.5 } });
  assert.equal(res.status, 200);
  // 2 frames × (4 active copies + 2 passive copies) = 12
  assert.equal(ml.taughtNuclear.length, 12);
  assert.equal(ml.taughtNuclear.filter((t) => t.label === 'Active nuclei').length, 8);
  // The chosen weights persist on the probe so the equalizer reseeds to them.
  assert.deepEqual(res.body.test.nuclearWeights, { 'Active nuclei': 1, 'Passive nuclei': 0.5 });
});

test('report: admin saves a finalized report; users cannot', async () => {
  const app = makeApp(new FakeMl());
  const test = (await createTest(app, ADMIN_TOKEN)).body.test;
  const report = {
    patientName: 'Ivan Ivanov',
    age: 40,
    diseases: [{ condition: 'Respiratory system diseases', percent: 30 }],
    nucleiActivePercent: 55,
    biologicalAge: 36,
    notes: 'Follow up in 3 months.',
  };
  assert.equal((await bearer(request(app).put(`/v1/album/${test.id}/report`), USER_TOKEN).send(report)).status, 403);

  const res = await bearer(request(app).put(`/v1/album/${test.id}/report`), ADMIN_TOKEN).send(report);
  assert.equal(res.status, 200);
  assert.equal(res.body.test.report.patientName, 'Ivan Ivanov');
  assert.equal(res.body.test.report.diseases[0].percent, 30);
  assert.ok(res.body.test.report.updatedAt);
});

test('report: rejects an out-of-range percent', async () => {
  const app = makeApp(new FakeMl());
  const test = (await createTest(app, ADMIN_TOKEN)).body.test;
  const bad = { patientName: 'X', age: 30, diseases: [{ condition: 'Liver diseases', percent: 150 }], nucleiActivePercent: null, biologicalAge: null, notes: '' };
  assert.equal((await bearer(request(app).put(`/v1/album/${test.id}/report`), ADMIN_TOKEN).send(bad)).status, 400);
});

test('report/generate: needs a verified probe, then computes diseases from the model (Healthy hidden)', async () => {
  const app = makeApp(new FakeMl());
  const test = (await createTest(app, ADMIN_TOKEN)).body.test;
  // Not verified yet → 409 and no report saved.
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/report/generate`), ADMIN_TOKEN)).status, 409);
  for (const img of test.images as { id: string }[]) await markImage(app, ADMIN_TOKEN, test.id, img.id, true);
  const res = await bearer(request(app).post(`/v1/album/${test.id}/report/generate`), ADMIN_TOKEN);
  assert.equal(res.status, 200);
  const diseases = res.body.test.report.diseases as { condition: string; percent: number }[];
  assert.ok(diseases.some((d) => d.condition === 'Malignant neoplasm' && d.percent === 85));
  assert.ok(!diseases.some((d) => d.condition === 'Healthy')); // Healthy never shown
  assert.ok(res.body.test.report.updatedAt);
});

test('report/generate: a user without enough credits is blocked (402)', async () => {
  const users = new FakeUsers();
  await users.update('user1', { credits: 5 });
  const app = createApp(new FakeMl(), fakeAuth, new FakeAlbum(), users, new FakeCommunication(), new FakeLedger(), new FakePhysiology(), new FakeAi(), new FakeCytomorphology(), baseOpts());
  const test = (await createTest(app, USER_TOKEN)).body.test;
  for (const img of test.images as { id: string }[]) await markImage(app, ADMIN_TOKEN, test.id, img.id, true);
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/report/generate`), USER_TOKEN)).status, 402);
});

// --- AI Analyze (§4E) — standalone, admin-only for now ---
test('ai-analyze: 409 on an unverified probe (same gate as /diagnose)', async () => {
  const { app } = observationsApp();
  const test = (await createTest(app, ADMIN_TOKEN)).body.test;
  const res = await bearer(request(app).post(`/v1/album/${test.id}/ai-analyze`), ADMIN_TOKEN);
  assert.equal(res.status, 409);
  assert.equal(res.body.error, 'not_verified');
});

test('ai-analyze: happy path computes live numbers and saves onto AlbumTest.aiObservations (free, no report needed)', async () => {
  const { app } = observationsApp();
  const test = (await createTest(app, ADMIN_TOKEN)).body.test;
  for (const img of test.images as { id: string }[]) await markImage(app, ADMIN_TOKEN, test.id, img.id, true);
  // No /report/generate call — this is the "standalone" path.
  const res = await bearer(request(app).post(`/v1/album/${test.id}/ai-analyze`), ADMIN_TOKEN);
  assert.equal(res.status, 200);
  assert.equal(res.body.test.report, null); // untouched — aiObservations lives on the probe, not the report
  assert.equal(res.body.test.aiObservations.synthesis, 'overall summary');
  assert.equal(res.body.test.aiObservations.cytology.available, true);
});

test('ai-analyze: one failed section still yields a synthesis from the rest', async () => {
  const { app, ai } = observationsApp();
  ai.failSection = true;
  const test = (await createTest(app, ADMIN_TOKEN)).body.test;
  for (const img of test.images as { id: string }[]) await markImage(app, ADMIN_TOKEN, test.id, img.id, true);
  const res = await bearer(request(app).post(`/v1/album/${test.id}/ai-analyze`), ADMIN_TOKEN);
  assert.equal(res.status, 200);
  assert.equal(res.body.test.aiObservations.cytology.available, false);
  assert.equal(res.body.test.aiObservations.synthesis, 'overall summary'); // other 3 sections still fed the synthesis
});

test('ai-analyze: 503 when the service is not configured', async () => {
  const { app, ai } = observationsApp();
  ai.available = false;
  const test = (await createTest(app, ADMIN_TOKEN)).body.test;
  for (const img of test.images as { id: string }[]) await markImage(app, ADMIN_TOKEN, test.id, img.id, true);
  const res = await bearer(request(app).post(`/v1/album/${test.id}/ai-analyze`), ADMIN_TOKEN);
  assert.equal(res.status, 503);
  assert.equal(res.body.error, 'service_unavailable');
});

test('ai-analyze: 401 without a token, 403 for a signed-in non-admin', async () => {
  const { app } = observationsApp();
  const test = (await createTest(app, ADMIN_TOKEN)).body.test;
  assert.equal((await request(app).post(`/v1/album/${test.id}/ai-analyze`)).status, 401);
  assert.equal((await bearer(request(app).post(`/v1/album/${test.id}/ai-analyze`), USER_TOKEN)).status, 403);
});

test('ai-analyze: cytology input is null when no cytomorphology parameters are defined', async () => {
  const { app, ai } = observationsApp();
  const test = (await createTest(app, ADMIN_TOKEN)).body.test;
  for (const img of test.images as { id: string }[]) await markImage(app, ADMIN_TOKEN, test.id, img.id, true);
  await bearer(request(app).post(`/v1/album/${test.id}/ai-analyze`), ADMIN_TOKEN);
  assert.equal(ai.lastInput?.cytology, null);
});

test('ai-analyze: cytology input carries base64 etalon + probe images once parameters are defined', async () => {
  const { app, ai, cytomorphology } = observationsApp();
  await cytomorphology.add('Oval nuclear form', 'Smooth, symmetric, evenly rounded outline.', { data: PNG, ext: 'png' });
  const test = (await createTest(app, ADMIN_TOKEN)).body.test;
  for (const img of test.images as { id: string }[]) await markImage(app, ADMIN_TOKEN, test.id, img.id, true);
  await bearer(request(app).post(`/v1/album/${test.id}/ai-analyze`), ADMIN_TOKEN);
  const cytology = ai.lastInput?.cytology;
  assert.ok(cytology);
  assert.equal(cytology!.params.length, 1);
  assert.equal(cytology!.params[0]!.name, 'Oval nuclear form');
  assert.equal(cytology!.params[0]!.description, 'Smooth, symmetric, evenly rounded outline.');
  assert.equal(cytology!.params[0]!.mediaType, 'image/png');
  assert.ok(cytology!.params[0]!.imageBase64.length > 0);
  assert.equal(cytology!.probeImages.length, (test.images as unknown[]).length);
});

// --- Cytomorphology reference parameters (§4E etalons) — admin-only ---
test('cytomorphology-params: admin adds, lists, fetches the image, and deletes', async () => {
  const { app, cytomorphology } = observationsApp();
  const listEmpty = await bearer(request(app).get('/v1/cytomorphology-params'), ADMIN_TOKEN);
  assert.deepEqual(listEmpty.body.params, []);

  const added = await bearer(attachImage(request(app).post('/v1/cytomorphology-params')), ADMIN_TOKEN)
    .field('name', 'Oval nuclear form')
    .field('description', 'Smooth, symmetric, evenly rounded outline.');
  assert.equal(added.status, 201);
  assert.equal(added.body.param.name, 'Oval nuclear form');
  assert.equal(added.body.param.description, 'Smooth, symmetric, evenly rounded outline.');
  const paramId = added.body.param.id as string;

  const list = await bearer(request(app).get('/v1/cytomorphology-params'), ADMIN_TOKEN);
  assert.equal(list.body.params.length, 1);

  const image = await bearer(request(app).get(`/v1/cytomorphology-params/${paramId}/image`), ADMIN_TOKEN);
  assert.equal(image.status, 200);
  assert.equal(image.headers['content-type'], 'image/png');
  // Grayscaled at ingestion (same as every other image route) — still a valid PNG
  // (magic bytes preserved) but re-encoded, so not the original upload bytes.
  const stored = await cytomorphology.getImage(paramId);
  assert.deepEqual(stored!.data.subarray(0, 8), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  assert.notEqual(Buffer.compare(stored!.data, PNG), 0);

  const del = await bearer(request(app).delete(`/v1/cytomorphology-params/${paramId}`), ADMIN_TOKEN);
  assert.equal(del.status, 200);
  const listAfter = await bearer(request(app).get('/v1/cytomorphology-params'), ADMIN_TOKEN);
  assert.deepEqual(listAfter.body.params, []);
});

test('cytomorphology-params: description is optional and defaults to empty', async () => {
  const { app } = observationsApp();
  const added = await bearer(attachImage(request(app).post('/v1/cytomorphology-params')), ADMIN_TOKEN).field('name', 'Oval nuclear form');
  assert.equal(added.status, 201);
  assert.equal(added.body.param.description, '');
});

test('cytomorphology-params: rejects a missing name, an over-long description, or a non-image file', async () => {
  const { app } = observationsApp();
  const noName = await bearer(attachImage(request(app).post('/v1/cytomorphology-params')), ADMIN_TOKEN);
  assert.equal(noName.status, 400);

  const longDescription = await bearer(attachImage(request(app).post('/v1/cytomorphology-params')), ADMIN_TOKEN)
    .field('name', 'Oval nuclear form')
    .field('description', 'x'.repeat(1001));
  assert.equal(longDescription.status, 400);

  const notAnImage = await bearer(request(app).post('/v1/cytomorphology-params'), ADMIN_TOKEN)
    .field('name', 'Bad')
    .attach('images', Buffer.from('not an image'), { filename: 'x.png', contentType: 'image/png' });
  assert.equal(notAnImage.status, 415);
});

test('cytomorphology-params: edits name, description, and image independently, keeping omitted fields', async () => {
  const { app, cytomorphology } = observationsApp();
  const added = await bearer(attachImage(request(app).post('/v1/cytomorphology-params')), ADMIN_TOKEN)
    .field('name', 'Oval nuclear form')
    .field('description', 'Original description.');
  const paramId = added.body.param.id as string;

  // Rename only — description untouched.
  const renamed = await bearer(request(app).patch(`/v1/cytomorphology-params/${paramId}`), ADMIN_TOKEN).field('name', 'Round nuclear form');
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.param.name, 'Round nuclear form');
  assert.equal(renamed.body.param.description, 'Original description.');

  // Description only — name untouched.
  const redescribed = await bearer(request(app).patch(`/v1/cytomorphology-params/${paramId}`), ADMIN_TOKEN).field('description', 'Updated description.');
  assert.equal(redescribed.status, 200);
  assert.equal(redescribed.body.param.name, 'Round nuclear form');
  assert.equal(redescribed.body.param.description, 'Updated description.');

  // Image only — replaces the stored bytes (still grayscaled at ingestion).
  const reimaged = await bearer(attachImage(request(app).patch(`/v1/cytomorphology-params/${paramId}`)), ADMIN_TOKEN);
  assert.equal(reimaged.status, 200);
  const stored = await cytomorphology.getImage(paramId);
  assert.deepEqual(stored!.data.subarray(0, 8), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
});

test('cytomorphology-params: PATCH validates fields and 404s for an unknown id', async () => {
  const { app } = observationsApp();
  const added = await bearer(attachImage(request(app).post('/v1/cytomorphology-params')), ADMIN_TOKEN).field('name', 'Oval nuclear form');
  const paramId = added.body.param.id as string;

  const badName = await bearer(request(app).patch(`/v1/cytomorphology-params/${paramId}`), ADMIN_TOKEN).field('name', '');
  assert.equal(badName.status, 400);

  const badDescription = await bearer(request(app).patch(`/v1/cytomorphology-params/${paramId}`), ADMIN_TOKEN).field('description', 'x'.repeat(1001));
  assert.equal(badDescription.status, 400);

  const tooManyImages = await bearer(request(app).patch(`/v1/cytomorphology-params/${paramId}`), ADMIN_TOKEN)
    .attach('images', PNG, { filename: 'a.png', contentType: 'image/png' })
    .attach('images', PNG, { filename: 'b.png', contentType: 'image/png' });
  assert.equal(tooManyImages.status, 400);

  const unknown = await bearer(request(app).patch('/v1/cytomorphology-params/does-not-exist'), ADMIN_TOKEN).field('name', 'x');
  assert.equal(unknown.status, 404);
});

test('cytomorphology-params: non-admins are forbidden on every route', async () => {
  const { app } = observationsApp();
  assert.equal((await bearer(request(app).get('/v1/cytomorphology-params'), USER_TOKEN)).status, 403);
  assert.equal((await bearer(attachImage(request(app).post('/v1/cytomorphology-params')), USER_TOKEN).field('name', 'x')).status, 403);
  assert.equal((await bearer(request(app).patch('/v1/cytomorphology-params/x'), USER_TOKEN).field('name', 'x')).status, 403);
  assert.equal((await bearer(request(app).delete('/v1/cytomorphology-params/x'), USER_TOKEN)).status, 403);
  assert.equal((await bearer(request(app).get('/v1/cytomorphology-params/x/image'), USER_TOKEN)).status, 403);
});

test('physiology: admin reads + saves edges; users are forbidden; bad edges rejected', async () => {
  const app = makeApp(new FakeMl());
  assert.equal((await bearer(request(app).get('/v1/physiology'), USER_TOKEN)).status, 403);
  const get = await bearer(request(app).get('/v1/physiology'), ADMIN_TOKEN);
  assert.equal(get.status, 200);
  assert.ok(Array.isArray(get.body.edges));

  const edges = [{ from: 'Liver diseases', to: 'Pancreatic diseases', weight: 0.5 }];
  assert.equal((await bearer(request(app).put('/v1/physiology'), USER_TOKEN).send({ edges })).status, 403);
  const put = await bearer(request(app).put('/v1/physiology'), ADMIN_TOKEN).send({ edges });
  assert.equal(put.status, 200);
  assert.deepEqual(put.body.edges, edges);
  assert.equal((await bearer(request(app).put('/v1/physiology'), ADMIN_TOKEN).send({ edges: [{ from: 'X', to: 'Y', weight: 2 }] })).status, 400);
});

test('unknown routes return a clean 404', async () => {
  const res = await request(makeApp()).get('/nope');
  assert.equal(res.status, 404);
});
