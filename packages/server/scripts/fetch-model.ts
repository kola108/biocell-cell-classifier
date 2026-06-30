/**
 * Download the ConvNeXt V2-Tiny ONNX backbone (the feature extractor) to
 * `models/convnextv2-tiny.onnx` if it isn't already there. The file (~110 MB)
 * is gitignored, so run this once on a fresh checkout:  `npm run fetch-model`.
 *
 * Source: Xenova/convnextv2-tiny-1k-224 (a pre-exported ONNX of the timm model;
 * input `pixel_values [1,3,224,224]`, output `logits [1,1000]` used as the KNN
 * embedding). No Python/torch needed.
 */
import { createWriteStream } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const URL_SRC = 'https://huggingface.co/Xenova/convnextv2-tiny-1k-224/resolve/main/onnx/model.onnx';
const DEST = process.env['CONVNEXT_ONNX_PATH'] ?? './models/convnextv2-tiny.onnx';

async function main(): Promise<void> {
  try {
    const s = await stat(DEST);
    if (s.size > 1_000_000) {
      console.log(`Model already present: ${DEST} (${(s.size / 1024 / 1024).toFixed(1)} MB)`);
      return;
    }
  } catch {
    /* not present — download */
  }
  await mkdir(dirname(DEST), { recursive: true });
  console.log(`Downloading ConvNeXt V2-Tiny ONNX → ${DEST} …`);
  const res = await fetch(URL_SRC);
  if (!res.ok || !res.body) {
    throw new Error(`Download failed: HTTP ${res.status}`);
  }
  await pipeline(Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(DEST));
  const s = await stat(DEST);
  console.log(`Done: ${DEST} (${(s.size / 1024 / 1024).toFixed(1)} MB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
