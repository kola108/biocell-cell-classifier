import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Presentational: renders per-label confidence bars, sorted high → low. */
@Component({
  selector: 'app-score-bars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './score-bars.component.html',
})
export class ScoreBarsComponent {
  readonly scores = input.required<Record<string, number>>();

  protected readonly entries = computed(() => Object.entries(this.scores()).sort((a, b) => b[1] - a[1]));

  protected pct(n: number): string {
    return `${Math.round(n * 100)}%`;
  }
}
