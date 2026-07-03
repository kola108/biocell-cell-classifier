import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { ScoreBarsComponent } from '../score-bars/score-bars.component';
import type { AiObservations, CytologyImageResult } from '../../../core/http/api.types';

/**
 * Presentational §4E section: cytology (a vision comparison of the probe's
 * images against admin-defined cytomorphology etalons — summary + per-image
 * percentage bars), plus the nuclear/CNAV, pH, and questionnaire notes Claude
 * wrote from already-computed numbers, and the synthesized summary + caveat.
 * Free-text fields (summaries, caveat) are server-generated and rendered
 * as-is, never through the `| t` pipe.
 */
@Component({
  selector: 'app-ai-observations',
  imports: [TranslatePipe, ScoreBarsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ai-observations.component.html',
})
export class AiObservationsComponent {
  readonly observations = input<AiObservations | null>(null);
  readonly busy = input(false);

  readonly generate = output<void>();

  protected onGenerate(): void {
    this.generate.emit();
  }

  /** ScoreBarsComponent expects 0..1 fractions; the cytology agent returns 0..100 percentages. */
  protected findingScores(image: CytologyImageResult): Record<string, number> {
    return Object.fromEntries(image.findings.map((f) => [f.name, f.percent / 100]));
  }
}
