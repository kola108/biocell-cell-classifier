import {
  type AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  type OnDestroy,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/**
 * Presentational fullscreen camera capture (e.g. a USB microscope camera exposed
 * as a UVC webcam). Streams the live feed via getUserMedia and snapshots stills
 * to PNG `File`s that the parent feeds into its normal upload pipeline. Needs a
 * secure context (HTTPS or localhost) and captures from the camera on the device
 * running the browser. No injected services — only browser media APIs.
 */
@Component({
  selector: 'app-camera-capture',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './camera-capture.component.html',
})
export class CameraCaptureComponent implements AfterViewInit, OnDestroy {
  /** Emits one PNG file per snapshot. */
  readonly captured = output<File>();
  readonly closed = output<void>();

  private readonly preview = viewChild.required<ElementRef<HTMLVideoElement>>('preview');
  protected readonly devices = signal<MediaDeviceInfo[]>([]);
  /** deviceId of the camera currently selected (active, or chosen while erroring). */
  protected readonly selectedDeviceId = signal<string>('');
  protected readonly error = signal<string | null>(null);
  protected readonly ready = signal(false);
  private stream: MediaStream | null = null;
  private shots = 0;
  /** Refresh the camera list when one is plugged in/out while the popup is open. */
  private readonly onDeviceChange = (): void => void this.refreshDevices();

  ngAfterViewInit(): void {
    navigator.mediaDevices?.addEventListener('devicechange', this.onDeviceChange);
    void this.start();
  }

  ngOnDestroy(): void {
    navigator.mediaDevices?.removeEventListener('devicechange', this.onDeviceChange);
    this.stop();
  }

  protected onSelectDevice(event: Event): void {
    const deviceId = (event.target as HTMLSelectElement).value;
    this.selectedDeviceId.set(deviceId); // reflect the choice even if acquisition then fails
    void this.start(deviceId);
  }

  /** Snapshot the current video frame to a PNG file. */
  protected capture(): void {
    const video = this.preview().nativeElement;
    if (!video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    canvas.toBlob((blob) => {
      if (blob) this.captured.emit(new File([blob], `microscope-${++this.shots}.png`, { type: 'image/png' }));
    }, 'image/png');
  }

  protected close(): void {
    this.stop();
    this.closed.emit();
  }

  /** Acquire (or switch to) a camera and show its live feed. */
  private async start(deviceId?: string): Promise<void> {
    this.stop();
    this.error.set(null);
    this.ready.set(false);
    const media = navigator.mediaDevices;
    if (!media?.getUserMedia) {
      this.error.set('no-api');
      return;
    }
    try {
      const video: MediaTrackConstraints = { width: { ideal: 2048 }, height: { ideal: 1536 } };
      if (deviceId) video.deviceId = { exact: deviceId };
      this.stream = await media.getUserMedia({ video, audio: false });
      this.preview().nativeElement.srcObject = this.stream;
      // Reflect the camera we actually got (the default when none was requested).
      this.selectedDeviceId.set(this.stream.getVideoTracks()[0]?.getSettings().deviceId ?? deviceId ?? '');
      this.ready.set(true);
    } catch (err) {
      this.error.set(this.classify(err));
    }
    // Enumerate AFTER attempting getUserMedia so labels are populated (the browser
    // only exposes them once camera permission is granted) — and do it even on
    // failure, so the user can still pick a different camera from the list.
    await this.refreshDevices();
  }

  /** List the available video inputs (so the picker can offer them). */
  private async refreshDevices(): Promise<void> {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      this.devices.set(all.filter((d) => d.kind === 'videoinput'));
    } catch {
      /* leave the current list as-is */
    }
  }

  /** Re-attempt acquiring the camera (after granting permission / closing other apps). */
  protected retry(): void {
    void this.start(this.selectedDeviceId() || undefined);
  }

  /** Map a getUserMedia failure to a short reason code the template explains. */
  private classify(err: unknown): string {
    const name = err instanceof Error ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
    if (name === 'NotReadableError' || name === 'AbortError' || name === 'TrackStartError') return 'busy';
    if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') return 'notfound';
    return 'other';
  }

  private stop(): void {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }
}
