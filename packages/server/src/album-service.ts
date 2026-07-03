import { mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DEFAULT_SYSTEM, type Magnification, type System } from './classes.js';
import type { AiObservations } from './ai-observation.js';

/**
 * One image belonging to a test. Magnification, verdict (good/bad/unmarked) and
 * teaching are all per-image now — a probe mixes 200x and 400x images, each
 * marked and taught individually.
 */
export interface AlbumImage {
  id: string;
  ext: string;
  bytes: number;
  magnification: Magnification;
  /** Verdict: true = good, false = bad, null = not marked yet. */
  acceptable: boolean | null;
  /** ISO timestamp this image was last taught to the verification model; null if never. */
  taughtAt: string | null;
  /** ISO timestamp this image was last used to train the diagnosis model; null if never. */
  diagnosisTaughtAt: string | null;
}

/**
 * Structured patient questionnaire attached to a probe (filled by any user).
 * Repeatable sections are arrays of {year?, area, severity}; single-choice
 * answers live in `single` keyed by a stable item key. `consent` (GDPR) is
 * required to save. Wired into diagnosis scoring in Phase 2.
 */
export interface QAreaEntry {
  year: number | null;
  area: string;
  severity: 'light' | 'medium' | 'hard';
}
export interface QComplaintEntry {
  area: string;
  severity: 'light' | 'medium' | 'hard';
}
export interface QBadHabitEntry {
  type: 'alcohol' | 'smoking' | 'other';
  frequency: 'rare' | 'medium' | 'often';
}
export interface Questionnaire {
  sex: 'male' | 'female' | 'other';
  /** Patient age in years (0–120); null until filled. */
  age: number | null;
  operations: QAreaEntry[];
  injuries: QAreaEntry[];
  pastDiseases: QAreaEntry[];
  chronicDiseases: QAreaEntry[];
  complaints: QComplaintEntry[];
  badHabits: QBadHabitEntry[];
  qualityOfPregnancy: ('normal' | 'light' | 'hard')[];
  single: Record<string, string>;
  /** Free-text notes the responder can add to the questionnaire; '' until filled. */
  notes: string;
  /** Explicit GDPR consent — required to save. */
  consent: boolean;
  updatedAt: string;
}

/** A "test" (probe): a titled, described group of per-magnification images. */
export interface AlbumTest {
  id: string;
  owner: string;
  title: string;
  description: string;
  /** System/organ this probe samples; scopes the good/bad comparison. */
  system: System;
  createdAt: string;
  updatedAt: string;
  images: AlbumImage[];
  /**
   * Admin override: allow Phase 2 diagnosis on this probe even if its images
   * aren't all verified good. Granted by approving a user's permission request.
   */
  diagnosisAllowed: boolean;
  /**
   * Per-probe diagnoses the admin has set by hand (condition → fit 0..1): how
   * similar this probe's images are to each disease's etalons. When non-empty,
   * these are returned by /diagnose instead of the model's computation.
   */
  diagnoses: Record<string, number>;
  /** Patient questionnaire (mandatory fields + GDPR consent); null until filled. */
  questionnaire: Questionnaire | null;
  /**
   * Free-text specialist notes authored by an admin. Display-only commentary on
   * the probe — it is **never** read by any model/classification path (verify,
   * diagnose, or nuclear). Users see it read-only; only admins can edit it.
   */
  notes: string;
  /** Phase 3 — Cells Nuclear Activity: pairs of frames (max-left/max-right). */
  nuclearPairs: NuclearPair[];
  /**
   * Admin's hand-set nuclear activity for this probe (class → weight 0..1, e.g.
   * { 'Active nuclei': 0.6, 'Passive nuclei': 0.4 }). Persisted so the teach
   * equalizer reseeds to the saved value; also the weights last taught from.
   */
  nuclearWeights: Record<string, number>;
  /**
   * Admin-finalized report. Derived defaults are computed on the client from this
   * probe's data; an admin may override any shown value and save it here, so users
   * see the finalized read-only version. null until an admin saves a report.
   */
  report: ProbeReport | null;
  /**
   * Claude-generated non-diagnostic narrative (§4E) — independent of `report`,
   * computed directly from the probe's current diagnosis/nuclear/questionnaire
   * data by `POST /ai-analyze` (admin-only for now). Null until run at least once.
   */
  aiObservations: AiObservations | null;
}

