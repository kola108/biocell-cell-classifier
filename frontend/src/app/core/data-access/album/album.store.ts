import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiClient } from '../../http/api-client.service';
import { toErrorMessage } from '../../utils/error-message';
import { biologicalAgeFromActivity } from '../../../shared/util/biological-age';
import { ConfigStore } from '../config/config.store';
import { I18nStore } from '../../i18n/i18n.store';
import type { AiObservations, AlbumImage, AlbumTest, Condition, ImageUpload, Magnification, NuclearAnalyzeResponse, PredictResponse, ProbeReport, Questionnaire, System } from '../../http/api.types';

type AlbumStatus = 'idle' | 'loading' | 'success' | 'error';

export interface TestAnalysis {
  test: AlbumTest;
  results: PredictResponse[];
}

/** Phase 2 result: per-probe diagnosis (fit score per condition). */
export interface TestDiagnosis {
  test: AlbumTest;
  conditions: { label: string; score: number }[];
}

/** §4E result: the standalone AI narrative for one probe. */
export interface TestAiAnalysis {
  test: AlbumTest;
  observations: AiObservations;
}

/** An existing image with its preview URL + per-image metadata, for the edit form. */
export interface EditImage {
  id: string;
  url: string;
  magnification: AlbumImage['magnification'];
  acceptable: boolean | null;
  taughtAt: string | null;
  diagnosisTaughtAt: string | null;
}

/** A nuclear-activity pair with resolved preview URLs, for the editor. */
export interface EditNuclearPair {
  id: string;
  leftUrl: string;
  rightUrl: string;
  result: Record<string, number> | null;
}

/** A taught image shown in the Learning tab. */
export interface LearningImage {
  testId: string;
  imageId: string;
  url: string;
  owner: string;
  title: string;
}

/** One class folder (magnification × verdict) of taught images. */
export interface LearningClass {
  label: string;
  magnification: Magnification;
  acceptable: boolean;
  images: LearningImage[];
}

/** One diagnosis-condition folder of images that trained the diagnosis model. */
export interface DiagnosisLearningClass {
  condition: string;
  images: LearningImage[];
}

/**
 * Album of "tests" (grouped images + title + description): list, create, edit,
 * delete, analyze (predict over a test's images) and teach-from-test (admin).
 * Listing fetches metadata only — image bytes are fetched on demand (edit form
 * previews / the viewer), never eagerly per test.
 */
@Injectable({ providedIn: 'root' })
export class AlbumStore {
  private readonly api = inject(ApiClient);
  private readonly config = inject(ConfigStore);
  private readonly i18n = inject(I18nStore);

  private readonly _tests = signal<AlbumTest[]>([]);
  private readonly _status = signal<AlbumStatus>('idle');
  private readonly _error = signal<string | null>(null);
  private readonly _saving = signal(false);
  private readonly _analysis = signal<TestAnalysis | null>(null);
  private readonly _analyzing = signal(false);
  private readonly _correcting = signal(false);
  private readonly _diagnosis = signal<TestDiagnosis | null>(null);
  private readonly _diagnosing = signal(false);
  private readonly _aiAnalysis = signal<TestAiAnalysis | null>(null);
  private readonly _aiAnalyzing = signal(false);
  private readonly _message = signal<string | null>(null);
  // Upload limits (defaults match the server's defaults until /limits loads).
  private readonly _maxUploadBytes = signal(5 * 1024 * 1024);
  private readonly _maxImages = signal(20);

  readonly tests = this._tests.asReadonly();
  readonly error = this._error.asReadonly();
  readonly isSaving = this._saving.asReadonly();
  readonly analysis = this._analysis.asReadonly();
  readonly isAnalyzing = this._analyzing.asReadonly();
  readonly isCorrecting = this._correcting.asReadonly();
  readonly diagnosis = this._diagnosis.asReadonly();
  readonly isDiagnosing = this._diagnosing.asReadonly();
  readonly aiAnalysis = this._aiAnalysis.asReadonly();
  readonly isAiAnalyzing = this._aiAnalyzing.asReadonly();
  readonly message = this._message.asReadonly();
  readonly maxUploadBytes = this._maxUploadBytes.asReadonly();
  readonly maxImagesPerRequest = this._maxImages.asReadonly();
  readonly isLoading = computed(() => this._status() === 'loading');

