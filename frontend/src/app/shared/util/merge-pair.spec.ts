import { mergePair } from './merge-pair';

/**
 * jsdom can't decode images or rasterize a canvas, so we stub `Image` (fires
 * load/error synchronously) and `document.createElement('canvas')`.
 */
describe('mergePair', () => {
  let origCreate: typeof document.createElement;
  let origImage: typeof Image;

  beforeEach(() => {
    origCreate = document.createElement.bind(document);
    origImage = globalThis.Image;
  });
  afterEach(() => {
    document.createElement = origCreate;
    globalThis.Image = origImage;
  });

  function stubImage(opts: { w: number; h: number; fail?: boolean }): void {
    globalThis.Image = class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = opts.w;
      naturalHeight = opts.h;
      set src(_v: string) {
        queueMicrotask(() => (opts.fail ? this.onerror?.() : this.onload?.()));
      }
    } as unknown as typeof Image;
  }

  function stubCanvas(getCtx: unknown): void {
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => getCtx,
      toBlob: (cb: BlobCallback) => cb(new Blob(['x'], { type: 'image/png' })),
    };
    document.createElement = ((tag: string) =>
      tag === 'canvas' ? (canvas as unknown as HTMLElement) : origCreate(tag)) as typeof document.createElement;
  }

  it('composites two frames into a PNG blob, highlighting both directions', async () => {
    stubImage({ w: 3, h: 1 });
    // Distinct left/right frames so all branches run: px0 left-led (red), px1 right-led
    // (green), px2 omitted from both arrays so the `?? 0` fallback → no-change gray.
    const leftData = new Uint8ClampedArray([200, 200, 200, 255, 0, 0, 0, 255]);
    const rightData = new Uint8ClampedArray([0, 0, 0, 255, 200, 200, 200, 255]);
    let call = 0;
    const ctx = {
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: () => ({ data: call++ === 0 ? leftData : rightData }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: vi.fn(),
    };
    stubCanvas(ctx);
    const blob = await mergePair('blob:l', 'blob:r');
    expect(blob).toBeInstanceOf(Blob);
  });

  it('returns null when an image fails to load', async () => {
    stubImage({ w: 2, h: 1, fail: true });
    stubCanvas(null);
    expect(await mergePair('blob:l', 'blob:r')).toBeNull();
  });

  it('returns null for a zero-size image', async () => {
    stubImage({ w: 0, h: 0 });
    stubCanvas(null);
    expect(await mergePair('blob:l', 'blob:r')).toBeNull();
  });

  it('returns null when there is no 2D context', async () => {
    stubImage({ w: 2, h: 1 });
    stubCanvas(null);
    expect(await mergePair('blob:l', 'blob:r')).toBeNull();
  });

  it('returns null when pixel data is unreadable (tainted canvas)', async () => {
    stubImage({ w: 2, h: 1 });
    const ctx = {
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: () => {
        throw new Error('tainted');
      },
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: vi.fn(),
    };
    stubCanvas(ctx);
    expect(await mergePair('blob:l', 'blob:r')).toBeNull();
  });
});
