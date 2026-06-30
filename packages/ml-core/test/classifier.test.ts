import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as tf from '@tensorflow/tfjs';
import { CellClassifier } from '../src/classifier.js';
import type { Embedder } from '../src/types.js';

/**
 * Deterministic stub embedder: the image Buffer is just a JSON array of numbers,
 * which becomes the embedding directly. Lets us test teach/predict/save/load
 * logic without MobileNet, network, or a GPU.
 */
class FakeEmbedder implements Embedder {
  embeddingLength: number | null = null;
  async load(): Promise<void> {
    /* no model to load for the fake */
  }
  async embed(image: Buffer): Promise<tf.Tensor2D> {
    const vec = JSON.parse(image.toString('utf8')) as number[];
    this.embeddingLength = vec.length;
    return tf.tensor2d([vec]);
  }
}

const vecBuf = (vec: number[]): Buffer => Buffer.from(JSON.stringify(vec), 'utf8');

test('predicts the nearest taught class', async () => {
  const clf = new CellClassifier(new FakeEmbedder(), 1);

  await clf.addExample(vecBuf([1, 0, 0]), 'healthy');
  await clf.addExample(vecBuf([0.9, 0.1, 0]), 'healthy');
  await clf.addExample(vecBuf([0, 0, 1]), 'abnormal');
  await clf.addExample(vecBuf([0.1, 0, 0.9]), 'abnormal');

  const near = await clf.predict(vecBuf([0.95, 0.05, 0]));
  assert.equal(near.label, 'healthy');
  assert.ok(near.confidence > 0);

  const far = await clf.predict(vecBuf([0, 0.1, 0.95]));
  assert.equal(far.label, 'abnormal');
});

test('tracks classes and example counts', async () => {
  const clf = new CellClassifier(new FakeEmbedder());
  await clf.addExample(vecBuf([1, 0]), 'a');
  await clf.addExample(vecBuf([0, 1]), 'b');
  await clf.addExample(vecBuf([0.2, 0.8]), 'b');

  assert.deepEqual(clf.getClasses().sort(), ['a', 'b']);
  assert.deepEqual(clf.getExampleCounts(), { a: 1, b: 2 });
});

test('rejects empty labels and prediction before teaching', async () => {
  const clf = new CellClassifier(new FakeEmbedder());
  await assert.rejects(() => clf.addExample(vecBuf([1, 0]), '  '), /non-empty/);
  await assert.rejects(() => clf.predict(vecBuf([1, 0])), /no examples/i);
});

test('snapshot round-trips through save/load and keeps predictions', async () => {
  const original = new CellClassifier(new FakeEmbedder(), 1);
  await original.addExample(vecBuf([1, 0, 0]), 'healthy');
  await original.addExample(vecBuf([0, 0, 1]), 'abnormal');

  const snapshot = original.toSnapshot();
  assert.equal(snapshot.version, 1);
  assert.equal(snapshot.embeddingLength, 3);
  assert.deepEqual(snapshot.classes.sort(), ['abnormal', 'healthy']);

  const restored = new CellClassifier(new FakeEmbedder(), 1);
  restored.loadSnapshot(snapshot);

  assert.deepEqual(restored.getClasses().sort(), ['abnormal', 'healthy']);
  const pred = await restored.predict(vecBuf([0.9, 0, 0.1]));
  assert.equal(pred.label, 'healthy');
});

test('does not leak tensors across repeated predictions', async () => {
  const clf = new CellClassifier(new FakeEmbedder(), 1);
  await clf.addExample(vecBuf([1, 0, 0]), 'a');
  await clf.addExample(vecBuf([0, 1, 0]), 'b');

  // Warm up: the first predict builds KNN's internal cached dataset tensor,
  // which is legitimate retained state — not a leak. Measure AFTER that.
  await clf.predict(vecBuf([0.9, 0.1, 0]));
  const baseline = tf.memory().numTensors;

  // A real leak shows up as steady growth across repeated calls.
  for (let i = 0; i < 10; i++) {
    await clf.predict(vecBuf([0.9, 0.1, 0]));
  }

  const after = tf.memory().numTensors;
  assert.equal(after, baseline, `tensor leak: grew by ${after - baseline} over 10 predicts`);
});
