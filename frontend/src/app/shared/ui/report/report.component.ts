import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import { CONDITIONS, type ProbeReport } from '../../../core/http/api.types';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/**
 * Presentational per-probe report. Four sections: general info, disease matches,
 * biophysical (electro-active nuclei % → biological age) and specialist notes.
 * Admins edit every field (values may diverge from the model); users see it
 * read-only. Both can download the PDF. The host gates opening on a filled age.
 * §4E's AI narrative lives on `AlbumTest.aiObservations`, generated via its own
 * standalone card action — not part of this report anymore.
 */
@Component({
  selector: 'app-report',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './report.component.html',
})
export class ReportComponent {
  readonly report = input.required<ProbeReport>();
  readonly canEdit = input(false);
  readonly busy = input(false);
  /** Surfaced from the store — the report modal has its own backdrop, so the album-level error banner is hidden behind it. */
  readonly error = input<string | null>(null);

  readonly save = output<ProbeReport>();
  readonly download = output<ProbeReport>();
  readonly regenerate = output<void>();
  readonly closed = output<void>();

  protected readonly sexes = ['male', 'female', 'other'] as const;

  /** "Healthy" is never shown/added in a report. */
  protected readonly conditions = CONDITIONS.filter((c) => c !== 'Healthy');

  protected readonly patientName = signal('');
  protected readonly sex = signal<'male' | 'female' | 'other' | null>(null);
  protected readonly age = signal<number | null>(null);
  protected readonly diseases = signal<{ condition: string; percent: number }[]>([]);
  protected readonly nucleiActivePercent = signal<number | null>(null);
  protected readonly biologicalAge = signal<number | null>(null);
  protected readonly notes = signal('');

  /** Seed the editable fields from the report whenever it changes. */
  private readonly seed = effect(() => {
    const r = this.report();
    this.patientName.set(r.patientName);
    this.sex.set(r.sex);
    this.age.set(r.age);
    this.diseases.set(r.diseases.map((d) => ({ ...d })));
    this.nucleiActivePercent.set(r.nucleiActivePercent);
    this.biologicalAge.set(r.biologicalAge);
    this.notes.set(r.notes);
  });

  /** Assemble the current edited report (drops disease rows at 0%). */
  protected current(): ProbeReport {
    return {
      patientName: this.patientName().trim(),
      sex: this.sex(),
      age: this.age(),
      diseases: this.diseases().filter((d) => d.percent > 0 && d.condition !== 'Healthy'),
      nucleiActivePercent: this.nucleiActivePercent(),
      biologicalAge: this.biologicalAge(),
      notes: this.notes().trim(),
    };
  }

  protected onName(e: Event): void {
    this.patientName.set((e.target as HTMLInputElement).value);
  }

  protected onSex(e: Event): void {
    const v = (e.target as HTMLSelectElement).value;
    this.sex.set(v === 'male' || v === 'female' || v === 'other' ? v : null);
  }

  protected onAge(e: Event): void {
    const v = (e.target as HTMLInputElement).value;
    this.age.set(v === '' ? null : Math.max(0, Math.min(120, Math.floor(Number(v)))));
  }

  protected onNuclei(e: Event): void {
    const v = (e.target as HTMLInputElement).value;
    this.nucleiActivePercent.set(v === '' ? null : Math.max(0, Math.min(100, Math.round(Number(v)))));
  }

  protected onBioAge(e: Event): void {
    const v = (e.target as HTMLInputElement).value;
    this.biologicalAge.set(v === '' ? null : Math.max(0, Math.min(150, Math.round(Number(v)))));
  }

  protected onNotes(e: Event): void {
    this.notes.set((e.target as HTMLTextAreaElement).value);
  }

  protected setDiseaseCondition(index: number, e: Event): void {
    const condition = (e.target as HTMLSelectElement).value;
    this.diseases.update((list) => list.map((d, i) => (i === index ? { ...d, condition } : d)));
  }

  protected setDiseasePercent(index: number, e: Event): void {
    const percent = Math.max(0, Math.min(100, Math.round(Number((e.target as HTMLInputElement).value))));
    this.diseases.update((list) => list.map((d, i) => (i === index ? { ...d, percent } : d)));
  }

  protected addDisease(): void {
    const used = new Set(this.diseases().map((d) => d.condition));
    const next = this.conditions.find((c) => !used.has(c)) ?? this.conditions[0]!;
    this.diseases.update((list) => [...list, { condition: next, percent: 10 }]);
  }

  protected removeDisease(index: number): void {
    this.diseases.update((list) => list.filter((_, i) => i !== index));
  }

  protected onSave(): void {
    this.save.emit(this.current());
  }

  protected onDownload(): void {
    this.download.emit(this.current());
  }
}
