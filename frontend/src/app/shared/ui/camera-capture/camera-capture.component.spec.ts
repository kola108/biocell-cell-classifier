import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { CameraCaptureComponent } from './camera-capture.component';

const flush = (): Promise<void> => new Promise((r) => setTimeout(r));

describe('CameraCaptureComponent', () => {
  let getUserMedia: ReturnType<typeof vi.fn>;
  let enumerateDevices: ReturnType<typeof vi.fn>;
  let track: { stop: ReturnType<typeof vi.fn> };

  beforeAll(() => {
    // jsdom has no srcObject; make assignment a harmless no-op.
    Object.defineProperty(HTMLVideoElement.prototype, 'srcObject', { configurable: true, get: () => null, set: () => undefined });
  });

  function setMedia(present = true): void {
    track = { stop: vi.fn() };
    getUserMedia = vi.fn(() =>
      Promise.resolve({ getTracks: () => [track], getVideoTracks: () => [{ getSettings: () => ({ deviceId: 'cam1' }) }] }),
    );
    enumerateDevices = vi.fn(() =>
      Promise.resolve([
        { kind: 'videoinput', deviceId: 'cam1', label: 'iCatch V37' },
        { kind: 'videoinput', deviceId: 'cam2', label: 'Built-in' },
        { kind: 'audioinput', deviceId: 'mic', label: 'Mic' },
      ]),
    );
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: present ? { getUserMedia, enumerateDevices, addEventListener: vi.fn(), removeEventListener: vi.fn() } : undefined,
    });
  }

  async function render(): Promise<{ fixture: ComponentFixture<CameraCaptureComponent>; inst: any }> {
    const fixture = TestBed.createComponent(CameraCaptureComponent);
    fixture.detectChanges(); // ngAfterViewInit → start()
    await flush();
    fixture.detectChanges();
    return { fixture, inst: fixture.componentInstance as any };
  }

  afterEach(() => vi.restoreAllMocks());

  it('starts the stream, lists video inputs, and becomes ready', async () => {
    setMedia(true);
    const { inst } = await render();
    expect(getUserMedia).toHaveBeenCalled();
    expect(inst.ready()).toBe(true);
    expect(inst.devices().length).toBe(2); // audioinput filtered out
  });

  it('flags an error when no camera API is available', async () => {
    setMedia(false);
    const { inst } = await render();
    expect(inst.error()).toBe('no-api');
    expect(inst.ready()).toBe(false);
  });

  it('classifies access failures by error name', async () => {
    setMedia(true);
    getUserMedia.mockReturnValue(Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })));
    expect((await render()).inst.error()).toBe('denied');

    setMedia(true);
    getUserMedia.mockReturnValue(Promise.reject(Object.assign(new Error('x'), { name: 'NotReadableError' })));
    expect((await render()).inst.error()).toBe('busy');

    setMedia(true);
    getUserMedia.mockReturnValue(Promise.reject(Object.assign(new Error('x'), { name: 'SomethingElse' })));
    const { inst } = await render();
    expect(inst.error()).toBe('other');
    expect(inst.ready()).toBe(false);
  });

  it('captures a PNG file from the current video frame', async () => {
    setMedia(true);
    const { fixture, inst } = await render();
    const video = (fixture.nativeElement as HTMLElement).querySelector('video') as HTMLVideoElement;
    Object.defineProperty(video, 'videoWidth', { value: 1280, configurable: true });
    Object.defineProperty(video, 'videoHeight', { value: 1024, configurable: true });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb: BlobCallback) => cb(new Blob(['x'], { type: 'image/png' })));

    let file: File | undefined;
    inst.captured.subscribe((f: File) => (file = f));
    inst.capture();
    expect(file).toBeInstanceOf(File);
    expect(file?.type).toBe('image/png');
  });

  it('capture is a no-op until the video has dimensions', async () => {
    setMedia(true);
    const { inst } = await render();
    let emitted = 0;
    inst.captured.subscribe(() => (emitted += 1));
    inst.capture(); // videoWidth is 0
    expect(emitted).toBe(0);
  });

  it('close stops the tracks and emits closed', async () => {
    setMedia(true);
    const { inst } = await render();
    let closed = 0;
    inst.closed.subscribe(() => (closed += 1));
    inst.close();
    expect(closed).toBe(1);
    expect(track.stop).toHaveBeenCalled();
  });

  it('switching device restarts with that exact deviceId and reflects the choice', async () => {
    setMedia(true);
    const { inst } = await render();
    getUserMedia.mockClear();
    inst.onSelectDevice({ target: { value: 'cam2' } } as unknown as Event);
    expect(inst.selectedDeviceId()).toBe('cam2'); // reflected immediately, before the stream resolves
    await flush();
    expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ video: expect.objectContaining({ deviceId: { exact: 'cam2' } }) }));
  });

  it('reflects the acquired camera in the selection', async () => {
    setMedia(true);
    const { inst } = await render();
    expect(inst.selectedDeviceId()).toBe('cam1');
  });

  it('still lists cameras when acquisition fails, so the user can pick another', async () => {
    setMedia(true);
    getUserMedia.mockReturnValue(Promise.reject(Object.assign(new Error('x'), { name: 'NotReadableError' })));
    const { inst } = await render();
    expect(inst.error()).toBe('busy');
    expect(inst.devices().length).toBe(2); // list populated despite the error → the picker is available
  });

  it('retry re-attempts acquisition with the selected camera', async () => {
    setMedia(true);
    const { inst } = await render();
    inst.selectedDeviceId.set('cam2');
    getUserMedia.mockClear();
    inst.retry();
    await flush();
    expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ video: expect.objectContaining({ deviceId: { exact: 'cam2' } }) }));
  });

  it('refreshes the camera list when a device is plugged in/out', async () => {
    setMedia(true);
    const { inst } = await render();
    enumerateDevices.mockReturnValue(Promise.resolve([{ kind: 'videoinput', deviceId: 'cam1', label: 'iCatch V37' }]));
    inst.onDeviceChange();
    await flush();
    expect(inst.devices().length).toBe(1);
  });

  it('keeps the existing list if enumeration fails', async () => {
    setMedia(true);
    const { inst } = await render();
    expect(inst.devices().length).toBe(2);
    enumerateDevices.mockReturnValue(Promise.reject(new Error('nope')));
    inst.onDeviceChange();
    await flush();
    expect(inst.devices().length).toBe(2); // unchanged — failure is swallowed
  });

  it('falls back to no selection when the stream exposes no video track', async () => {
    setMedia(true);
    getUserMedia.mockReturnValue(Promise.resolve({ getTracks: () => [track], getVideoTracks: () => [] }));
    const { inst } = await render();
    expect(inst.ready()).toBe(true);
    expect(inst.selectedDeviceId()).toBe('');
  });
});