  // Full-size previews of a test's existing images (+ per-image metadata), for the edit form.
  private readonly _editImages = signal<EditImage[]>([]);
  readonly editImages = this._editImages.asReadonly();
  private readonly _loadingImages = signal(false);
  readonly isLoadingImages = this._loadingImages.asReadonly();

  // Nuclear-activity pairs (resolved previews) for the edit form + last analysis result.
  private readonly _editNuclearPairs = signal<EditNuclearPair[]>([]);
  readonly editNuclearPairs = this._editNuclearPairs.asReadonly();
  private readonly _nuclearResult = signal<NuclearAnalyzeResponse | null>(null);
  readonly nuclearResult = this._nuclearResult.asReadonly();
  /** Biological age (years) estimated from the run-level electro-active nuclei share; null until analyzed. */
  readonly nuclearBiologicalAge = computed<number | null>(() => {
    const active = this._nuclearResult()?.result?.['Active nuclei'];
    return active == null ? null : biologicalAgeFromActivity(active);
  });
  private readonly _nuclearAnalyzing = signal(false);
  readonly isNuclearAnalyzing = this._nuclearAnalyzing.asReadonly();

  // Taught images grouped by class, for the admin Learning tab.
  private readonly _learning = signal<LearningClass[]>([]);
  readonly learning = this._learning.asReadonly();
  private readonly _diagnosisLearning = signal<DiagnosisLearningClass[]>([]);
  readonly diagnosisLearning = this._diagnosisLearning.asReadonly();
  private readonly _loadingLearning = signal(false);
  readonly isLoadingLearning = this._loadingLearning.asReadonly();
  /** All object URLs created for the Learning tab (shared across both groupings), for revoke. */
  private learningUrls: string[] = [];

  private lastOwner: string | undefined;

  async load(owner?: string): Promise<void> {
    this.lastOwner = owner;
    this._status.set('loading');
    this._error.set(null);
    await this.loadLimits();
    try {
      const res = await this.api.listTests(this.config.apiBaseUrl(), owner);
      this._tests.set(res.tests);
      this._status.set('success');
    } catch (err) {
      this._error.set(toErrorMessage(err));
      this._status.set('error');
    }
  }

  async create(
    title: string,
    description: string,
    system: System,
    newImages: ImageUpload[],
    diagnoses: Record<string, number> = {},
    questionnaire: Questionnaire | null = null,
    nuclearPairs: { left: File; right: File }[] = [],
    notes = '',
  ): Promise<boolean> {
    if (newImages.length === 0 || !title.trim()) {
      return false;
    }
    return this.saving(async () => {
      const base = this.config.apiBaseUrl();
      const res = await this.api.createTest(base, newImages, title.trim(), description.trim(), system);
      if (Object.keys(diagnoses).length > 0) {
        await this.api.setDiagnoses(base, res.test.id, diagnoses);
      }
      if (questionnaire) {
        await this.api.setQuestionnaire(base, res.test.id, questionnaire);
      }
      // Admin-authored notes staged during creation (no-op + ignored server-side for non-admins).
      if (notes.trim()) {
        await this.api.setNotes(base, res.test.id, notes);
      }
      // Upload any pairs staged during creation, now that the probe (and its id) exists.
      for (const pair of nuclearPairs) {
        await this.api.addNuclearPair(base, res.test.id, pair.left, pair.right);
      }
      await this.load(this.lastOwner);
    });
  }

  async update(
    testId: string,
    title: string,
    description: string,
    system: System,
    newImages: ImageUpload[],
    removedImageIds: string[],
  ): Promise<boolean> {
    return this.saving(async () => {
      const base = this.config.apiBaseUrl();
      await this.api.updateTest(base, testId, { title: title.trim(), description: description.trim(), system });
      for (const id of removedImageIds) {
        await this.api.removeTestImage(base, testId, id);
      }
      if (newImages.length > 0) {
        await this.api.addTestImages(base, testId, newImages);
      }
      await this.load(this.lastOwner);
    });
  }

