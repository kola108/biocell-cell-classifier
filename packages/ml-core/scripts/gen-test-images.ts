/** Generate distinct test PNGs for manual E2E checks. Run from ml-core. */
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';

const OUT = 'E:/Claude/tmp';

const solid = (file: string, r: number, g: number, b: number): Promise<unknown> =>
  sharp({ create: { width: 96, height: 96, channels: 3, background: { r, g, b } } })
    .png()
    .toFile(`${OUT}/${file}`);

await mkdir(OUT, { recursive: true });
await solid('red1.png', 220, 30, 30);
await solid('red2.png', 200, 50, 40);
await solid('blue1.png', 30, 30, 220);
await solid('blue2.png', 40, 50, 200);
await solid('reddish.png', 230, 20, 20);
await solid('bluish.png', 20, 20, 230);
console.log('wrote test images to', OUT);
