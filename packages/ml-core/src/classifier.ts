import * as tf from '@tensorflow/tfjs';
import * as knnClassifier from '@tensorflow-models/knn-classifier';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Embedder, Prediction, ClassifierSnapshot } from './types.js';

/**
 * Cell-image classifier using transfer learning:
 *   image -> Embedder (frozen MobileNet) -> KNN over stored example embeddings.
 *
 * "Teaching" just stores an example's embedding under its label; there is no
 * training loop, so examples can be added live and prediction is immediate.
 *
 * The Embedder is injected, which keeps this class testable without a network
 * or GPU (see test/classifier.test.ts) and keeps ml-core transport-agnostic.
 */
export class CellClassifier {
  private knn = knnClassifier.create();

  /**
   * @param embedder shared image->features converter (same instance for teach & predict)
   * @param k number of nearest neighbours to consider when predicting
   */
  constructor(
    private readonly embedder: Embedder,
    private readonly k = 3,
  ) {}

  /** Teach the classifier one labeled example. */
  async addExample(image: Buffer, label: string): Promise<void> {
    if (!label.trim()) throw new Error('Label must be a non-empty string.');
    const embedding = await this.embedder.embed(image);
    try {
      // KNN copies the example into its own dataset; we still own `embedding`.
      this.knn.addExample(embedding, label);
    } finally {
      embedding.dispose();
    }
  }

  /**
   * Embed the image ONCE, then add it under each label `count` times. For weighted,
   * multi-label teaching (e.g. one probe image taught under several diagnoses with
   * different strengths) this avoids re-embedding per copy — the expensive part.
   */
  async addWeighted(image: Buffer, entries: { label: string; count: number }[]): Promise<void> {
    const valid = entries.filter((e) => e.label.trim() && e.count > 0);
    if (valid.length === 0) return;
    const embedding = await this.embedder.embed(image);
    try {
      for (const { label, count } of valid) {
        for (let i = 0; i < count; i++) this.knn.addExample(embedding, label);
      }
    } finally {
      embedding.dispose();
    }
  }

  /** Predict the label of a new image. */
  async predict(image: Buffer): Promise<Prediction> {
    if (this.getClasses().length === 0) {
      throw new Error('Cannot predict: no examples have been taught yet.');
    }
    const embedding = await this.embedder.embed(image);
    try {
      const result = await this.knn.predictClass(embedding, this.k);
      return {
        label: result.label,
        confidence: result.confidences[result.label] ?? 0,
        scores: result.confidences,
      };
    } finally {
      embedding.dispose();
    }
  }

  /** Labels the classifier currently knows. */
  getClasses(): string[] {
    return Object.keys(this.knn.getClassExampleCount());
  }

  /** Number of taught examples per label. */
  getExampleCounts(): Record<string, number> {
    return this.knn.getClassExampleCount();
  }

  /** Forget everything. */
  clear(): void {
    this.knn.clearAllClasses();
  }

  /** Export the trained state to a JSON-serializable snapshot. */
  toSnapshot(): ClassifierSnapshot {
    const dataset = this.knn.getClassifierDataset();
    const out: ClassifierSnapshot['dataset'] = {};
    let embeddingLength = this.embedder.embeddingLength ?? 0;

    for (const [label, tensor] of Object.entries(dataset)) {
      const shape = tensor.shape as [number, number];
      embeddingLength = shape[1];
      out[label] = { data: Array.from(tensor.dataSync()), shape };
    }

    return {
      version: 1,
      embeddingLength,
      classes: Object.keys(dataset),
      dataset: out,
    };
  }

  /** Restore trained state from a snapshot, replacing any current state. */
  loadSnapshot(snapshot: ClassifierSnapshot): void {
    if (snapshot.version !== 1) {
      throw new Error(`Unsupported snapshot version: ${snapshot.version}`);
    }
    const dataset: Record<string, tf.Tensor2D> = {};
    for (const [label, entry] of Object.entries(snapshot.dataset)) {
      dataset[label] = tf.tensor2d(entry.data, entry.shape);
    }
    // KNN takes ownership of these tensors.
    this.knn.setClassifierDataset(dataset);
  }

  /** Persist the snapshot to a JSON file (creates parent dirs). */
  async saveToFile(path: string): Promise<void> {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, JSON.stringify(this.toSnapshot()), 'utf8');
  }

  /** Load a snapshot from a JSON file. */
  async loadFromFile(path: string): Promise<void> {
    const raw = await readFile(path, 'utf8');
    this.loadSnapshot(JSON.parse(raw) as ClassifierSnapshot);
  }
}
