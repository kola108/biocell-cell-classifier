import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal, type OnInit } from '@angular/core';
import { TestCardComponent } from '../../shared/ui/test-card/test-card.component';
import { TestFormComponent, type TestFormSubmit } from '../../shared/ui/test-form/test-form.component';
import { ScoreBarsComponent } from '../../shared/ui/score-bars/score-bars.component';
import { ScoreEqualizerComponent } from '../../shared/ui/score-equalizer/score-equalizer.component';
import { ConfirmDialogComponent } from '../../shared/ui/confirm-dialog/confirm-dialog.component';
import { ReportComponent } from '../../shared/ui/report/report.component';
import { AiObservationsComponent } from '../../shared/ui/ai-observations/ai-observations.component';
import { deriveReport } from '../../shared/util/derive-report';
import { downloadReportPdf } from '../../shared/util/report-pdf';
import { SpinnerComponent } from '../../shared/ui/spinner/spinner.component';
import { ToastComponent } from '../../shared/ui/toast/toast.component';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { I18nStore } from '../../core/i18n/i18n.store';
import { AlbumStore } from '../../core/data-access/album/album.store';
import { AuthStore } from '../../core/data-access/auth/auth.store';
import { CommunicationStore } from '../../core/data-access/communication/communication.store';
import type { AlbumTest, Magnification, ProbeReport, Questionnaire } from '../../core/http/api.types';
import { DIAGNOSE_COST, NUCLEAR_COST } from '../../shared/constants/app.constants';