  /** Fetch full-size previews + per-image metadata of a test's images (for the edit form). */
  async loadImagesFor(test: AlbumTest): Promise<void> {
    this.clearEditImages();
    this._loadingImages.set(true);
    const base = this.config.apiBaseUrl();
    const out: EditImage[] = [];
    try {
      for (const image of test.images) {
        try {
          const blob = await this.api.testImage(base, test.id, image.id);
          out.push({
            id: image.id,
            url: URL.createObjectURL(blob),
            magnification: image.magnification,
            acceptable: image.acceptable,
            taughtAt: image.taughtAt,
            diagnosisTaughtAt: image.diagnosisTaughtAt ?? null,
          });
        } catch {
          /* skip unreadable image */
        }
      }
      this._editImages.set(out);
      await this.loadNuclearFor(test);
    } finally {
      this._loadingImages.set(false);
    }
  }

  /** Fetch preview URLs for a test's nuclear-activity pairs (for the edit form). */
  private async loadNuclearFor(test: AlbumTest): Promise<void> {
    const base = this.config.apiBaseUrl();
    const out: EditNuclearPair[] = [];
    for (const pair of test.nuclearPairs ?? []) {
      try {
        const [left, right] = await Promise.all([
          this.api.nuclearImage(base, test.id, pair.left.id),
          this.api.nuclearImage(base, test.id, pair.right.id),
        ]);
        out.push({ id: pair.id, leftUrl: URL.createObjectURL(left), rightUrl: URL.createObjectURL(right), result: pair.result });
      } catch {
        /* skip unreadable pair */
      }
    }
    this._editNuclearPairs.set(out);
  }

  clearEditImages(): void {
    for (const img of this._editImages()) {
      URL.revokeObjectURL(img.url);
    }
    this._editImages.set([]);
    for (const pair of this._editNuclearPairs()) {
      URL.revokeObjectURL(pair.leftUrl);
      URL.revokeObjectURL(pair.rightUrl);
    }
    this._editNuclearPairs.set([]);
    this._nuclearResult.set(null);
  }

  /**
   * Gather taught images for the admin Learning tab into two groupings:
   * verification class folders (system × magnification × verdict) and diagnosis
   * folders (per condition the probe's images trained the diagnosis model on).
   * Each image's bytes are fetched once and the object URL reused across groups.
   */
  async loadLearning(): Promise<void> {
    this._loadingLearning.set(true);
    this.clearLearning();
    if (this._tests().length === 0) {
      await this.load(this.lastOwner);
    }
    const base = this.config.apiBaseUrl();
    const byLabel = new Map<string, LearningClass>();
    const byCondition = new Map<string, DiagnosisLearningClass>();
    const urlCache = new Map<string, string>();
    const urlFor = async (testId: string, imageId: string): Promise<string | null> => {
      const cached = urlCache.get(imageId);
      if (cached) return cached;
      try {
        const url = URL.createObjectURL(await this.api.testImage(base, testId, imageId));
        urlCache.set(imageId, url);
        return url;
      } catch {
        return null;
      }
    };
    try {
      for (const test of this._tests()) {
        // Verification: images taught good/bad.
        for (const img of test.images) {
          if (!img.taughtAt || img.acceptable === null) continue;
          const label = `${test.system} · ${img.magnification} · ${img.acceptable ? 'Good images' : 'Bad images'}`;
          let cls = byLabel.get(label);
          if (!cls) {
            cls = { label, magnification: img.magnification, acceptable: img.acceptable, images: [] };
            byLabel.set(label, cls);
          }
          const url = await urlFor(test.id, img.id);
          if (url) cls.images.push({ testId: test.id, imageId: img.id, url, owner: test.owner, title: test.title });
        }
        // Diagnosis: images that trained the diagnosis model, under each condition this probe was set to.
        const taught = test.images.filter((i) => i.diagnosisTaughtAt);
        if (taught.length > 0) {
          for (const [condition, fit] of Object.entries(test.diagnoses ?? {})) {
            if (fit <= 0) continue;
            let cls = byCondition.get(condition);
            if (!cls) {
              cls = { condition, images: [] };
              byCondition.set(condition, cls);
            }
            for (const img of taught) {
              const url = await urlFor(test.id, img.id);
              if (url) cls.images.push({ testId: test.id, imageId: img.id, url, owner: test.owner, title: test.title });
            }
          }
        }
      }
      this.learningUrls = [...urlCache.values()];
      this._learning.set([...byLabel.values()].sort((a, b) => a.label.localeCompare(b.label)));
      this._diagnosisLearning.set([...byCondition.values()].sort((a, b) => a.condition.localeCompare(b.condition)));
    } finally {
      this._loadingLearning.set(false);
    }
  }

