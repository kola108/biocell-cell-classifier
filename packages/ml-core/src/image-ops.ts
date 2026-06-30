import sharp from 'sharp';

/** Image formats the system accepts (matches the upload allow-list). */
export type ImageFormat = 'png' | 'jpeg' | 'webp';

/** Map a sniffed file-type extension (e.g. 'jpg') to a sharp output format. */
function toFormat(ext: string): ImageFormat {
  if (ext === 'png') return 'png';
  if (ext === 'webp') return 'webp';
  return 'jpeg';
}

/**
 * Convert an image to grayscale, kept as a **3-channel** image (R = G = B) in the
 * same format family as the input.
 *
 * Three channels are deliberate: MobileNet v2 expects RGB input, so a 1-channel
 * image would break the embedder. `grayscale()` collapses colour to luminance and
 * `toColourspace('srgb')` re-expands it to three identical channels.
 *
 * Transport-agnostic (Buffer in → Buffer out), so the server can apply it at the
 * upload boundary without ml-core knowing anything about HTTP.
 */
export async function toGrayscale(image: Buffer, ext: string): Promise<Buffer> {
  const pipeline = sharp(image).grayscale().toColourspace('srgb');
  const format = toFormat(ext);
  const encoded = format === 'png' ? pipeline.png() : format === 'webp' ? pipeline.webp() : pipeline.jpeg();
  return encoded.toBuffer();
}

/** Decoded pixels ready to become a tensor: row-major, `channels`-interleaved. */
export interface RawImage {
  data: Buffer;
  width: number;
  height: number;
  channels: number;
}

/**
 * Decode + normalize an image into the raw pixels the model consumes: alpha
 * removed, **converted to grayscale** (kept 3-channel R=G=B for MobileNet),
 * resized to `size`×`size`.
 *
 * Grayscale lives HERE — the one preprocessing seam — so that *every* path into
 * the model (teach, predict, teach-from-test, replays of old data) learns and
 * infers on grey, never colour, regardless of what colour the bytes on disk are.
 * It is idempotent: re-graying an already-grey image is a no-op.
 */
export async function decodeForModel(image: Buffer, size: number): Promise<RawImage> {
  const { data, info } = await sharp(image)
    .removeAlpha()
    .grayscale()
    .resize(size, size, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  // sharp emits 1-channel pixels for a grayscale raw buffer. MobileNet needs 3,
  // so replicate the luminance across R=G=B. (If sharp ever yields 3, pass through.)
  if (info.channels === 3) {
    return { data, width: info.width, height: info.height, channels: 3 };
  }
  const pixelCount = info.width * info.height;
  const rgb = Buffer.allocUnsafe(pixelCount * 3);
  for (let i = 0; i < pixelCount; i++) {
    const v = data[i] ?? 0;
    rgb[i * 3] = v;
    rgb[i * 3 + 1] = v;
    rgb[i * 3 + 2] = v;
  }
  return { data: rgb, width: info.width, height: info.height, channels: 3 };
}