/**
 * A per-probe report an admin finalizes (and any user can view + download as PDF).
 * Values start derived from the probe (title, questionnaire age, diagnoses, nuclear
 * analysis, notes) but are stored here once an admin edits/saves, so they can
 * intentionally diverge from the live model. `percent` values are 0..100.
 */
export interface ProbeReport {
  /** Patient name (defaults to the probe title). */
  patientName: string;
  /** Patient sex (defaults to the questionnaire); null if unknown. */
  sex: 'male' | 'female' | 'other' | null;
  /** Patient age in years (defaults to the questionnaire age); null if unknown. */
  age: number | null;
  /** Disease matches to show (name + percent 0..100). "Healthy" is never included. */
  diseases: { condition: string; percent: number }[];
  /** Electro-active nuclei share, % (0..100); null if not measured. */
  nucleiActivePercent: number | null;
  /** Estimated biological age from the nuclei %; null if not derivable. */
  biologicalAge: number | null;
  /** Specialist notes (defaults to the probe notes). */
  notes: string;
  updatedAt: string;
}

/** One stored frame of a nuclear-activity pair. */
export interface NuclearImage {
  id: string;
  ext: string;
  bytes: number;
}

/**
 * A Cells Nuclear Activity pair: two video frames a user picked — the nuclei at
 * their max-left and max-right positions. `result` is the last analysis (% per
 * class, 0..1), or null if not analyzed yet.
 */
export interface NuclearPair {
  id: string;
  left: NuclearImage;
  right: NuclearImage;
  createdAt: string;
  result: Record<string, number> | null;
}

/** Two image buffers (the picked frames) for a new nuclear pair. */
export interface NewNuclearPair {
  left: { data: Buffer; ext: string };
  right: { data: Buffer; ext: string };
}

export interface NewImage {
  data: Buffer;
  ext: string;
  magnification: Magnification;
  /** Initial verdict (admin-set at upload); null = unmarked. */
  acceptable: boolean | null;
}
export interface CreateTestInput {
  owner: string;
  title: string;
  description: string;
  system: System;
  images: NewImage[];
}
export interface UpdateTestInput {
  title?: string | undefined;
  description?: string | undefined;
  system?: System | undefined;
}

/** A stored image's metadata plus its bytes (for analyze/teach). */
export type StoredImage = AlbumImage & { data: Buffer };

/**
 * Per-user album of "tests" (grouped images + title + description). Access
 * control (owner vs admin) is enforced in routes.
 */
