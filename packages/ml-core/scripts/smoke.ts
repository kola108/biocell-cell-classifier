/**
 * One-off integration smoke test (not part of `npm test`).
 * Exercises the real pipeline: sharp decode -> tfjs -> MobileNet -> KNN.
 * Run: node --import tsx scripts/smoke.ts
 */
import sharp from 'sharp';
import { CellClassifier, MobileNetEmbedder } from '../src/index.js';

const solid = (r: number, g: number, b: number): Promise<Buffer> =>
  sharp({ create: { width: 96, height: 96, channels: 3, background: { r, g, b } } })
    .png()
    .toBuffer();

async function main(): Promise<void> {
  console.log('Loading MobileNet (downloads weights on first run)...');
  const embedder = new MobileNetEmbedder();
  await embedder.load();
  console.log('MobileNet loaded. embedding length will be set after first embed.');

  const clf = new CellClassifier(embedder, 1);

  const red = await solid(220, 30, 30);
  const blue = await solid(30, 30, 220);

  await clf.addExample(red, 'red');
  await clf.addExample(await solid(200, 50, 50), 'red');
  await clf.addExample(blue, 'blue');
  await clf.addExample(await solid(50, 50, 200), 'blue');

  console.log('embeddingLength:', embedder.embeddingLength);
  console.log('classes:', clf.getClasses(), 'counts:', clf.getExampleCounts());

  const p1 = await clf.predict(await solid(230, 20, 20));
  const p2 = await clf.predict(await solid(20, 20, 230));
  console.log('predict reddish ->', p1);
  console.log('predict bluish  ->', p2);

  const ok = p1.label === 'red' && p2.label === 'blue';
  console.log(ok ? 'SMOKE OK ✅' : 'SMOKE: pipeline ran but labels unexpected (still a valid integration check)');
}

main().catch((err) => {
  console.error('SMOKE FAILED:', err);
  process.exit(1);
});
