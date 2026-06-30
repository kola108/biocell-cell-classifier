import type * as tf from '@tensorflow/tfjs';

/**
 * Turns a raw image into a feature vector (embedding).
 *
 * This is the ONE preprocessing seam in the system. Both teaching and
 * prediction MUST go through the same Embedder instance so that an image is
 * always converted to features identically — mismatched preprocessing between
 * teach and predict is the most common silent accuracy bug (see CLAUDE.md §2).
 */
export interface Embedder {
  /** Length of the produced embedding, or null until the first embed() call. */
  readonly embeddingLength: number | null;

  /** Load the backing model/weights. Must be called once before embed(). */
  load(): Promise<void>;

  /**
   * Convert an encoded image (PNG/JPEG/WebP bytes) into a [1, N] embedding.
   * The caller owns the returned tensor and is responsible for disposing it.
   */
  embed(image: Buffer): Promise<tf.Tensor2D>;
}

/** Result of classifying a single image. */
export interface Prediction {
  /** Best-matching label. */
  label: string;
  /** Confidence of the winning label, in [0, 1]. */
  confidence: number;
  /** Confidence per known label, in [0, 1]. */
  scores: Record<string, number>;
}

/** Serializable form of a trained classifier (model weights + class list). */
export interface ClassifierSnapshot {
  version: 1;
  /** Embedding dimensionality the snapshot was built with. */
  embeddingLength: number;
  /** Known labels. */
  classes: string[];
  /** Per-label stored example matrices, flattened for JSON. */
  dataset: Record<string, { data: number[]; shape: [number, number] }>;
}
