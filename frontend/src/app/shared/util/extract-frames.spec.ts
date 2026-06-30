import { extractFrames } from './extract-frames';

/**
 * jsdom can't decode video, so we stub document.createElement to return a fake
 * <video> that fires loadedmetadata/seeked synchronously and a fake <canvas>.
 */
describe('extractFrames', () => {
  let origCreate: typeof document.createElement;
  let origCreateUrl: typeof URL.createObjectURL;
  let origRevokeUrl: typeof URL.revokeObjectURL;

  beforeEach(() => {
    origCreate = document.createElement.bind(document);
    origCreateUrl = URL.createObjectURL;
    origRevokeUrl = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:vid');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    document.createElement = origCreate;
    URL.createObjectURL = origCreateUrl;
    URL.revokeObjectURL = origRevokeUrl;
  });

  function stub(opts: { duration: number; width: number; getCtx: unknown; toBlob: (cb: BlobCallback) => void }): void {
    const listeners: Record<string, () => void> = {};
    const video = {
      muted: false,
      preload: '',
      src: '',
      duration: opts.duration,
      videoWidth: opts.width,
      videoHeight: opts.width ? 100 : 0,
      addEventListener(ev: string, fn: () => void) {
        // metadata/data fire immediately; 'seeked' fires when currentTime is set
        if (ev === 'loadedmetadata' || ev === 'loadeddata') queueMicrotask(fn);
        else listeners[ev] = fn;
      },
      removeAttribute() {
        /* no-op for the fake video */
      },
      set currentTime(_v: number) {
        queueMicrotask(() => listeners['seeked']?.());
      },
    };
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => opts.getCtx,
      toBlob: opts.toBlob,
    };
    document.createElement = ((tag: string) =>
      tag === 'video' ? (video as unknown as HTMLElement) : tag === 'canvas' ? (canvas as unknown as HTMLElement) : origCreate(tag)) as typeof document.createElement;
  }

  it('returns PNG blobs for a decodable clip', async () => {
    stub({ duration: 1, width: 100, getCtx: { drawImage: vi.fn() }, toBlob: (cb) => cb(new Blob(['x'], { type: 'image/png' })) });
    const frames = await extractFrames(new File(['v'], 'clip.mp4', { type: 'video/mp4' }), 5);
    expect(frames.length).toBeGreaterThan(0);
    expect(frames[0]).toBeInstanceOf(Blob);
  });

  it('returns nothing when there is no 2D context or no duration', async () => {
    stub({ duration: 0, width: 100, getCtx: null, toBlob: (cb) => cb(null) });
    expect(await extractFrames(new File(['v'], 'clip.mp4'))).toEqual([]);
  });
});
