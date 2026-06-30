import { ChangeDetectionStrategy, Component, HostListener, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/**
 * Presentational "choose position" slideshow for Cells Nuclear Activity: step
 * through the frames extracted from a video (arrows / scrubber / keyboard), mark
 * the max-left and max-right positions of the active nuclei, then Save the pair.
 * Emits the two chosen frame indices; the parent owns the frame blobs.
 */
@Component({
  selector: 'app-nuclear-position',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './nuclear-position.component.html',
})
export class NuclearPositionComponent {
  /** Object URLs of the extracted frames, in time order. */
  readonly frames = input<string[]>([]);
  readonly save = output<{ left: number; right: number }>();
  readonly closed = output<void>();

  protected readonly index = signal(0);
  protected readonly left = signal<number | null>(null);
  protected readonly right = signal<number | null>(null);

  protected readonly count = computed(() => this.frames().length);
  protected readonly maxIndex = computed(() => Math.max(0, this.count() - 1));
  protected readonly current = computed(() => this.frames()[this.index()] ?? null);
  protected readonly canSave = computed(() => this.left() !== null && this.right() !== null);

  @HostListener('document:keydown.arrowleft')
  protected prev(): void {
    this.index.update((i) => Math.max(0, i - 1));
  }

  @HostListener('document:keydown.arrowright')
  protected next(): void {
    this.index.update((i) => Math.min(this.maxIndex(), i + 1));
  }

  @HostListener('document:keydown.escape')
  protected close(): void {
    this.closed.emit();
  }

  protected onScrub(event: Event): void {
    this.index.set(Number((event.target as HTMLInputElement).value));
  }

  protected markLeft(): void {
    this.left.set(this.index());
  }

  protected markRight(): void {
    this.right.set(this.index());
  }

  protected onSave(): void {
    const left = this.left();
    const right = this.right();
    if (left !== null && right !== null) this.save.emit({ left, right });
  }
}
