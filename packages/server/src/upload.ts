import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';
import { toGrayscale } from '@biocell/ml-core';
import type { RequestHandler } from 'express';

/** Allowed image types — declared MIME must be in this set AND content must sniff to it. */
const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);

/**
 * Multer middleware for one or more images under the `images` field: in-memory,
 * size-limited per file, count-limited, MIME-filtered. Real validation (magic
 * bytes) happens in validateImageContents.
 */
export function imageUploadArray(maxBytes: number, maxCount: number): RequestHandler {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: maxCount },
    fileFilter: (_req, file, cb) => {
      cb(null, ALLOWED_MIME.has(file.mimetype));
    },
  }).array('images', maxCount);
}

/** Sniff every file's magic bytes; return detected extensions, or null if any isn't an allowed image. */
async function sniffExts(files: Express.Multer.File[]): Promise<string[] | null> {
  const exts: string[] = [];
  for (const file of files) {
    const sniffed = await fileTypeFromBuffer(file.buffer);
    if (!sniffed || !ALLOWED_MIME.has(sniffed.mime)) {
      return null;
    }
    exts.push(sniffed.ext);
  }
  return exts;
}

/**
 * Sniff the actual bytes of every uploaded file and confirm each is an allowed
 * image. Never trust the extension or declared MIME. Stashes detected extensions
 * (parallel to req.files) on res.locals.imageExts. Requires at least one file.
 */
export const validateImageContents: RequestHandler = async (req, res, next) => {
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  if (files.length === 0) {
    res.status(400).json({ error: 'bad_request', message: 'At least one image file (field "images") is required.' });
    return;
  }
  const exts = await sniffExts(files);
  if (!exts) {
    res.status(415).json({
      error: 'unsupported_media_type',
      message: 'One or more files are not supported images (allowed: png, jpeg, webp).',
    });
    return;
  }
  res.locals.imageExts = exts;
  next();
};

/** Like validateImageContents but tolerates zero files (e.g. a text-only chat message). */
export const validateOptionalImageContents: RequestHandler = async (req, res, next) => {
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  const exts = await sniffExts(files);
  if (!exts) {
    res.status(415).json({
      error: 'unsupported_media_type',
      message: 'The attached file is not a supported image (allowed: png, jpeg, webp).',
    });
    return;
  }
  res.locals.imageExts = exts;
  next();
};

/**
 * Convert every uploaded image to grayscale at the ingestion boundary, before it
 * is stored or sent to the model. Run this AFTER validateImageContents so magic-
 * byte sniffing sees the original bytes and res.locals.imageExts is populated.
 *
 * Applied to *all* image routes (not just storage), so teach and predict stay on
 * the identical preprocessing path — storing grayscale but predicting on colour
 * would be the silent accuracy mismatch CLAUDE.md §2 warns about.
 */
export const grayscaleImages: RequestHandler = async (req, res, next) => {
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  const exts = (res.locals.imageExts as string[] | undefined) ?? [];
  await Promise.all(
    files.map(async (file, i) => {
      file.buffer = await toGrayscale(file.buffer, exts[i] ?? 'jpeg');
    }),
  );
  next();
};

/** Map a sniffed extension to a response content-type for serving album images. */
export function extToMime(ext: string): string {
  switch (ext) {
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    default:
      return 'image/jpeg';
  }
}