export interface AlbumService {
  create(input: CreateTestInput): Promise<AlbumTest>;
  /** owner omitted → all tests (admin). Newest first. */
  list(owner?: string): Promise<AlbumTest[]>;
  get(testId: string): Promise<AlbumTest | null>;
  getImage(testId: string, imageId: string): Promise<{ ext: string; data: Buffer } | null>;
  /** All images of a test with their bytes + metadata (for analyze/teach). */
  readImages(testId: string): Promise<StoredImage[]>;
  update(testId: string, patch: UpdateTestInput): Promise<AlbumTest | null>;
  /** Append images to an existing test. */
  addImages(testId: string, images: NewImage[]): Promise<AlbumTest | null>;
  /** Remove one image from a test (no-op if the image isn't found). */
  removeImage(testId: string, imageId: string): Promise<AlbumTest | null>;
  /** Set one image's verdict (good/bad/unmarked); resets its taughtAt if it changed. */
  markImage(testId: string, imageId: string, acceptable: boolean | null): Promise<AlbumTest | null>;
  /** Stamp one image as taught to the model. */
  markImageTaught(testId: string, imageId: string): Promise<AlbumTest | null>;
  /** Admin override: allow/deny diagnosis on a probe regardless of its verdict. */
  setDiagnosisAllowed(testId: string, allowed: boolean): Promise<AlbumTest | null>;
  /** Admin: set the probe's hand-picked per-condition diagnoses (fit 0..1). */
  setDiagnoses(testId: string, diagnoses: Record<string, number>): Promise<AlbumTest | null>;
  /** Stamp every good image as used to train the diagnosis model. */
  stampDiagnosisTaught(testId: string): Promise<AlbumTest | null>;
  /** Save the probe's patient questionnaire. */
  setQuestionnaire(testId: string, questionnaire: Questionnaire): Promise<AlbumTest | null>;
  /** Admin: set the probe's free-text specialist notes (display-only). */
  setNotes(testId: string, notes: string): Promise<AlbumTest | null>;
  /** Add a Cells Nuclear Activity pair (two picked frames). */
  addNuclearPair(testId: string, pair: NewNuclearPair): Promise<AlbumTest | null>;
  /** Remove one nuclear pair (and its frame files). */
  removeNuclearPair(testId: string, pairId: string): Promise<AlbumTest | null>;
  /** Read one nuclear frame's bytes by image id. */
  getNuclearImage(testId: string, imageId: string): Promise<{ ext: string; data: Buffer } | null>;
  /** All nuclear frames (both sides of every pair) with bytes — for teach/analyze. */
  readNuclearImages(testId: string): Promise<{ id: string; ext: string; data: Buffer }[]>;
  /** Store the analysis result (% per class) on one pair. */
  setNuclearResult(testId: string, pairId: string, result: Record<string, number>): Promise<AlbumTest | null>;
  /** Admin: persist the probe's hand-set nuclear activity weights (class → 0..1). */
  setNuclearWeights(testId: string, weights: Record<string, number>): Promise<AlbumTest | null>;
  /** Admin: persist the finalized per-probe report (any user can then view/download it). */
  setReport(testId: string, report: ProbeReport): Promise<AlbumTest | null>;
  /** Persist the result of §4E's standalone AI analysis. */
  setAiObservations(testId: string, observations: AiObservations | null): Promise<AlbumTest | null>;
  remove(testId: string): Promise<boolean>;
}

/** Strip anything that isn't a safe path segment (prevents traversal via username). */
const safeSegment = (s: string): string => s.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'unknown';

/**
 * File-backed album: image bytes under albums/<owner>/<testId>/<imageId>.<ext>,
 * test metadata (incl. its image list) in tests.jsonl.
 *
 * All read-modify-write operations on the index are serialized (one at a time)
 * and writes retry on transient Windows file locks (EBUSY/EPERM).
 */
export class FileAlbumService implements AlbumService {
  /** Serializes mutating ops so concurrent requests can't corrupt or lock the index. */
  private mutations: Promise<unknown> = Promise.resolve();

  constructor(private readonly dir: string) {}

  private get indexFile(): string {
    return join(this.dir, 'tests.jsonl');
  }

  private testDir(owner: string, testId: string): string {
    return join(this.dir, safeSegment(owner), testId);
  }

  create(input: CreateTestInput): Promise<AlbumTest> {
    return this.enqueue(async () => {
      const id = randomUUID();
      const dir = this.testDir(input.owner, id);
      await mkdir(dir, { recursive: true });
      const images: AlbumImage[] = [];
      for (const img of input.images) {
        const imageId = randomUUID();
        await this.writeFileSafe(join(dir, `${imageId}.${img.ext}`), img.data);
        images.push({ id: imageId, ext: img.ext, bytes: img.data.byteLength, magnification: img.magnification, acceptable: img.acceptable, taughtAt: null, diagnosisTaughtAt: null });
      }
      const now = new Date().toISOString();
      const test: AlbumTest = {
        id,
        owner: input.owner,
        title: input.title,
        description: input.description,
        system: input.system,
        createdAt: now,
        updatedAt: now,
        images,
        diagnosisAllowed: false,
        diagnoses: {},
        questionnaire: null,
        notes: '',
        nuclearPairs: [],
        nuclearWeights: {},
        report: null,
        aiObservations: null,
      };
      const all = await this.readIndex();
      all.push(test);
      await this.rewrite(all);
      return test;
    });
  }

