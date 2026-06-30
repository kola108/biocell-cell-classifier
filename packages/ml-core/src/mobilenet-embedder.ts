import * as tf from '@tensorflow/tfjs';
import * as mobilenet from '@tensorflow-models/mobilenet';
import { decodeForModel } from './image-ops.js';
import type { Embedder } from './types.js';

const INPUT_SIZE = 224; // MobileNet v2 expected input width/height

/**
 * Embedder backed by a frozen, pre-trained MobileNet v2.
 *
 * Uses pure-JS `@tensorflow/tfjs` (no native build step — see ARCHITECTURE.md §5)
 * and `sharp` to decode + resize images. MobileNet does the heavy "image
 * understanding"; we never train it.
 */
export class MobileNetEmbedder implements Embedder {
  private model: mobilenet.MobileNet | null = null;
  private _embeddingLength: number | null = null;

  get embeddingLength(): number | null {
    return this._embeddingLength;
  }

  /** Loads MobileNet weights. Must be called once before embed(). */
  async load(): Promise<void> {
    if (this.model) return;
    await tf.ready();
    // version 2, alpha 1.0 — best accuracy of the standard MobileNet variants.
    this.model = await mobilenet.load({ version: 2, alpha: 1.0 });
  }

  async embed(image: Buffer): Promise<tf.Tensor2D> {
    if (!this.model) {
      throw new Error('MobileNetEmbedder.embed() called before load().');
    }
    const model = this.model;

    // Decode → grayscale → resize to 224x224 (3-channel R=G=B). Centralized in
    // decodeForModel so teach and predict share the identical preprocessing path
    // (the #1 silent-accuracy rule) and the model only ever sees grey, not colour.
    const { data, width, height, channels } = await decodeForModel(image, INPUT_SIZE);

    // tidy disposes the pixel intermediate; the returned embedding is kept.
    const embedding = tf.tidy(() => {
      const pixels = tf.tensor3d(new Uint8Array(data), [height, width, channels], 'int32');
      // second arg = true -> return the conv feature embedding, not class logits.
      return model.infer(pixels, true) as tf.Tensor2D;
    });

    if (this._embeddingLength === null) {
      this._embeddingLength = embedding.shape[1] ?? null;
    }
    return embedding;
  }
}
