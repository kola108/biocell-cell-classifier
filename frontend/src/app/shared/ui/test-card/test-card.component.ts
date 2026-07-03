import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { AlbumTest } from '../../../core/http/api.types';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import type { Verdict } from '../../constants/app.constants';

/**
 * Presentational card (a probe shortcut): date, name, owner, a derived verdict
 * (any bad image → Bad; all good → Good; else Unmarked) and role-gated actions.
 * Magnification + marking + teaching are per-image, handled inside the editor.
 */
@Component({
  selector: 'app-test-card',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './test-card.component.html',
})
export class TestCardComponent {
  readonly test = input.required<AlbumTest>();

  readonly canManage = input(false);
  /** Show the derived good/bad/unmarked verdict (admins). */
  readonly showVerdict = input(false);
  readonly canAnalyze = input(true);
  readonly canDiagnose = input(true);
  /** §4E: standalone AI narrative — admin-only for now. */
  readonly canAiAnalyze = input(false);
  /** Show a "request diagnosis access" affordance when diagnosis is locked (users). */
  readonly canRequestAccess = input(false);

  readonly analyze = output<void>();
  readonly diagnose = output<void>();
  readonly analyzeNuclear = output<void>();
  readonly aiAnalyze = output<void>();
  readonly report = output<void>();
  readonly edit = output<void>();
  readonly remove = output<void>();
  readonly requestAccess = output<void>();

  /** The report needs the patient age (from the questionnaire) before it can be generated. */
  protected readonly canReport = computed<boolean>(() => typeof this.test().questionnaire?.age === 'number');

  /** Any bad image → Bad; ≥1 image and all good → Good; otherwise Unmarked. */
  protected readonly verdict = computed<Verdict>(() => {
    const imgs = this.test().images;
    if (imgs.some((i) => i.acceptable === false)) return 'bad';
    if (imgs.length > 0 && imgs.every((i) => i.acceptable === true)) return 'good';
    return 'unmarked';
  });

  /** Diagnosis is available when the probe is verified good, or an admin granted access. */
  protected readonly diagnosable = computed<boolean>(() => this.verdict() === 'good' || this.test().diagnosisAllowed);

  /** True when the admin has added diagnoses (saved equalizer values) for this probe. */
  protected readonly hasDiagnoses = computed<boolean>(() => Object.keys(this.test().diagnoses ?? {}).length > 0);

  /** Nuclear-activity analysis is offered only once the probe has at least one CNAV pair. */
  protected readonly hasNuclear = computed<boolean>(() => (this.test().nuclearPairs?.length ?? 0) > 0);

  /** e.g. "200× 3 · 400× 4" (omits empty groups). */
  protected readonly magSummary = computed<string>(() => {
    const imgs = this.test().images;
    const n200 = imgs.filter((i) => i.magnification === '200x').length;
    const n400 = imgs.filter((i) => i.magnification === '400x').length;
    return [n200 ? `200× ${n200}` : '', n400 ? `400× ${n400}` : ''].filter(Boolean).join(' · ') || 'no images';
  });

  protected date(): string {
    return this.test().createdAt.slice(0, 10);
  }

  protected time(): string {
    return this.test().createdAt.slice(11, 16);
  }

  /** Clicking/Enter/Space on the card opens it (managers only). */
  protected onCardActivate(): void {
    if (this.canManage()) {
      this.edit.emit();
    }
  }

  protected onAnalyze(event: Event): void {
    event.stopPropagation();
    this.analyze.emit();
  }

  protected onDiagnose(event: Event): void {
    event.stopPropagation();
    this.diagnose.emit();
  }

  protected onAnalyzeNuclear(event: Event): void {
    event.stopPropagation();
    this.analyzeNuclear.emit();
  }

  protected onAiAnalyze(event: Event): void {
    event.stopPropagation();
    if (this.diagnosable()) this.aiAnalyze.emit();
  }

  protected onReport(event: Event): void {
    event.stopPropagation();
    if (this.canReport()) this.report.emit();
  }

  protected onRequestAccess(event: Event): void {
    event.stopPropagation();
    this.requestAccess.emit();
  }

  protected onRemove(event: Event): void {
    event.stopPropagation();
    this.remove.emit();
  }
}
