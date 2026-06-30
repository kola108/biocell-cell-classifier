import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { toGrayscale, decodeForModel } from '../src/image-ops.js';

/** A 2x2 image with one red, green, blue and white pixel. */
async function colorImage(format: 'png' | 'jpeg' | 'webp' = 'png'): Promise<Buffer> {
  const raw = Buffer.from([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255]);
  const base = sharp(raw, { raw: { width: 2, height: 2, channels: 3 } });
  return (format === 'png' ? base.png() : format === 'webp' ? base.webp() : base.jpeg()).toBuffer();
}

test('toGrayscale stays a 3-channel image with R = G = B (so MobileNet still works)', async () => {
  const gray = await toGrayscale(await colorImage('png'), 'png');
  const { data, info } = await sharp(gray).raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.channels, 3, 'must remain 3-channel; a 1-channel image would break the embedder');
  for (let i = 0; i < data.length; i += 3) {
    assert.equal(data[i], data[i + 1], 'R must equal G');
    assert.equal(data[i + 1], data[i + 2], 'G must equal B');
  }
});

test('toGrayscale actually removes colour (the red pixel is no longer pure red)', async () => {
  const gray = await toGrayscale(await colorImage('png'), 'png');
  const { data } = await sharp(gray).raw().toBuffer({ resolveWithObject: true });
  assert.notDeepEqual([data[0], data[1], data[2]], [255, 0, 0]);
});

test('decodeForModel feeds the model grayscale (R=G=B), 3-channel, resized pixels', async () => {
  const raw = await decodeForModel(await colorImage('png'), 224);
  assert.equal(raw.width, 224);
  assert.equal(raw.height, 224);
  assert.equal(raw.channels, 3, 'MobileNet needs 3 channels');
  for (let i = 0; i < raw.data.length; i += 3) {
    assert.equal(raw.data[i], raw.data[i + 1], 'R must equal G — the model must see grey, not colour');
    assert.equal(raw.data[i + 1], raw.data[i + 2], 'G must equal B');
  }
});

test('decodeForModel is idempotent: an already-grey image stays identical', async () => {
  const grayPng = await toGrayscale(await colorImage('png'), 'png');
  const fromColor = await decodeForModel(await colorImage('png'), 224);
  const fromGray = await decodeForModel(grayPng, 224);
  assert.equal(Buffer.compare(fromColor.data, fromGray.data), 0, 're-graying must not change pixels');
});

test('toGrayscale keeps the format family of the input', async () => {
  for (const [ext, fmt] of [
    ['png', 'png'],
    ['jpg', 'jpeg'],
    ['webp', 'webp'],
  ] as const) {
    const out = await toGrayscale(await colorImage('png'), ext);
    assert.equal((await sharp(out).metadata()).format, fmt, `${ext} -> ${fmt}`);
  }
});
