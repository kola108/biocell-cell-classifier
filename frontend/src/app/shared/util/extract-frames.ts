/**
 * Decode a short video File into evenly-spaced still frames (PNG blobs) entirely
 * in the browser — no upload, no server processing. Used by the Cells Nuclear
 * Activity flow so the user can step through frames and pick two.
 */
function once(el: HTMLVideoElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    el.addEventListener(event, () => resolve(), { once: true });
    el.addEventListener('error', () => reject(new Error('video decode failed')), { once: true });
  });
}

function seek(video: HTMLVideoElement, time: number): Promise<void> {
  const done = once(video, 'seeked');
  video.currentTime = time;
  return done;
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}

/** Up to `maxFrames` frames, ~8 fps, as PNG blobs (in time order). */
export async function extractFrames(file: File, maxFrames = 40): Promise<Blob[]> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  video.src = url;
  try {
    await once(video, 'loadedmetadata');
    if (!video.videoWidth) await once(video, 'loadeddata');
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx || duration <= 0 || !canvas.width) return [];
    const count = Math.min(maxFrames, Math.max(2, Math.round(duration * 8)));
    const frames: Blob[] = [];
    for (let i = 0; i < count; i++) {
      const t = (duration * i) / (count - 1);
      await seek(video, Math.min(t, Math.max(0, duration - 0.01)));
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await toBlob(canvas);
      if (blob) frames.push(blob);
    }
    return frames;
  } finally {
    URL.revokeObjectURL(url);
    video.removeAttribute('src');
  }
}