/** Smart container: the album page — a grid of test cards + create/edit + analyze. */
@Component({
  selector: 'app-album-container',
  imports: [
    TestCardComponent,
    TestFormComponent,
    ScoreBarsComponent,
    ScoreEqualizerComponent,
    ConfirmDialogComponent,
    ReportComponent,
    AiObservationsComponent,
    SpinnerComponent,
    ToastComponent,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './album.container.html',
})
export class AlbumContainer implements OnInit {
  protected readonly album = inject(AlbumStore);
  protected readonly auth = inject(AuthStore);
  protected readonly comm = inject(CommunicationStore);
  private readonly i18n = inject(I18nStore);

  /** When set (yyyy-mm-dd), show only that day's tests + a back link. */
  readonly dateKey = input<string | null>(null);
  /** Admin per-user filter (paired with dateKey). */
  readonly owner = input<string | null>(null);
  /** Open the create form immediately on mount (e.g. "Add" from the album view). */
  readonly startCreate = input(false);
  /** When set, open this probe's editor on mount (deep-link from Communication). */
  readonly openTest = input<string | null>(null);
  readonly back = output<void>();

  /** Diagnose (Phase 2) is now admin-only — users rely on the per-probe report instead. */
  /** Non-admins can ask the admin to unlock diagnosis on a probe (admins grant directly). */
  protected readonly canRequestAccess = computed(() => !this.auth.isAdmin());

  /** Tests shown: all of them, or filtered to the opened date (+owner). */
  protected readonly visibleTests = computed<AlbumTest[]>(() => {
    const dk = this.dateKey();
    const ow = this.owner();
    return this.album.tests().filter((t) => (!dk || t.createdAt.slice(0, 10) === dk) && (!ow || t.owner === ow));
  });

  /** Heading for the date-detail view, e.g. "20.06.2026" or "20.06.2026 · mama". */
  protected readonly heading = computed<string>(() => {
    const dk = this.dateKey();
    if (!dk) return '';
    const [y, m, d] = dk.split('-');
    const date = `${d}.${m}.${y}`;
    return this.owner() ? `${date} · ${this.owner()}` : date;
  });

  protected readonly formMode = signal<'create' | 'edit' | null>(null);
  protected readonly editing = signal<AlbumTest | null>(null);
  protected readonly pending = signal<{
    message: string;
    confirmLabel: string;
    danger: boolean;
    run: () => void;
  } | null>(null);

  ngOnInit(): void {
    this.album.load();
    if (this.startCreate()) {
      this.openCreate();
    }
    const id = this.openTest();
    if (id) {
      void this.openProbeById(id);
    }
  }

  /** Open a specific probe's editor (deep-link), loading the album first if needed. */
  private async openProbeById(id: string): Promise<void> {
    let test = this.album.tests().find((t) => t.id === id);
    if (!test) {
      await this.album.load(this.owner() ?? undefined);
      test = this.album.tests().find((t) => t.id === id);
    }
    if (test) {
      this.openEdit(test);
    }
  }

  protected canManage(test: AlbumTest): boolean {
    return this.auth.isAdmin() || test.owner === this.auth.user()?.username;
  }

  protected openCreate(): void {
    this.editing.set(null);
    this.formMode.set('create');
  }

  protected openEdit(test: AlbumTest): void {
    this.editing.set(test);
    this.formMode.set('edit');
    void this.album.loadImagesFor(test);
  }

  protected closeForm(): void {
    this.formMode.set(null);
    this.album.clearEditImages();
  }

  protected async onSave(data: TestFormSubmit): Promise<void> {
    const target = this.editing();
    const ok =
      this.formMode() === 'edit' && target
        ? await this.album.update(target.id, data.title, data.description, data.system, data.newImages, data.removedImageIds)
        : await this.album.create(data.title, data.description, data.system, data.newImages, data.diagnoses, data.questionnaire, data.nuclearPairs, data.notes);
    if (ok) {
      this.closeForm();
    }
  }

  /** Per-image admin actions from the editor (act on the test being edited). */
  protected onMarkImage(event: { imageId: string; acceptable: boolean | null }): void {
    const id = this.editing()?.id;
    if (id) {
      void this.album.markImage(id, event.imageId, event.acceptable);
    }
  }

  protected onTeachImage(imageId: string): void {
    const id = this.editing()?.id;
    if (id) {
      void this.album.teachImage(id, imageId);
    }
  }

  /** Group (per-magnification) admin actions from the editor. */
  protected onMarkGroup(event: { magnification: Magnification; acceptable: boolean }): void {
    const id = this.editing()?.id;
    if (id) {
      void this.album.markGroup(id, event.magnification, event.acceptable);
    }
  }

  protected onTeachGroup(magnification: Magnification): void {
    const id = this.editing()?.id;
    if (id) {
      void this.album.teachGroup(id, magnification);
    }
  }

  protected pct(n: number): string {
    return `${Math.round(n * 100)}%`;
  }

  /** Admin correction from the analysis equalizer: re-teach this image as `label`. */
  protected onCorrect(imageId: string, index: number, label: string): void {
    if (imageId && label) {
      void this.album.correct(imageId, index, label);
    }
  }

  // --- Confirmation (styled popup instead of window.confirm) ---
  /** Append a localized "this will cost N credits" notice for non-admins (admins are free). */
  private costNotice(cost: number): string {
    return this.auth.isAdmin() ? '' : this.i18n.translate('confirm.cost', { n: cost });
  }

  protected askAnalyze(test: AlbumTest): void {
    this.pending.set({
      message: this.i18n.translate('confirm.analyze', { title: test.title }),
      confirmLabel: this.i18n.translate('confirm.analyzeBtn'),
      danger: false,
      run: () => {
        void this.album.analyze(test);
      },
    });
  }

  protected askDiagnose(test: AlbumTest): void {
    this.pending.set({
      message: this.i18n.translate('confirm.diagnose', { title: test.title }) + this.costNotice(DIAGNOSE_COST),
      confirmLabel: this.i18n.translate('confirm.diagnoseBtn'),
      danger: false,
      run: () => {
        void this.album.diagnose(test).then(() => this.auth.refresh());
      },
    });
  }

  /** A user asks the admin to unlock diagnosis on a probe whose images aren't all good. */
  protected askRequestAccess(test: AlbumTest): void {
    this.pending.set({
      message: this.i18n.translate('confirm.requestAccess', { title: test.title }),
      confirmLabel: this.i18n.translate('confirm.requestAccessBtn'),
      danger: false,
      run: () => {
        void this.comm.requestPermission(test.id);
      },
    });
  }

  /** Admin hand-set this probe's per-condition diagnoses via the equalizer. */
  protected onSaveDiagnoses(diagnoses: Record<string, number>): void {
    const id = this.editing()?.id;
    if (id) {
      void this.album.setDiagnoses(id, diagnoses);
    }
  }

  /** Save the probe's patient questionnaire (any user). */
  protected onSaveQuestionnaire(questionnaire: Questionnaire): void {
    const id = this.editing()?.id;
    if (id) {
      void this.album.setQuestionnaire(id, questionnaire);
    }
  }

  /** Admin: save the probe's specialist notes (display-only). */
  protected onSaveNotes(notes: string): void {
    const id = this.editing()?.id;
    if (id) {
      void this.album.setNotes(id, notes);
    }
  }

  // --- Cells Nuclear Activity ---
  protected onAddNuclearPair(pair: { left: File; right: File }): void {
    const id = this.editing()?.id;
    if (id) {
      void this.album.addNuclearPair(id, pair.left, pair.right);
    }
  }

  protected onRemoveNuclearPair(pairId: string): void {
    const id = this.editing()?.id;
    if (id) {
      void this.album.removeNuclearPair(id, pairId);
    }
  }

  /** Analyze the probe's nuclear pairs (admins free; users pay NUCLEAR_COST). */
  protected askAnalyzeNuclear(test: AlbumTest): void {
    this.pending.set({
      message: this.i18n.translate('confirm.nuclear', { title: test.title }) + this.costNotice(NUCLEAR_COST),
      confirmLabel: this.i18n.translate('confirm.analyzeBtn'),
      danger: false,
      run: () => {
        void this.album.analyzeNuclear(test).then(() => this.auth.refresh());
      },
    });
  }

  protected onTeachNuclear(values: Record<string, number>): void {
    const id = this.editing()?.id;
    if (id) {
      void this.album.teachNuclear(id, values);
    }
  }

  // --- Per-probe report (view/edit + PDF) ---
  /** The probe whose report modal is open (null = closed). */
  protected readonly reporting = signal<AlbumTest | null>(null);
  /** The report being viewed/edited (derived from the probe, or its saved override). */
  protected readonly reportModel = signal<ProbeReport | null>(null);

  /** Report icon clicked: open the saved report if present, else offer to generate it (paid). */
  protected onReportAction(test: AlbumTest): void {
    if (test.report) {
      this.openReport(test);
    } else {
      this.askGenerateReport(test);
    }
  }

  protected openReport(test: AlbumTest): void {
    this.reporting.set(test);
    this.reportModel.set(deriveReport(test));
  }

  /** Confirm (with the credit cost) then run the models to produce the report. */
  protected askGenerateReport(test: AlbumTest): void {
    this.pending.set({
      message: this.i18n.translate('confirm.report', { title: test.title }) + this.costNotice(DIAGNOSE_COST),
      confirmLabel: this.i18n.translate('report.generate'),
      danger: false,
      run: () => void this.runGenerate(test.id),
    });
  }

  /** Re-run the models from inside the open report (charges again). */
  protected onRegenerate(): void {
    const test = this.reporting();
    if (test) this.askGenerateReport(test);
  }

  private async runGenerate(testId: string): Promise<void> {
    const updated = await this.album.generateReport(testId);
    await this.auth.refresh(); // pick up the spent credits
    if (updated) {
      this.reporting.set(updated);
      this.reportModel.set(deriveReport(updated));
    }
  }

  /**
   * §4E: standalone AI narrative — reads the probe's LIVE diagnosis/nuclear/
   * questionnaire data (independent of any saved report). Admin-only for now,
   * so it's free; confirm dialog carries no cost notice.
   */
  protected askAiAnalyze(test: AlbumTest): void {
    this.pending.set({
      message: this.i18n.translate('confirm.aiAnalyze', { title: test.title }),
      confirmLabel: this.i18n.translate('ai.analyze'),
      danger: false,
      run: () => void this.album.aiAnalyze(test),
    });
  }

  protected closeReport(): void {
    this.reporting.set(null);
    this.reportModel.set(null);
  }

  /** Admin saved the report → persist; reseed from the updated probe. */
  protected async onSaveReport(report: ProbeReport): Promise<void> {
    const id = this.reporting()?.id;
    if (!id) return;
    const ok = await this.album.saveReport(id, report);
    if (ok) {
      const fresh = this.album.tests().find((t) => t.id === id);
      if (fresh) {
        this.reporting.set(fresh);
        this.reportModel.set(deriveReport(fresh));
      }
    }
  }

  /** Generate + download the report PDF, localizing labels + condition names. */
  protected onDownloadReport(report: ProbeReport): void {
    void downloadReportPdf(
      report,
      (key, params) => this.i18n.translate(key, params),
      (condition) => this.i18n.translate('condition.' + condition),
      this.reporting()?.aiObservations ?? null,
    );
  }

  /** Map the diagnosis conditions to the {label: score} shape score-bars expects, localizing each condition. */
  protected diagScores(conditions: { label: string; score: number }[]): Record<string, number> {
    return Object.fromEntries(conditions.map((c) => [this.i18n.translate('condition.' + c.label), c.score]));
  }

  protected askRemove(test: AlbumTest): void {
    this.pending.set({
      message: this.i18n.translate('confirm.remove', { title: test.title }),
      confirmLabel: this.i18n.translate('confirm.removeBtn'),
      danger: true,
      run: () => this.album.remove(test.id),
    });
  }

  protected runConfirm(): void {
    const p = this.pending();
    this.pending.set(null);
    p?.run();
  }

  protected cancelConfirm(): void {
    this.pending.set(null);
  }
}
