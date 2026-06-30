/** How strongly an above-floor left/right difference is amplified into colour. */
export const DIFF_GAIN = 4;
/** |left − right| below this is treated as no change (suppresses sensor noise / faint texture). */
const NOISE_FLOOR = 10;
/** The static grayscale context is dimmed by this factor so highlights stand out against it. */
const CONTEXT_DIM = 0.55;

/**
 * Compose the two grayscale frames of a nuclear-activity pair into a single
 * overlay that makes moving (active) nuclei *pop*. Per pixel, with
 * `base = (left + right) / 2` and `raw = left − right`:
 *
 *   - |raw| ≤ NOISE_FLOOR  → no real change: dim **gray** context (`base × CONTEXT_DIM`).
 *   - otherwise            → a highlight. `signal = (|raw| − NOISE_FLOOR) × gain`
 *     drives a saturated colour: the leading channel is lifted toward white-hot
 *     (`dim + signal`) while the other two channels are pushed *down* as the
 *     highlight strengthens, so a moved nucleus reads as a vivid **red** blob
 *     where it led on the left and **green** where it led on the right.
 *
 * Net effect vs. a plain tint: quiet tissue recedes into a dark gray field and
 * only genuine motion glows, brightly. `Uint8ClampedArray` clamps to 0–255.
 *
 * Both stored frames are already grayscale (R=G=B), so the red channel is taken
 * as luminance. Returns a PNG blob, or `null` if the images can't be decoded or
 * the canvas isn't available (e.g. in a test environment).
 */
export async function mergePair(leftUrl: string, rightUrl: string, gain: number = DIFF_GAIN): Promise<Blob | null> {
  const [left, right] = await Promise.all([loadImage(leftUrl), loadImage(rightUrl)]);
  if (!left || !right) return null;

  const width = Math.max(left.naturalWidth, right.naturalWidth);
  const height = Math.max(left.naturalHeight, right.naturalHeight);
  if (!width || !height) return null;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const leftPixels = drawAndRead(ctx, left, width, height);
  const rightPixels = drawAndRead(ctx, right, width, height);
  if (!leftPixels || !rightPixels) return null;

  const out = ctx.createImageData(width, height);
  for (let i = 0; i < out.data.length; i += 4) {
    const left = leftPixels.data[i] ?? 0;
    const right = rightPixels.data[i] ?? 0;
    const dim = ((left + right) / 2) * CONTEXT_DIM; // dimmed grayscale context
    const raw = left - right;
    const mag = Math.abs(raw);
    out.data[i + 3] = 255; // opaque
    if (mag <= NOISE_FLOOR) {
      out.data[i] = out.data[i + 1] = out.data[i + 2] = dim; // quiet → dim gray
      continue;
    }
    const signal = (mag - NOISE_FLOOR) * gain; // amplified above the noise floor
    const fade = Math.min(1, signal / 255); // suppress the other channels as the highlight grows
    const lead = dim + signal; // leading channel toward white-hot (clamped by Uint8ClampedArray)
    const off = dim * (1 - fade);
    if (raw > 0) {
      out.data[i] = lead; // red — left frame led here
      out.data[i + 1] = off;
      out.data[i + 2] = off;
    } else {
      out.data[i + 1] = lead; // green — right frame led here
      out.data[i] = off;
      out.data[i + 2] = off;
    }
  }
  ctx.putImageData(out, 0, 0);

  return await toBlob(canvas);
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = (): void => resolve(img);
    img.onerror = (): void => resolve(null);
    img.src = url;
  });
}

function drawAndRead(ctx: CanvasRenderingContext2D, img: HTMLImageElement, width: number, height: number): ImageData | null {
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  try {
    return ctx.getImageData(0, 0, width, height);
  } catch {
    return null;
  }
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}