  /** Mark every image of a magnification group in one go (admin override per image still applies). */
  async markGroup(testId: string, magnification: Magnification, acceptable: boolean): Promise<void> {
    const test = this._tests().find((t) => t.id === testId);
    if (!test) return;
    for (const img of test.images.filter((i) => i.magnification === magnification)) {
      await this.markImage(testId, img.id, acceptable);
    }
  }

  /** Teach every marked image of a magnification group. */
  async teachGroup(testId: string, magnification: Magnification): Promise<void> {
    const test = this._tests().find((t) => t.id === testId);
    if (!test) return;
    const images = test.images.filter((i) => i.magnification === magnification && i.acceptable !== null);
    for (const img of images) {
      await this.teachImage(testId, img.id);
    }
    if (images.length > 0) {
      this._message.set(this.i18n.translate('msg.imagesTaught', { n: images.length }));
    }
  }

  clearLearning(): void {
    for (const url of this.learningUrls) {
      URL.revokeObjectURL(url);
    }
    this.learningUrls = [];
    this._learning.set([]);
    this._diagnosisLearning.set([]);
  }

  async remove(testId: string): Promise<void> {
    this._error.set(null);
    try {
      await this.api.deleteTest(this.config.apiBaseUrl(), testId);
      this._tests.update((tests) => tests.filter((t) => t.id !== testId));
    } catch (err) {
      this._error.set(toErrorMessage(err));
    }
  }

  /** Analyze each image of a test; the server auto-marks still-unmarked images. */
  async analyze(test: AlbumTest): Promise<void> {
    this._error.set(null);
    this._analyzing.set(true);
    try {
      const res = await this.api.analyzeTest(this.config.apiBaseUrl(), test.id);
      this._analysis.set({ test, results: res.results });
      await this.load(this.lastOwner); // refresh so auto-marks appear on cards
    } catch (err) {
      this._error.set(toErrorMessage(err));
    } finally {
      this._analyzing.set(false);
    }
  }

  /** Admin: set one image's verdict (good / bad / unmarked). */
  async markImage(testId: string, imageId: string, acceptable: boolean | null): Promise<void> {
    this._error.set(null);
    try {
      const res = await this.api.markImage(this.config.apiBaseUrl(), testId, imageId, acceptable);
      this.replaceTest(res.test);
      this.syncEditImage(res.test, imageId);
    } catch (err) {
      this._error.set(toErrorMessage(err));
    }
  }

  /** Admin: teach the model from one image. */
  async teachImage(testId: string, imageId: string): Promise<void> {
    this._error.set(null);
    this._message.set(null);
    try {
      const res = await this.api.teachImage(this.config.apiBaseUrl(), testId, imageId);
      this.replaceTest(res.test);
      this.syncEditImage(res.test, imageId);
      this._message.set(this.i18n.translate('msg.imageTaught'));
    } catch (err) {
      this._error.set(toErrorMessage(err));
    }
  }

  /** Replace one test in the list with a server-returned copy. */
  private replaceTest(test: AlbumTest): void {
    this._tests.update((tests) => tests.map((t) => (t.id === test.id ? test : t)));
  }

  /** Sync ALL edit-form images' per-image metadata from a freshly-returned test. */
  private syncAllEditImages(test: AlbumTest): void {
    this._editImages.update((list) =>
      list.map((e) => {
        const img = test.images.find((i) => i.id === e.id);
        return img ? { ...e, acceptable: img.acceptable, taughtAt: img.taughtAt, diagnosisTaughtAt: img.diagnosisTaughtAt ?? null } : e;
      }),
    );
  }

  /** Sync an edit-form image's verdict/taughtAt from a freshly-returned test. */
  private syncEditImage(test: AlbumTest, imageId: string): void {
    const img = test.images.find((i) => i.id === imageId);
    if (!img) return;
    this._editImages.update((list) =>
      list.map((e) =>
        e.id === imageId ? { ...e, acceptable: img.acceptable, taughtAt: img.taughtAt, diagnosisTaughtAt: img.diagnosisTaughtAt ?? null } : e,
      ),
    );
  }

