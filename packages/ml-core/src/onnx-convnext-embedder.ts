import * as ort from 'onnxruntime-node';
import * as tf from '@tensorflow/tfjs';
import { decodeForModel } from './image-ops.js';
import type { Embedder } from './types.js';

const INPUT_SIZE = 224; // ConvNeXt V2 expected input width/height
// ImageNet normalization (what timm/transformers.js use for ConvNeXt).
const MEAN = [0.485, 0.456, 0.406] as const;
const STD = [0.229, 0.224, 0.225] as const;

/**
 * Embedder backed by a frozen, pre-trained **ConvNeXt V2-Tiny** run through
 * **ONNX Runtime** (DirectML on the GPU, CPU fallback). ConvNeXt does the heavy
 * "image understanding"; we never train it. The model's 1000-d ImageNet `logits`
 * are used as the feature vector for KNN — richer than MobileNet's and fast on
 * the GPU (~10 ms/image vs minutes of CPU tfjs). See ARCHITECTURE.md §5.
 *
 * Grayscale stays the one preprocessing seam (`decodeForModel`, §2); we only
 * change the post-decode normalization (ImageNet mean/std) and layout (NCHW),
 * which ConvNeXt expects.
 */
export class OnnxConvNextEmbedder implements Embedder {
  private session: ort.InferenceSession | null = null;
  private _embeddingLength: number | null = null;

  constructor(private readonly opts: { modelPath: string; providers?: string[] }) {}

  get embeddingLength(): number | null {
    return this._embeddingLength;
  }

  /** Create the ONNX session (DirectML, then CPU). Must be called once before embed(). */
  async load(): Promise<void> {
    if (this.session) return;
    this.session = await ort.InferenceSession.create(this.opts.modelPath, {
      executionProviders: this.opts.providers ?? ['dml', 'cpu'],
    });
  }

  async embed(image: Buffer): Promise<tf.Tensor2D> {
    if (!this.session) {
      throw new Error('OnnxConvNextEmbedder.embed() called before load().');
    }
    // Same grayscale seam as MobileNet (3-channel R=G=B), then ImageNet-normalize into NCHW.
    const { data, width, height } = await decodeForModel(image, INPUT_SIZE);
    const plane = width * height;
    const chw = new Float32Array(3 * plane);
    for (let i = 0; i < plane; i++) {
      const px = i * 3;
      for (let c = 0; c < 3; c++) {
        const value = (data[px + c] ?? 0) / 255;
        chw[c * plane + i] = (value - MEAN[c]!) / STD[c]!;
      }
    }
    const input = new ort.Tensor('float32', chw, [1, 3, height, width]);
    const inputName = this.session.inputNames[0]!;
    const outputs = await this.session.run({ [inputName]: input });
    const logits = outputs[this.session.outputNames[0]!]!.data as Float32Array;
    if (this._embeddingLength === null) {
      this._embeddingLength = logits.length;
    }
    return tf.tensor2d(logits, [1, logits.length]);
  }
}