  async list(owner?: string): Promise<AlbumTest[]> {
    const all = await this.readIndex();
    const filtered = owner ? all.filter((t) => t.owner === owner) : all;
    return filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async get(testId: string): Promise<AlbumTest | null> {
    return (await this.readIndex()).find((t) => t.id === testId) ?? null;
  }

  async getImage(testId: string, imageId: string): Promise<{ ext: string; data: Buffer } | null> {
    const test = await this.get(testId);
    const image = test?.images.find((i) => i.id === imageId);
    if (!test || !image) {
      return null;
    }
    const data = await readFile(join(this.testDir(test.owner, test.id), `${image.id}.${image.ext}`));
    return { ext: image.ext, data };
  }

  async readImages(testId: string): Promise<StoredImage[]> {
    const test = await this.get(testId);
    if (!test) {
      return [];
    }
    const out: StoredImage[] = [];
    for (const image of test.images) {
      out.push({ ...image, data: await readFile(join(this.testDir(test.owner, test.id), `${image.id}.${image.ext}`)) });
    }
    return out;
  }

  update(testId: string, patch: UpdateTestInput): Promise<AlbumTest | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((t) => t.id === testId);
      if (index < 0) {
        return null;
      }
      const current = all[index]!;
      const updated: AlbumTest = {
        ...current,
        title: patch.title ?? current.title,
        description: patch.description ?? current.description,
        system: patch.system ?? current.system,
        updatedAt: new Date().toISOString(),
      };
      all[index] = updated;
      await this.rewrite(all);
      return updated;
    });
  }

  addImages(testId: string, images: NewImage[]): Promise<AlbumTest | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((t) => t.id === testId);
      if (index < 0) {
        return null;
      }
      const test = all[index]!;
      const dir = this.testDir(test.owner, test.id);
      await mkdir(dir, { recursive: true });
      for (const img of images) {
        const imageId = randomUUID();
        await this.writeFileSafe(join(dir, `${imageId}.${img.ext}`), img.data);
        test.images.push({ id: imageId, ext: img.ext, bytes: img.data.byteLength, magnification: img.magnification, acceptable: img.acceptable, taughtAt: null, diagnosisTaughtAt: null });
      }
      test.updatedAt = new Date().toISOString();
      all[index] = test;
      await this.rewrite(all);
      return test;
    });
  }

  removeImage(testId: string, imageId: string): Promise<AlbumTest | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((t) => t.id === testId);
      if (index < 0) {
        return null;
      }
      const test = all[index]!;
      const img = test.images.find((i) => i.id === imageId);
      if (img) {
        await rm(join(this.testDir(test.owner, test.id), `${img.id}.${img.ext}`), { force: true });
        test.images = test.images.filter((i) => i.id !== imageId);
        test.updatedAt = new Date().toISOString();
        all[index] = test;
        await this.rewrite(all);
      }
      return test;
    });
  }

  markImage(testId: string, imageId: string, acceptable: boolean | null): Promise<AlbumTest | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((t) => t.id === testId);
      if (index < 0) {
        return null;
      }
      const test = all[index]!;
      const image = test.images.find((i) => i.id === imageId);
      if (image && image.acceptable !== acceptable) {
        image.acceptable = acceptable;
        image.taughtAt = null; // verdict changed → no longer reflects what was taught
        test.updatedAt = new Date().toISOString();
        all[index] = test;
        await this.rewrite(all);
      }
      return test;
    });
  }

  markImageTaught(testId: string, imageId: string): Promise<AlbumTest | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((t) => t.id === testId);
      if (index < 0) {
        return null;
      }
      const test = all[index]!;
      const image = test.images.find((i) => i.id === imageId);
      if (image) {
        image.taughtAt = new Date().toISOString();
        all[index] = test;
        await this.rewrite(all);
      }
      return test;
    });
  }

  setDiagnosisAllowed(testId: string, allowed: boolean): Promise<AlbumTest | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((t) => t.id === testId);
      if (index < 0) {
        return null;
      }
      const test = all[index]!;
      if (test.diagnosisAllowed !== allowed) {
        test.diagnosisAllowed = allowed;
        test.updatedAt = new Date().toISOString();
        all[index] = test;
        await this.rewrite(all);
      }
      return test;
    });
  }

  setDiagnoses(testId: string, diagnoses: Record<string, number>): Promise<AlbumTest | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((t) => t.id === testId);
      if (index < 0) {
        return null;
      }
      const test = all[index]!;
      test.diagnoses = diagnoses;
      test.updatedAt = new Date().toISOString();
      all[index] = test;
      await this.rewrite(all);
      return test;
    });
  }

  setNuclearWeights(testId: string, weights: Record<string, number>): Promise<AlbumTest | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((t) => t.id === testId);
      if (index < 0) {
        return null;
      }
      const test = all[index]!;
      test.nuclearWeights = weights;
      test.updatedAt = new Date().toISOString();
      all[index] = test;
      await this.rewrite(all);
      return test;
    });
  }

  setReport(testId: string, report: ProbeReport): Promise<AlbumTest | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((t) => t.id === testId);
      if (index < 0) {
        return null;
      }
      const test = all[index]!;
      test.report = report;
      test.updatedAt = new Date().toISOString();
      all[index] = test;
      await this.rewrite(all);
      return test;
    });
  }

  setAiObservations(testId: string, observations: AiObservations | null): Promise<AlbumTest | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((t) => t.id === testId);
      if (index < 0) {
        return null;
      }
      const test = all[index]!;
      test.aiObservations = observations;
      test.updatedAt = new Date().toISOString();
      all[index] = test;
      await this.rewrite(all);
      return test;
    });
  }

  setQuestionnaire(testId: string, questionnaire: Questionnaire): Promise<AlbumTest | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((t) => t.id === testId);
      if (index < 0) {
        return null;
      }
      const test = all[index]!;
      test.questionnaire = questionnaire;
      test.updatedAt = new Date().toISOString();
      all[index] = test;
      await this.rewrite(all);
      return test;
    });
  }

  setNotes(testId: string, notes: string): Promise<AlbumTest | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((t) => t.id === testId);
      if (index < 0) {
        return null;
      }
      const test = all[index]!;
      test.notes = notes;
      test.updatedAt = new Date().toISOString();
      all[index] = test;
      await this.rewrite(all);
      return test;
    });
  }

  addNuclearPair(testId: string, pair: NewNuclearPair): Promise<AlbumTest | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((t) => t.id === testId);
      if (index < 0) {
        return null;
      }
      const test = all[index]!;
      const dir = this.testDir(test.owner, test.id);
      await mkdir(dir, { recursive: true });
      const store = async (img: { data: Buffer; ext: string }): Promise<NuclearImage> => {
        const id = randomUUID();
        await this.writeFileSafe(join(dir, `${id}.${img.ext}`), img.data);
        return { id, ext: img.ext, bytes: img.data.byteLength };
      };
      test.nuclearPairs.push({
        id: randomUUID(),
        left: await store(pair.left),
        right: await store(pair.right),
        createdAt: new Date().toISOString(),
        result: null,
      });
      test.updatedAt = new Date().toISOString();
      all[index] = test;
      await this.rewrite(all);
      return test;
    });
  }

  removeNuclearPair(testId: string, pairId: string): Promise<AlbumTest | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((t) => t.id === testId);
      if (index < 0) {
        return null;
      }
      const test = all[index]!;
      const pair = test.nuclearPairs.find((p) => p.id === pairId);
      if (pair) {
        const dir = this.testDir(test.owner, test.id);
        await rm(join(dir, `${pair.left.id}.${pair.left.ext}`), { force: true });
        await rm(join(dir, `${pair.right.id}.${pair.right.ext}`), { force: true });
        test.nuclearPairs = test.nuclearPairs.filter((p) => p.id !== pairId);
        test.updatedAt = new Date().toISOString();
        all[index] = test;
        await this.rewrite(all);
      }
      return test;
    });
  }

  async getNuclearImage(testId: string, imageId: string): Promise<{ ext: string; data: Buffer } | null> {
    const test = await this.get(testId);
    if (!test) {
      return null;
    }
    for (const pair of test.nuclearPairs) {
      const img = [pair.left, pair.right].find((i) => i.id === imageId);
      if (img) {
        const data = await readFile(join(this.testDir(test.owner, test.id), `${img.id}.${img.ext}`));
        return { ext: img.ext, data };
      }
    }
    return null;
  }

  async readNuclearImages(testId: string): Promise<{ id: string; ext: string; data: Buffer }[]> {
    const test = await this.get(testId);
    if (!test) {
      return [];
    }
    const out: { id: string; ext: string; data: Buffer }[] = [];
    for (const pair of test.nuclearPairs) {
      for (const img of [pair.left, pair.right]) {
        out.push({ id: img.id, ext: img.ext, data: await readFile(join(this.testDir(test.owner, test.id), `${img.id}.${img.ext}`)) });
      }
    }
    return out;
  }

  setNuclearResult(testId: string, pairId: string, result: Record<string, number>): Promise<AlbumTest | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((t) => t.id === testId);
      if (index < 0) {
        return null;
      }
      const test = all[index]!;
      const pair = test.nuclearPairs.find((p) => p.id === pairId);
      if (pair) {
        pair.result = result;
        test.updatedAt = new Date().toISOString();
        all[index] = test;
        await this.rewrite(all);
      }
      return test;
    });
  }

  stampDiagnosisTaught(testId: string): Promise<AlbumTest | null> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const index = all.findIndex((t) => t.id === testId);
      if (index < 0) {
        return null;
      }
      const test = all[index]!;
      const now = new Date().toISOString();
      for (const image of test.images) {
        if (image.acceptable === true) image.diagnosisTaughtAt = now;
      }
      test.updatedAt = now;
      all[index] = test;
      await this.rewrite(all);
      return test;
    });
  }

  remove(testId: string): Promise<boolean> {
    return this.enqueue(async () => {
      const all = await this.readIndex();
      const test = all.find((t) => t.id === testId);
      if (!test) {
        return false;
      }
      await rm(this.testDir(test.owner, test.id), { recursive: true, force: true });
      await this.rewrite(all.filter((t) => t.id !== testId));
      return true;
    });
  }

  private async readIndex(): Promise<AlbumTest[]> {
    try {
      const raw = await readFile(this.indexFile, 'utf8');
      return raw
        .split('\n')
        .filter((l) => l.trim().length > 0)
        .map((l) => {
          // Legacy rows had test-level magnification/acceptable/taughtAt; migrate them
          // onto each image (which is where these now live).
          const t = JSON.parse(l) as AlbumTest & {
            magnification?: Magnification;
            acceptable?: boolean | null;
          };
          const images = (t.images ?? []).map((img) => ({
            id: img.id,
            ext: img.ext,
            bytes: img.bytes,
            magnification: img.magnification ?? t.magnification ?? '200x',
            acceptable: img.acceptable !== undefined ? img.acceptable : (t.acceptable ?? null),
            taughtAt: img.taughtAt ?? null,
            diagnosisTaughtAt: img.diagnosisTaughtAt ?? null,
          }));
          return {
            id: t.id,
            owner: t.owner,
            title: t.title,
            description: t.description,
            system: t.system ?? DEFAULT_SYSTEM,
            createdAt: t.createdAt,
            updatedAt: t.updatedAt,
            images,
            diagnosisAllowed: t.diagnosisAllowed ?? false,
            diagnoses: t.diagnoses ?? {},
            // Old free-text questionnaires (no `sex`) are incompatible with the structured
            // shape; drop them so a fresh structured one can be filled. Structured ones
            // predating `age`/`notes` get those backfilled.
            questionnaire:
              t.questionnaire && 'sex' in t.questionnaire
                ? { ...t.questionnaire, age: t.questionnaire.age ?? null, notes: t.questionnaire.notes ?? '' }
                : null,
            notes: t.notes ?? '',
            nuclearPairs: (t.nuclearPairs ?? []).map((p) => ({
              id: p.id,
              left: p.left,
              right: p.right,
              createdAt: p.createdAt,
              result: p.result ?? null,
            })),
            nuclearWeights: t.nuclearWeights ?? {},
            report: t.report ?? null,
            aiObservations: t.aiObservations ?? null,
          };
        });
    } catch {
      return [];
    }
  }

  private async rewrite(tests: AlbumTest[]): Promise<void> {
    await this.writeFileSafe(this.indexFile, tests.map((t) => JSON.stringify(t)).join('\n') + (tests.length ? '\n' : ''));
  }

  /** Write a file, retrying briefly on transient Windows locks (EBUSY/EPERM, e.g. antivirus). */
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