  /**
   * Admin correction: re-teach the image at `index` of the current analysis under
   * `label`, then replace that result with the model's re-prediction so the bars
   * reflect the correction immediately.
   */
  async correct(imageId: string, index: number, label: string): Promise<void> {
    const analysis = this._analysis();
    if (!analysis) {
      return;
    }
    this._error.set(null);
    this._correcting.set(true);
    try {
      const res = await this.api.correctPrediction(this.config.apiBaseUrl(), analysis.test.id, imageId, label);
      const results = analysis.results.slice();
      results[index] = res.result;
      this._analysis.set({ ...analysis, results });
      this._message.set(this.i18n.translate('msg.corrected', { n: index + 1, label: res.label }));
    } catch (err) {
      this._error.set(toErrorMessage(err));
    } finally {
      this._correcting.set(false);
    }
  }

  clearAnalysis(): void {
    this._analysis.set(null);
  }

  /** Phase 2: diagnose a verified probe against the diagnostic conditions. */
  async diagnose(test: AlbumTest): Promise<void> {
    this._error.set(null);
    this._diagnosing.set(true);
    try {
      const res = await this.api.diagnose(this.config.apiBaseUrl(), test.id);
      this._diagnosis.set({ test, conditions: res.conditions });
    } catch (err) {
      this._error.set(toErrorMessage(err));
    } finally {
      this._diagnosing.set(false);
    }
  }

  clearDiagnosis(): void {
    this._diagnosis.set(null);
  }

  /**
   * §4E: standalone AI narrative — reads the probe's LIVE diagnosis/nuclear/
   * questionnaire data (no dependency on a saved report). Admin-only for now.
   */
  async aiAnalyze(test: AlbumTest): Promise<void> {
    this._error.set(null);
    this._aiAnalyzing.set(true);
    try {
      const res = await this.api.aiAnalyze(this.config.apiBaseUrl(), test.id);
      this.replaceTest(res.test);
      if (res.test.aiObservations) {
        this._aiAnalysis.set({ test: res.test, observations: res.test.aiObservations });
      }
    } catch (err) {
      this._error.set(toErrorMessage(err));
    } finally {
      this._aiAnalyzing.set(false);
    }
  }

  clearAiAnalysis(): void {
    this._aiAnalysis.set(null);
  }

  /** Admin: teach the diagnosis model that this probe's good images = `condition`. */
  async teachDiagnosis(testId: string, condition: Condition): Promise<void> {
    this._error.set(null);
    this._message.set(null);
    try {
      const res = await this.api.teachDiagnosis(this.config.apiBaseUrl(), testId, condition);
      this._message.set(this.i18n.translate('msg.taughtCondition', { condition: res.condition, n: res.taught }));
    } catch (err) {
      this._error.set(toErrorMessage(err));
    }
  }

  /** Admin: save this probe's hand-set per-condition diagnoses (fit 0..1). */
  async setDiagnoses(testId: string, diagnoses: Record<string, number>): Promise<void> {
    this._error.set(null);
    this._message.set(null);
    try {
      const res = await this.api.setDiagnoses(this.config.apiBaseUrl(), testId, diagnoses);
      this.replaceTest(res.test);
      this.syncAllEditImages(res.test); // refresh the "in diagnosis" markers in the open editor
      this._message.set(
        res.verified
          ? this.i18n.translate('msg.diagnosisTaught', { n: res.taught })
          : this.i18n.translate('msg.diagnosisSaved'),
      );
    } catch (err) {
      this._error.set(toErrorMessage(err));
    }
  }

  // --- Phase 3: Cells Nuclear Activity ---
  /** Add a pair of picked frames; refresh the editor's pair previews. */
  async addNuclearPair(testId: string, left: File, right: File): Promise<void> {
    this._error.set(null);
    try {
      const res = await this.api.addNuclearPair(this.config.apiBaseUrl(), testId, left, right);
      this.replaceTest(res.test);
      await this.loadNuclearFor(res.test);
      // The just-added pair is appended last. If its frames couldn't be fetched
      // back, loadNuclearFor silently skips it — surface that so the editor's
      // "building overlay" spinner resolves (via error) instead of hanging.
      const added = (res.test.nuclearPairs ?? []).at(-1);
      if (added && !this._editNuclearPairs().some((p) => p.id === added.id)) {
        this._error.set(this.i18n.translate('cnav.overlayFailed'));
      }
    } catch (err) {
      this._error.set(toErrorMessage(err));
    }
  }

