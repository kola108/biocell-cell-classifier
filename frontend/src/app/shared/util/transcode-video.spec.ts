import { needsTranscode, transcodeToMp4 } from './transcode-video';

// ffmpeg.wasm is browser-only (worker + wasm); mock it so we can unit-test the
// orchestration (exec args, output naming) without loading the real core.
const exec = vi.fn<(args: string[]) => Promise<number>>(async () => 0);
const writeFile = vi.fn(async () => undefined);
const readFile = vi.fn<(path: string) => Promise<Uint8Array | string>>(async () => new Uint8Array([0x00, 0x00, 0x00, 0x18]));
const deleteFile = vi.fn(async () => undefined);
const load = vi.fn(async () => undefined);

vi.mock('@ffmpeg/ffmpeg', () => ({
  FFmpeg: class {
    load = load;
    writeFile = writeFile;
    exec = exec;
    readFile = readFile;
    deleteFile = deleteFile;
  },
}));
vi.mock('@ffmpeg/util', () => ({
  toBlobURL: vi.fn(async (url: string) => `blob:${url}`),
  fetchFile: vi.fn(async () => new Uint8Array([1, 2, 3])),
}));

describe('needsTranscode', () => {
  it('flags formats the browser cannot decode (by extension, case-insensitive)', () => {
    for (const name of ['clip.wmv', 'CLIP.WMV', 'a.avi', 'b.flv', 'c.mkv', 'd.mpeg', 'e.3gp', 'f.asf']) {
      expect(needsTranscode(new File(['x'], name, { type: '' }))).toBe(true);
    }
  });

  it('flags a non-native video MIME type even without a known extension', () => {
    expect(needsTranscode(new File(['x'], 'movie', { type: 'video/x-ms-wmv' }))).toBe(true);
  });

  it('leaves natively-decodable videos untouched', () => {
    for (const t of ['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime']) {
      expect(needsTranscode(new File(['x'], 'clip.mp4', { type: t }))).toBe(false);
    }
    // an image, or a typeless non-video file, is not a transcode candidate
    expect(needsTranscode(new File(['x'], 'photo.png', { type: 'image/png' }))).toBe(false);
    expect(needsTranscode(new File(['x'], 'mystery', { type: '' }))).toBe(false);
  });
});

describe('transcodeToMp4', () => {
  beforeEach(() => {
    exec.mockClear();
    writeFile.mockClear();
    readFile.mockClear();
    deleteFile.mockClear();
    load.mockClear();
  });

  it('throws (and lets a later attempt retry) when the core fails to load', async () => {
    load.mockRejectedValueOnce(new Error('core load boom'));
    await expect(transcodeToMp4(new File(['v'], 'a.wmv', { type: 'video/x-ms-wmv' }))).rejects.toThrow('core load boom');
  });

  it('writes the input, runs an H.264 encode, and returns a renamed .mp4 File', async () => {
    const out = await transcodeToMp4(new File(['v'], 'patient clip.wmv', { type: 'video/x-ms-wmv' }));
    expect(writeFile).toHaveBeenCalled();
    // encodes video to H.264, drops audio
    const args = exec.mock.calls[0][0];
    expect(args).toContain('libx264');
    expect(args).toContain('-an');
    expect(out).toBeInstanceOf(File);
    expect(out.name).toBe('patient clip.mp4');
    expect(out.type).toBe('video/mp4');
    // temp files are cleaned up
    expect(deleteFile).toHaveBeenCalledTimes(2);
  });

  it('handles string FileData and an extension-only filename (falls back to "video")', async () => {
    readFile.mockResolvedValueOnce('rawbytes');
    const out = await transcodeToMp4(new File(['v'], '.wmv', { type: 'video/x-ms-wmv' }));
    expect(out.name).toBe('video.mp4');
    expect(out.size).toBeGreaterThan(0);
  });
});
