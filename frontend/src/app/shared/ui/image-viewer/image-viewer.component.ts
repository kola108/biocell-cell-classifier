import { ChangeDetectionStrategy, Component, HostListener, computed, effect, input, output, signal } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/**
 * Presentational fullscreen image preview (lightbox) with zoom in/out/reset.
 * Shown while `src` is non-null. The backdrop does NOT close it; close via the
 * close button or the Escape key. Mouse wheel zooms in/out.
 */
@Component({
  selector: 'app-image-viewer',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './image-viewer.component.html',
})
export class ImageViewerComponent {
  protected readonly MIN = 0.25;
  protected readonly MAX = 5;
  private readonly STEP = 0.25;
  /** Brightness range (CSS filter multiplier): 1 = original, up to 3× to lift dark images. */
  protected readonly MIN_BRIGHT = 0.3;
  protected readonly MAX_BRIGHT = 3;

  readonly src = input<string | null>(null);
  /** Show admin good/bad mark buttons; `acceptable` reflects the current verdict. */
  readonly canMark = input(false);
  readonly acceptable = input<boolean | null>(null);
  readonly closed = output<void>();
  readonly mark = output<boolean>();

  protected readonly scale = signal(1);
  protected readonly brightness = signal(1);
  protected readonly pct = computed(() => `${Math.round(this.scale() * 100)}%`);
  protected readonly brightnessPct = computed(() => `${Math.round(this.brightness() * 100)}%`);

  constructor() {
    // Reset zoom + brightness whenever a new image is opened.
    effect(() => {
      this.src();
      this.scale.set(1);
      this.brightness.set(1);
    });
  }

  protected zoomIn(): void {
    this.scale.update((s) => Math.min(this.MAX, Math.round((s + this.STEP) * 100) / 100));
  }

  protected zoomOut(): void {
    this.scale.update((s) => Math.max(this.MIN, Math.round((s - this.STEP) * 100) / 100));
  }

  protected reset(): void {
    this.scale.set(1);
    this.brightness.set(1);
  }

  protected setBrightness(event: Event): void {
    this.brightness.set(Number((event.target as HTMLInputElement).value));
  }

  /** Close on Escape (only when a preview is open). */
  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.src()) {
      this.closed.emit();
    }
  }

  /** Mouse wheel zooms: up/away = in, down/toward = out. */
  protected onWheel(event: WheelEvent): void {
    event.preventDefault();
    if (event.deltaY < 0) {
      this.zoomIn();
    } else {
      this.zoomOut();
    }
  }
}