  async removeNuclearPair(testId: string, pairId: string): Promise<void> {
    this._error.set(null);
    try {
      const res = await this.api.removeNuclearPair(this.config.apiBaseUrl(), testId, pairId);
      this.replaceTest(res.test);
      await this.loadNuclearFor(res.test);
    } catch (err) {
      this._error.set(toErrorMessage(err));
    }
  }

  /** Analyze the probe's nuclear pairs (charges non-admins). Result shown in a modal. */
  async analyzeNuclear(test: AlbumTest): Promise<void> {
    this._error.set(null);
    this._nuclearResult.set(null);
    this._nuclearAnalyzing.set(true);
    try {
      this._nuclearResult.set(await this.api.analyzeNuclear(this.config.apiBaseUrl(), test.id));
    } catch (err) {
      this._error.set(toErrorMessage(err));
    } finally {
      this._nuclearAnalyzing.set(false);
    }
  }

  clearNuclearResult(): void {
    this._nuclearResult.set(null);
  }

  /** Admin: teach the nuclear model from this probe's pair frames (active/passive weights 0..1). */
  async teachNuclear(testId: string, values: Record<string, number>): Promise<void> {
    this._error.set(null);
    this._message.set(null);
    try {
      const res = await this.api.teachNuclear(this.config.apiBaseUrl(), testId, values);
      this.replaceTest(res.test); // persist the saved weights so the equalizer reseeds on reopen
      this._message.set(this.i18n.translate('msg.nuclearTaught', { n: res.taught }));
    } catch (err) {
      this._error.set(toErrorMessage(err));
    }
  }

  /** Save the probe's patient questionnaire. */
  async setQuestionnaire(testId: string, questionnaire: Questionnaire): Promise<void> {
    this._error.set(null);
    this._message.set(null);
    try {
      const res = await this.api.setQuestionnaire(this.config.apiBaseUrl(), testId, questionnaire);
      this.replaceTest(res.test);
      this._message.set(this.i18n.translate('q.saved'));
    } catch (err) {
      this._error.set(toErrorMessage(err));
    }
  }

  /** Generate the report by running the models (charges the report fee). Returns the updated test or null. */
  async generateReport(testId: string): Promise<AlbumTest | null> {
    this._error.set(null);
    this._message.set(null);
    try {
      const res = await this.api.generateReport(this.config.apiBaseUrl(), testId);
      this.replaceTest(res.test);
      return res.test;
    } catch (err) {
      this._error.set(toErrorMessage(err));
      return null;
    }
  }

  /** Admin: save the finalized per-probe report (users view it read-only). */
  async saveReport(testId: string, report: ProbeReport): Promise<boolean> {
    this._error.set(null);
    this._message.set(null);
    try {
      const res = await this.api.saveReport(this.config.apiBaseUrl(), testId, report);
      this.replaceTest(res.test);
      this._message.set(this.i18n.translate('report.saved'));
      return true;
    } catch (err) {
      this._error.set(toErrorMessage(err));
      return false;
    }
  }

  /** Admin: save the probe's specialist notes (display-only). */
  async setNotes(testId: string, notes: string): Promise<void> {
    this._error.set(null);
    this._message.set(null);
    try {
      const res = await this.api.setNotes(this.config.apiBaseUrl(), testId, notes);
      this.replaceTest(res.test);
      this._message.set(this.i18n.translate('notes.saved'));
    } catch (err) {
      this._error.set(toErrorMessage(err));
    }
  }

  clearMessage(): void {
    this._message.set(null);
  }

  private async saving(action: () => Promise<void>): Promise<boolean> {
    this._saving.set(true);
    this._error.set(null);
    try {
      await action();
      return true;
    } catch (err) {
      this._error.set(toErrorMessage(err));
      return false;
    } finally {
      this._saving.set(false);
    }
  }

  private limitsLoaded = false;

  /** Upload limits never change at runtime — fetch them once, not on every load. */
  private async loadLimits(): Promise<void> {
    if (this.limitsLoaded) {
      return;
    }
    try {
      const limits = await this.api.limits(this.config.apiBaseUrl());
      this._maxUploadBytes.set(limits.maxUploadBytes);
      this._maxImages.set(limits.maxImagesPerRequest);
      this.limitsLoaded = true;
    } catch {
      /* keep the defaults; try again next load */
    }
  }
}
