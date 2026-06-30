import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';

interface EqRow {
  key: string;
  value: number;
}

/**
 * Editable "equalizer" over a prediction's class scores (admin only). The admin
 * drags the bars to the correct distribution and clicks Correct; the dominant
 * class is emitted so the parent can re-teach the image under it.
 */
@Component({
  selector: 'app-score-equalizer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './score-equalizer.component.html',
})
export class ScoreEqualizerComponent {
  /** Initial scores (0..1) keyed by class label. */
  readonly scores = input<Record<string, number>>({});
  readonly busy = input(false);
  readonly correct = output<string>();

  /** Editable percentages (0..100) keyed by class label. */
  private readonly vals = signal<Record<string, number>>({});

  protected readonly rows = computed<EqRow[]>(() =>
    Object.entries(this.vals()).map(([key, value]) => ({ key, value })),
  );

  /** Class with the highest adjusted bar — the correction target. */
  protected readonly topLabel = computed<string>(() => {
    let top = '';
    let max = -1;
    for (const [key, value] of Object.entries(this.vals())) {
      if (value > max) {
        max = value;
        top = key;
      }
    }
    return top;
  });

  constructor() {
    // Seed the bars from the incoming scores whenever they change.
    effect(() => {
      const seeded: Record<string, number> = {};
      for (const [key, value] of Object.entries(this.scores())) {
        seeded[key] = Math.round(value * 100);
      }
      this.vals.set(seeded);
    });
  }

  protected set(key: string, event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    this.vals.update((v) => ({ ...v, [key]: value }));
  }
}
