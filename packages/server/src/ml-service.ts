import { CellClassifier } from '@biocell/ml-core';
import type { Embedder, Prediction } from '@biocell/ml-core';
import { mkdir, writeFile, appendFile, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { MlService } from './ml.js';

/** Strip anything that isn't a safe folder-name character (prevents traversal). */
const safeLabelDir = (label: string): string =>
  label.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'unlabeled';

/**
 * Concrete MlService backed by ml-core (frozen MobileNet + KNN).
 * Owns the singleton model and the on-disk example/provenance store.
 */
export class BioCellMlService implements MlService {
  private readonly embedder: Embedder;
  private classifier: CellClassifier | null = null;
  private diagnosis: CellClassifier | null = null;
  private nuclear: CellClassifier | null = null;
  private ready = false;

  constructor(private readonly opts: { modelPath: string; examplesDir: string; embedder: Embedder }) {
    this.embedder = opts.embedder;
  }

  /** Where the diagnosis model persists — alongside the verification model. */
  private get diagnosisPath(): string {
    return join(dirname(this.opts.modelPath), 'diagnosis.json');
  }

  /** Where the nuclear-activity model persists. */
  private get nuclearPath(): string {
    return join(dirname(this.opts.modelPath), 'nuclear.json');
  }

  /**
   * Load MobileNet, then bring each model up. The saved model file is a **fast-load
   * cache**: when it's at least as new as the provenance log we load it directly
   * (seconds). Only when it's missing or stale do we re-embed every example from
   * provenance (minutes on the CPU backend) — and then we re-save so the next start
   * is fast again. Provenance remains the durable source of truth.
   */
  async init(): Promise<void> {
    await this.embedder.load();
    this.classifier = new CellClassifier(this.embedder);
    this.diagnosis = new CellClassifier(this.embedder);
    this.nuclear = new CellClassifier(this.embedder);
    await this.loadOrRebuild(this.classifier, this.opts.examplesDir, this.opts.modelPath);
    await this.loadOrRebuild(this.diagnosis, join(this.opts.examplesDir, '_diagnosis'), this.diagnosisPath);
    await this.loadOrRebuild(this.nuclear, join(this.opts.examplesDir, '_nuclear'), this.nuclearPath);
    this.ready = true;
  }

  /** A saved model is current when it exists and is at least as new as the provenance log. */
  private async isModelFresh(modelPath: string, provenancePath: string): Promise<boolean> {
    try {
      const [model, provenance] = await Promise.all([stat(modelPath), stat(provenancePath)]);
      return model.mtimeMs >= provenance.mtimeMs;
    } catch {
      return false;
    }
  }

  /**
   * Load the saved model when it's current; otherwise re-add every example recorded
   * in `<baseDir>/provenance.jsonl` (label + relative file path) and persist the
   * result. With no provenance yet, fall back to a saved model file if present.
   */
  private async loadOrRebuild(clf: CellClassifier, baseDir: string, modelPath: string): Promise<void> {
    const provenance = join(baseDir, 'provenance.jsonl');
    if (!existsSync(provenance)) {
      if (existsSync(modelPath)) await clf.loadFromFile(modelPath);
      return;
    }
    // Fast path: a saved model no older than the provenance is up-to-date — just load it.
    if (existsSync(modelPath) && (await this.isModelFresh(modelPath, provenance))) {
      await clf.loadFromFile(modelPath);
      return;
    }
    const raw = await readFile(provenance, 'utf8');
    for (const line of raw.split('\n')) {
      const text = line.trim();
      if (!text) continue;
      let rec: { label: string; file: string; count?: number };
      try {
        rec = JSON.parse(text) as { label: string; file: string; count?: number };
      } catch {
        continue;
      }
      const path = join(baseDir, rec.file);
      if (!existsSync(path)) continue;
      const buf = await readFile(path);
      const count = rec.count ?? 1;
      if (count > 1) await clf.addWeighted(buf, [{ label: rec.label, count }]);
      else await clf.addExample(buf, rec.label);
    }
    // Cache the rebuilt model so the next restart loads instantly instead of re-embedding.
    if (clf.getClasses().length > 0) await clf.saveToFile(modelPath);
  }

  get modelLoaded(): boolean {
    return this.ready && this.classifier !== null && this.classifier.getClasses().length > 0;
  }

  private requireClassifier(): CellClassifier {
    if (!this.classifier) throw new Error('ML service not initialized; call init() first.');
    return this.classifier;
  }

  getClasses(): string[] {
    return this.classifier?.getClasses() ?? [];
  }

  getExampleCounts(): Record<string, number> {
    return this.classifier?.getExampleCounts() ?? {};
  }

  async teach(image: Buffer, label: string, ext: string): Promise<{ label: string; exampleCount: number }> {
    const clf = this.requireClassifier();
    await this.storeExample(image, label, ext); // provenance first, so every taught image is recorded
    await clf.addExample(image, label);
    await clf.saveToFile(this.opts.modelPath); // keep the fast-load cache current
    return { label, exampleCount: clf.getExampleCounts()[label] ?? 0 };
  }

  async predict(image: Buffer): Promise<Prediction> {
    return this.requireClassifier().predict(image);
  }

  async save(): Promise<{ path: string }> {
    await this.requireClassifier().saveToFile(this.opts.modelPath);
    if (this.diagnosis) await this.diagnosis.saveToFile(this.diagnosisPath);
    if (this.nuclear) await this.nuclear.saveToFile(this.nuclearPath);
    return { path: this.opts.modelPath };
  }

  async load(): Promise<{ classes: string[] }> {
    await this.requireClassifier().loadFromFile(this.opts.modelPath);
    return { classes: this.getClasses() };
  }

  // --- Phase 2: diagnosis ---
  get diagnosisLoaded(): boolean {
    return this.ready && this.diagnosis !== null && this.diagnosis.getClasses().length > 0;
  }

  getDiagnosisClasses(): string[] {
    return this.diagnosis?.getClasses() ?? [];
  }

  async teachDiagnosis(image: Buffer, condition: string, ext: string): Promise<{ condition: string; exampleCount: number }> {
    if (!this.diagnosis) throw new Error('ML service not initialized; call init() first.');
    await this.storeExample(image, condition, ext, '_diagnosis'); // separate provenance namespace
    await this.diagnosis.addExample(image, condition);
    return { condition, exampleCount: this.diagnosis.getExampleCounts()[condition] ?? 0 };
  }

  /**
   * Teach ONE image under several conditions at once, each `count` times. The image
   * is embedded a single time (the costly step) regardless of conditions/weights —
   * keeps the equalizer's Save fast even with many conditions.
   */
  async teachDiagnosisBatch(image: Buffer, ext: string, entries: { label: string; count: number }[]): Promise<void> {
    if (!this.diagnosis) throw new Error('ML service not initialized; call init() first.');
    const valid = entries.filter((e) => e.label.trim() && e.count > 0);
    if (valid.length === 0) return;
    await this.storeWeightedExample(image, ext, valid, '_diagnosis');
    await this.diagnosis.addWeighted(image, valid);
    await this.diagnosis.saveToFile(this.diagnosisPath); // keep the fast-load cache current
  }

  async diagnose(image: Buffer): Promise<Prediction> {
    if (!this.diagnosis) throw new Error('ML service not initialized; call init() first.');
    return this.diagnosis.predict(image);
  }

  // --- Phase 3: nuclear activity (active vs passive) ---
  get nuclearLoaded(): boolean {
    return this.ready && this.nuclear !== null && this.nuclear.getClasses().length > 0;
  }

  getNuclearClasses(): string[] {
    return this.nuclear?.getClasses() ?? [];
  }

  async teachNuclearBatch(image: Buffer, ext: string, entries: { label: string; count: number }[]): Promise<void> {
    if (!this.nuclear) throw new Error('ML service not initialized; call init() first.');
    const valid = entries.filter((e) => e.label.trim() && e.count > 0);
    if (valid.length === 0) return;
    await this.storeWeightedExample(image, ext, valid, '_nuclear');
    await this.nuclear.addWeighted(image, valid);
    await this.nuclear.saveToFile(this.nuclearPath); // keep the fast-load cache current
  }

  async analyzeNuclear(image: Buffer): Promise<Prediction> {
    if (!this.nuclear) throw new Error('ML service not initialized; call init() first.');
    return this.nuclear.predict(image);
  }

  /** Write the example image under a safe, server-generated name + record provenance. */
  private async storeExample(image: Buffer, label: string, ext: string, subdir = ''): Promise<void> {
    const baseDir = subdir ? join(this.opts.examplesDir, subdir) : this.opts.examplesDir;
    const dir = join(baseDir, safeLabelDir(label));
    await mkdir(dir, { recursive: true });
    const filename = `${randomUUID()}.${ext}`;
    await writeFile(join(dir, filename), image);
    const record = {
      label,
      file: join(safeLabelDir(label), filename),
      bytes: image.byteLength,
      at: new Date().toISOString(),
    };
    await appendFile(join(baseDir, 'provenance.jsonl'), `${JSON.stringify(record)}\n`);
  }

  /** Store one image once and record a provenance line per label (with its count). */
  private async storeWeightedExample(image: Buffer, ext: string, entries: { label: string; count: number }[], subdir: string): Promise<void> {
    const baseDir = join(this.opts.examplesDir, subdir);
    const dir = join(baseDir, '_images');
    await mkdir(dir, { recursive: true });
    const filename = `${randomUUID()}.${ext}`;
    const file = join('_images', filename);
    await writeFile(join(baseDir, file), image);
    const at = new Date().toISOString();
    const lines = entries
      .map((e) => JSON.stringify({ label: e.label, file, count: e.count, bytes: image.byteLength, at }))
      .join('\n');
    await appendFile(join(baseDir, 'provenance.jsonl'), `${lines}\n`);
  }
}
