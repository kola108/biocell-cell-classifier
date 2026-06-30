/**
 * Transcode a video the browser can't decode natively (e.g. WMV/VC-1, AVI, FLV)
 * into an MP4 (H.264) that an <video> element CAN decode, so the CNAV flow's
 * frame stepping (see extract-frames.ts) works on it. Runs entirely in the
 * browser via ffmpeg.wasm — no upload, no server processing.
 *
 * The ~32 MB wasm core is lazy-loaded the first time a transcode is actually
 * needed (single-threaded build, so no SharedArrayBuffer / COOP-COEP headers).
 * The core files are served same-origin from /ffmpeg (see scripts/copy-ffmpeg-core.mjs).
 */
import type { FFmpeg } from '@ffmpeg/ffmpeg';

/** Same-origin base for the core assets copied out of node_modules at build. */
const CORE_BASE = '/ffmpeg';

/** Containers/codecs browsers generally CAN decode in <video> — left untouched. */
const NATIVE_VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime']);

/** Extensions we route through ffmpeg because <video> usually can't decode them. */
const TRANSCODE_EXTENSIONS = ['.wmv', '.avi', '.flv', '.mkv', '.mpg', '.mpeg', '.m4v', '.3gp', '.asf'];

/**
 * True when `file` is a video the browser likely can't decode natively and that
 * we should transcode first. Decides by extension (most reliable on Windows,
 * where WMV's MIME is often missing) and by a non-native `video/*` MIME type.
 */
export function needsTranscode(file: File): boolean {
  const name = file.name.toLowerCase();
  if (TRANSCODE_EXTENSIONS.some((ext) => name.endsWith(ext))) return true;
  const type = file.type.toLowerCase();
  return type.startsWith('video/') && !NATIVE_VIDEO_TYPES.has(type);
}

let ffmpegPromise: Promise<FFmpeg> | null = null;

/** Lazily construct + load a single FFmpeg instance, reused across calls. */
async function getFFmpeg(): Promise<FFmpeg> {
  if (!ffmpegPromise) {
    ffmpegPromise = (async () => {
      const [{ FFmpeg }, { toBlobURL }] = await Promise.all([import('@ffmpeg/ffmpeg'), import('@ffmpeg/util')]);
      const ffmpeg = new FFmpeg();
      await ffmpeg.load({
        // Self-hosted same-origin worker — Angular's esbuild doesn't bundle
        // ffmpeg's own `new Worker(new URL('./worker.js', import.meta.url))`.
        classWorkerURL: `${CORE_BASE}/ffmpeg-worker.js`,
        coreURL: await toBlobURL(`${CORE_BASE}/ffmpeg-core.js`, 'text/javascript'),
        wasmURL: await toBlobURL(`${CORE_BASE}/ffmpeg-core.wasm`, 'application/wasm'),
      });
      return ffmpeg;
    })().catch((err) => {
      ffmpegPromise = null; // allow a retry on a later attempt
      throw err;
    });
  }
  return ffmpegPromise;
}

/**
 * Convert `file` to an MP4 (H.264, no audio — frames are all we need) using
 * ffmpeg.wasm and return it as a new File. Throws if loading/encoding fails.
 */
export async function transcodeToMp4(file: File): Promise<File> {
  const { fetchFile } = await import('@ffmpeg/util');
  const ffmpeg = await getFFmpeg();
  const input = 'input.bin';
  const output = 'output.mp4';
  try {
    await ffmpeg.writeFile(input, await fetchFile(file));
    // ultrafast + yuv420p → fast encode, broadly decodable; -an drops audio.
    await ffmpeg.exec(['-i', input, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-an', output]);
    const data = await ffmpeg.readFile(output);
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
    const base = file.name.replace(/\.[^.]+$/, '') || 'video';
    return new File([bytes as BlobPart], `${base}.mp4`, { type: 'video/mp4' });
  } finally {
    await ffmpeg.deleteFile(input).catch(() => undefined);
    await ffmpeg.deleteFile(output).catch(() => undefined);
  }
}
