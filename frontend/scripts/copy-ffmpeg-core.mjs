/**
 * Vendor the ffmpeg.wasm single-thread runtime into public/ffmpeg/ so the app can
 * serve it same-origin. The CNAV "Load video" flow lazy-loads these to transcode
 * formats the browser can't decode natively (e.g. WMV/VC-1) into MP4 — entirely
 * client-side, no upload.
 *
 *  - ffmpeg-core.js / .wasm: copied verbatim from @ffmpeg/core (ESM single-thread
 *    build; no SharedArrayBuffer, so no COOP/COEP headers needed).
 *  - ffmpeg-worker.js: the ESM worker from @ffmpeg/ffmpeg, bundled self-contained
 *    with esbuild. We must self-host it (passed as `classWorkerURL`) because
 *    Angular's esbuild builder does NOT emit ffmpeg's internal
 *    `new Worker(new URL('./worker.js', import.meta.url))`. We bundle the ESM
 *    worker (not the shipped UMD `814.ffmpeg.js`) because the UMD build's dynamic
 *    import is a stub that always throws "Cannot find module" — it only supports
 *    the classic `importScripts` path, which a module worker can't use. The ESM
 *    worker uses native `import()`, which loads the core (incl. a blob: URL).
 *
 * Runs before `npm run build`/`npm start` (see the `prebuild`/`prestart` scripts).
 * The sources live under node_modules and the destination is gitignored, so the
 * ~32 MB binary never gets committed. Idempotent: skips work already up to date.
 */
import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const destDir = resolve(here, '../public/ffmpeg');
mkdirSync(destDir, { recursive: true });

const copies = [
  { src: resolve(here, '../node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.js'), name: 'ffmpeg-core.js' },
  { src: resolve(here, '../node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.wasm'), name: 'ffmpeg-core.wasm' },
];

for (const { src, name } of copies) {
  const dest = resolve(destDir, name);
  try {
    const s = statSync(src);
    let upToDate = false;
    try {
      upToDate = statSync(dest).size === s.size;
    } catch {
      upToDate = false;
    }
    if (upToDate) {
      console.log(`[copy-ffmpeg-core] up to date: ${name}`);
      continue;
    }
    copyFileSync(src, dest);
    console.log(`[copy-ffmpeg-core] copied ${name} (${(s.size / 1e6).toFixed(1)} MB)`);
  } catch (err) {
    console.error(`[copy-ffmpeg-core] FAILED for ${name}: ${err.message}`);
    console.error('[copy-ffmpeg-core] Run `npm install` so @ffmpeg/core is present, then rebuild.');
    process.exit(1);
  }
}

try {
  await build({
    entryPoints: [resolve(here, '../node_modules/@ffmpeg/ffmpeg/dist/esm/worker.js')],
    bundle: true,
    format: 'esm',
    minify: true,
    outfile: resolve(destDir, 'ffmpeg-worker.js'),
    logLevel: 'silent',
  });
  console.log('[copy-ffmpeg-core] bundled ffmpeg-worker.js (ESM worker)');
} catch (err) {
  console.error(`[copy-ffmpeg-core] FAILED bundling ffmpeg-worker.js: ${err.message}`);
  process.exit(1);
}
