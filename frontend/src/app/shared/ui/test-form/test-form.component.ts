import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, untracked, type OnDestroy } from '@angular/core';
import { SpinnerComponent } from '../spinner/spinner.component';
import { ImageViewerComponent } from '../image-viewer/image-viewer.component';
import { DiagnosisEqualizerComponent } from '../diagnosis-equalizer/diagnosis-equalizer.component';
import { QuestionnaireComponent } from '../questionnaire/questionnaire.component';
import { CameraCaptureComponent } from '../camera-capture/camera-capture.component';
import { NuclearPositionComponent } from '../nuclear-position/nuclear-position.component';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { CONDITIONS, NUCLEAR_CLASSES, type Magnification, type Questionnaire, type System } from '../../../core/http/api.types';
import { extractFrames } from '../../util/extract-frames';
import { needsTranscode, transcodeToMp4 } from '../../util/transcode-video';
import { mergePair } from '../../util/merge-pair';

/** A nuclear-activity pair with resolved preview URLs (shape matches the store's EditNuclearPair). */
export interface NuclearPairView {
  id: string;
  leftUrl: string;
  rightUrl: string;
  result: Record<string, number> | null;
}
import { MAGNIFICATION_GROUPS, NUCLEAR_MERGE_TIMEOUT_MS } from '../../constants/app.constants';

/** An existing (saved) image shown in the editor, with its per-image metadata. */
export interface ExistingImage {
  id: string;
  url: string;
  magnification: Magnification;
  acceptable: boolean | null;
  taughtAt: string | null;
  diagnosisTaughtAt: string | null;
}

export interface TestFormSubmit {
  title: string;
  description: string;
  system: System;
  newImages: { file: File; magnification: Magnification; acceptable: boolean | null }[];
  removedImageIds: string[];
  /** Hand-set per-condition diagnoses (fit 0..1) staged while creating a probe. */
  diagnoses: Record<string, number>;
  /** Patient questionnaire staged while creating a probe (null if not filled). */
  questionnaire: Questionnaire | null;
  /** Nuclear-activity pairs staged while creating a probe; uploaded after it's created. */
  nuclearPairs: { left: File; right: File }[];
  /** Specialist notes staged while creating a probe (admin only); applied after it's created. */
  notes: string;
}

interface NewPreview {
  file: File;
  url: string;
  magnification: Magnification;
  acceptable: boolean | null;
  index: number;
}


/**
 * Presentational create/edit form for a probe. Images live in two magnification
 * groups (200X / 400X). Each saved image shows its verdict and — for admins —
 * mark (good/bad) + Teach controls, which emit immediately (not on form submit).
 */
@Component({
  selector: 'app-test-form',
  imports: [SpinnerComponent, ImageViewerComponent, DiagnosisEqualizerComponent, QuestionnaireComponent, CameraCaptureComponent, NuclearPositionComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './test-form.component.html',
})
export class TestFormComponent implements OnDestroy {
  readonly mode = input<'create' | 'edit'>('create');
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly initialTitle = input('');
  readonly initialDescription = input('');
  readonly initialSystem = input<System>('General');
  readonly existingImages = input<ExistingImage[]>([]);
  readonly loadingImages = input(false);
  readonly maxImageBytes = input(5 * 1024 * 1024);
  readonly maxImages = input(20);
  /** Show per-image mark (good/bad) + Teach controls (admins only). */
  readonly canManageMarks = input(false);
  /** The probe's hand-set per-condition diagnoses (fit 0..1), for the equalizer. */
  readonly diagnoses = input<Record<string, number>>({});
  /** The probe's saved questionnaire, for the questionnaire accordion. */
  readonly questionnaire = input<Questionnaire | null>(null);
  /** The probe's specialist notes (admin-authored; read-only for non-admins). */
  readonly initialNotes = input('');
  /** The probe's Cells Nuclear Activity pairs (with resolved preview URLs). */
  readonly nuclearPairs = input<NuclearPairView[]>([]);
  /** The probe's saved nuclear activity weights (class → 0..1), to reseed the teach equalizer. */
  readonly nuclearWeights = input<Record<string, number>>({});

  readonly save = output<TestFormSubmit>();
  readonly cancelled = output<void>();
  readonly markImage = output<{ imageId: string; acceptable: boolean | null }>();
  readonly teachImage = output<string>();
  readonly markGroup = output<{ magnification: Magnification; acceptable: boolean }>();
  readonly teachGroup = output<Magnification>();
  readonly saveDiagnoses = output<Record<string, number>>();
  readonly saveQuestionnaire = output<Questionnaire>();
  /** Admin saved the specialist notes (edit mode); create mode rides along on submit. */
  readonly saveNotes = output<string>();
  readonly addNuclearPair = output<{ left: File; right: File }>();
  readonly removeNuclearPair = output<string>();
  readonly teachNuclear = output<Record<string, number>>();

  protected readonly groups = MAGNIFICATION_GROUPS;
  protected readonly conditions = CONDITIONS;
  protected readonly nuclearClasses = NUCLEAR_CLASSES;
  /** Frame preview URLs for the open choose-position popup (empty = closed). */
  protected readonly nuclearFrames = signal<string[]>([]);
  protected readonly extractingFrames = signal(false);
  /** True while a non-native video (e.g. WMV) is being transcoded to MP4 before frame extraction. */
  protected readonly convertingVideo = signal(false);
  private nuclearBlobs: Blob[] = [];
  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly system = signal<System>('General');
  protected readonly notes = signal('');
  protected readonly sizeError = signal<string | null>(null);
  /** i18n key for a CNAV video problem (separate from sizeError so it never blocks saving). */
  protected readonly videoError = signal<string | null>(null);
  /** The image currently open in the zoom viewer + its identity (for marking). */
  protected readonly viewing = signal<{ url: string; existingId: string | null; newIndex: number | null; acceptable: boolean | null; markable: boolean } | null>(null);
  /**
   * Nuclear pairs picked while *creating* a probe (no testId yet): kept locally
   * with their own preview URLs, composited like saved pairs, and uploaded on Save.
   * In edit mode pairs upload immediately instead, so this stays empty.
   */
  private readonly stagedPairs = signal<{ id: string; left: File; right: File; leftUrl: string; rightUrl: string }[]>([]);
  private stagedCounter = 0;
  /** Saved pairs (from the server, edit mode) plus locally-staged ones (create mode). */
  protected readonly allNuclearPairs = computed<NuclearPairView[]>(() => [
    ...this.nuclearPairs(),
    ...this.stagedPairs().map((p) => ({ id: p.id, leftUrl: p.leftUrl, rightUrl: p.rightUrl, result: null })),
  ]);
  /** Per-pair red/green overlay composite URLs (pairId → object URL). */
  private readonly mergedUrls = signal<Record<string, string>>({});
  /** Pair ids whose merge has been kicked off (avoids recomputing on every effect run). */
  private readonly mergeStarted = new Set<string>();
  /** Set on Save so the just-added pair's overlay opens full-screen the moment it's composited. */
  private pendingAutoPreview = false;
  /** True from Save until the new pair has uploaded + composited — drives the loading overlay. */
  protected readonly mergingPair = signal(false);
  /** Set when the loading overlay had to be force-cleared (stalled round-trip) — shows a hint. */
  protected readonly mergeFailed = signal(false);
  /** Failsafe timer so the loading overlay can never hang the editor (see NUCLEAR_MERGE_TIMEOUT_MS). */
  private mergeFailsafe: ReturnType<typeof setTimeout> | null = null;
  /** Magnification group whose camera-capture overlay is open (null = closed). */
  protected readonly cameraMag = signal<Magnification | null>(null);
  private readonly removedIds = signal<string[]>([]);
  private readonly newImages = signal<{ file: File; url: string; magnification: Magnification; acceptable: boolean | null }[]>([]);
  /** Diagnoses staged in create mode (no probe to PATCH yet); applied on save. */
  private readonly pendingDiagnoses = signal<Record<string, number>>({});
  /** Questionnaire staged in create mode (no probe to PUT yet); applied on save. */
  private readonly pendingQuestionnaire = signal<Questionnaire | null>(null);

  protected readonly maxMb = computed(() => Math.round(this.maxImageBytes() / (1024 * 1024)));
  protected readonly pendingDiagnosesCount = computed(() => Object.keys(this.pendingDiagnoses()).length);

  /** Existing (saved) images of a magnification, minus those flagged for removal. */
  protected existingFor(mag: Magnification): ExistingImage[] {
    const removed = this.removedIds();
    return this.existingImages().filter((img) => img.magnification === mag && !removed.includes(img.id));
  }

  /** Newly-added (unsaved) images of a magnification, with their index for removal. */
  protected newFor(mag: Magnification): NewPreview[] {
    return this.newImages()
      .map((n, index): NewPreview => ({ ...n, index }))
      .filter((n) => n.magnification === mag);
  }

  protected readonly canSubmit = computed(() => {
    const remaining = this.existingImages().filter((i) => !this.removedIds().includes(i.id)).length + this.newImages().length;
    return this.title().trim().length > 0 && this.sizeError() === null && remaining > 0;
  });

  constructor() {
    effect(() => {
      this.title.set(this.initialTitle());
      this.description.set(this.initialDescription());
      this.system.set(this.initialSystem());
      this.notes.set(this.initialNotes());
    });
  }

  /** Build (and clean up) the red/green overlay composite as pairs come and go. */
  private readonly mergeEffect = effect(() => {
    const pairs = this.allNuclearPairs();
    const live = new Set(pairs.map((p) => p.id));
    // Revoke + drop composites for pairs that no longer exist.
    untracked(() => {
      const current = this.mergedUrls();
      const next = { ...current };
      let changed = false;
      for (const id of Object.keys(current)) {
        if (!live.has(id)) {
          URL.revokeObjectURL(current[id]!);
          delete next[id];
          this.mergeStarted.delete(id);
          changed = true;
        }
      }
      if (changed) this.mergedUrls.set(next);
    });
    // Kick off a merge for each newly-seen pair.
    for (const pair of pairs) {
      if (!this.mergeStarted.has(pair.id)) {
        this.mergeStarted.add(pair.id);
        void this.computeMerge(pair);
      }
    }
  });

  ngOnDestroy(): void {
    for (const n of this.newImages()) {
      URL.revokeObjectURL(n.url);
    }
    for (const url of Object.values(this.mergedUrls())) {
      URL.revokeObjectURL(url);
    }
    for (const p of this.stagedPairs()) {
      URL.revokeObjectURL(p.leftUrl);
      URL.revokeObjectURL(p.rightUrl);
    }
    this.clearMergeFailsafe();
    this.closeNuclear();
  }

  /**
   * Clear the Save loading overlay if the add round-trip errors out (e.g. the
   * upload was rejected, or the just-added pair's frames couldn't be fetched back
   * — the store surfaces that as an error). Without this the overlay could hang.
   */
  private readonly clearMergingOnError = effect(() => {
    if (this.error()) {
      this.pendingAutoPreview = false;
      this.mergingPair.set(false);
      this.clearMergeFailsafe();
    }
  });

  private async computeMerge(pair: NuclearPairView): Promise<void> {
    let url: string | null = null;
    try {
      const blob = await mergePair(pair.leftUrl, pair.rightUrl);
      if (!blob) {
        this.mergeStarted.delete(pair.id); // let a later run retry
        return;
      }
      const objUrl = URL.createObjectURL(blob);
      url = objUrl;
      this.mergedUrls.update((m) => ({ ...m, [pair.id]: objUrl }));
    } catch {
      this.mergeStarted.delete(pair.id); // merge threw (e.g. an oversized frame) — let a later run retry
    } finally {
      // A Save-triggered merge must ALWAYS resolve the loading overlay, even when
      // the merge produced nothing or threw — otherwise the modal hangs forever.
      // On success, surface the freshly-merged overlay so the user sees it at once.
      if (this.pendingAutoPreview) {
        this.pendingAutoPreview = false;
        this.mergingPair.set(false);
        this.clearMergeFailsafe();
        if (url) this.viewing.set({ url, existingId: null, newIndex: null, acceptable: null, markable: false });
      }
    }
  }

  /** The red/green overlay URL for a pair, or null while it's still compositing. */
  protected mergedUrl(id: string): string | null {
    return this.mergedUrls()[id] ?? null;
  }

  /** Open the overlay composite full-screen (zoom + brightness, no mark buttons). */
  protected openMerged(pair: NuclearPairView): void {
    const url = this.mergedUrls()[pair.id];
    if (url) {
      this.viewing.set({ url, existingId: null, newIndex: null, acceptable: null, markable: false });
    }
  }


  protected onTitle(event: Event): void {
    this.title.set((event.target as HTMLInputElement).value);
  }

  protected onDescription(event: Event): void {
    this.description.set((event.target as HTMLTextAreaElement).value);
  }

  protected onNotes(event: Event): void {
    this.notes.set((event.target as HTMLTextAreaElement).value);
  }

  /** Admin saved the notes from the editor: persist now (edit mode); create mode rides on submit. */
  protected onNotesSave(): void {
    this.saveNotes.emit(this.notes());
  }

  protected onSystem(event: Event): void {
    this.system.set((event.target as HTMLSelectElement).value as System);
  }

  protected openExisting(p: ExistingImage): void {
    this.viewing.set({ url: p.url, existingId: p.id, newIndex: null, acceptable: p.acceptable, markable: true });
  }

  protected openNew(n: NewPreview): void {
    this.viewing.set({ url: n.url, existingId: null, newIndex: n.index, acceptable: n.acceptable, markable: true });
  }

  /** Admin marked the image from inside the zoom viewer. */
  protected onViewerMark(acceptable: boolean): void {
    const v = this.viewing();
    if (!v) return;
    if (v.existingId) {
      this.markImage.emit({ imageId: v.existingId, acceptable });
    } else if (v.newIndex !== null) {
      this.markNew(v.newIndex, acceptable);
    }
    this.viewing.set({ ...v, acceptable });
  }

  protected mark(imageId: string, acceptable: boolean): void {
    this.markImage.emit({ imageId, acceptable });
  }

  protected teach(imageId: string): void {
    this.teachImage.emit(imageId);
  }

  protected onFiles(event: Event, magnification: Magnification): void {
    const input = event.target as HTMLInputElement;
    this.addNewImages(Array.from(input.files ?? []), magnification);
    input.value = '';
  }

  /** Open the camera capture overlay for a magnification group. */
  protected openCamera(magnification: Magnification): void {
    this.cameraMag.set(magnification);
  }

  /** A snapshot from the microscope camera — staged like an uploaded file. */
  protected onCameraCapture(file: File): void {
    const mag = this.cameraMag();
    if (mag) this.addNewImages([file], mag);
  }

  // --- Cells Nuclear Activity: video → frames → choose-position popup ---
  /** A video was picked: extract frames in the browser and open the slideshow. */
  protected async onVideoFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.closeNuclear();
    this.videoError.set(null);
    this.extractingFrames.set(true);
    try {
      // Formats the browser can't decode in <video> (WMV/VC-1, AVI, …) are
      // transcoded to MP4 in-browser via ffmpeg.wasm first, then frame-stepped.
      let source = file;
      if (needsTranscode(file)) {
        this.convertingVideo.set(true);
        try {
          source = await transcodeToMp4(file);
        } catch {
          // ffmpeg.wasm couldn't decode/convert it (e.g. its core lacks the WMV/VC-1 decoder).
          this.videoError.set('cnav.videoFormatError');
          return;
        } finally {
          this.convertingVideo.set(false);
        }
      }
      this.nuclearBlobs = await extractFrames(source);
      this.nuclearFrames.set(this.nuclearBlobs.map((b) => URL.createObjectURL(b)));
      if (this.nuclearBlobs.length === 0) {
        this.videoError.set('cnav.videoReadError');
      }
    } catch {
      this.videoError.set('cnav.videoReadError');
    } finally {
      this.convertingVideo.set(false);
      this.extractingFrames.set(false);
    }
  }

  /** Saved two positions: build files from the chosen frames and emit the pair. */
  protected onNuclearSave(picked: { left: number; right: number }): void {
    const left = this.nuclearBlobs[picked.left];
    const right = this.nuclearBlobs[picked.right];
    if (left && right) {
      const leftFile = new File([left], 'nuclear-left.png', { type: 'image/png' });
      const rightFile = new File([right], 'nuclear-right.png', { type: 'image/png' });
      this.pendingAutoPreview = true; // open the overlay once the new pair is composited
      this.mergeFailed.set(false);
      this.mergingPair.set(true); // show the loading overlay until then
      this.armMergeFailsafe(); // …but never let it hang if the round-trip stalls
      if (this.mode() === 'edit') {
        // A saved probe exists — upload now; the new pair flows back via nuclearPairs.
        this.addNuclearPair.emit({ left: leftFile, right: rightFile });
      } else {
        // Creating a probe — no testId yet, so stage locally and composite from the
        // local frames; the pair uploads on Save (see onSubmit).
        this.stagedPairs.update((list) => [
          ...list,
          { id: `staged-${++this.stagedCounter}`, left: leftFile, right: rightFile, leftUrl: URL.createObjectURL(leftFile), rightUrl: URL.createObjectURL(rightFile) },
        ]);
      }
    }
    this.closeNuclear();
  }

  /** Remove a pair: locally-staged ones are dropped here; saved ones go up to the parent. */
  protected onRemovePair(id: string): void {
    const staged = this.stagedPairs().find((p) => p.id === id);
    if (staged) {
      URL.revokeObjectURL(staged.leftUrl);
      URL.revokeObjectURL(staged.rightUrl);
      this.stagedPairs.update((list) => list.filter((p) => p.id !== id));
    } else {
      this.removeNuclearPair.emit(id);
    }
  }

  /** Force-clear the loading overlay if the add round-trip never completes (stalled upload, etc.). */
  private armMergeFailsafe(): void {
    this.clearMergeFailsafe();
    this.mergeFailsafe = setTimeout(() => {
      if (this.mergingPair()) {
        this.pendingAutoPreview = false;
        this.mergingPair.set(false);
        this.mergeFailed.set(true);
      }
    }, NUCLEAR_MERGE_TIMEOUT_MS);
  }

  private clearMergeFailsafe(): void {
    if (this.mergeFailsafe !== null) {
      clearTimeout(this.mergeFailsafe);
      this.mergeFailsafe = null;
    }
  }

  protected closeNuclear(): void {
    for (const url of this.nuclearFrames()) URL.revokeObjectURL(url);
    this.nuclearFrames.set([]);
    this.nuclearBlobs = [];
  }

  /** "70%" for a class within a pair's result map. */
  protected pctOf(result: Record<string, number> | null, key: string): string {
    return `${Math.round((result?.[key] ?? 0) * 100)}%`;
  }

  /** Stage newly-added (unsaved) images of a magnification, enforcing the size limit. */
  private addNewImages(files: File[], magnification: Magnification): void {
    if (files.length === 0) return;
    const max = this.maxImageBytes();
    const tooBig = files.find((f) => f.size > max);
    if (tooBig) {
      this.sizeError.set(`"${tooBig.name}" is ${this.toMb(tooBig.size)} MB — over the ${this.toMb(max)} MB limit.`);
      return;
    }
    this.sizeError.set(null);
    this.newImages.update((list) => [...list, ...files.map((file) => ({ file, url: URL.createObjectURL(file), magnification, acceptable: null }))]);
  }

  /** Stage a verdict on a newly-added (unsaved) image; applied at upload. */
  protected markNew(index: number, acceptable: boolean): void {
    this.newImages.update((list) => list.map((n, i) => (i === index ? { ...n, acceptable } : n)));
  }

  /**
   * Group "All Good / All Bad": mark every image of a magnification. New (unsaved)
   * images are staged locally; saved images are marked on the server via `markGroup`.
   * (Without the local pass, create mode and freshly-added uploads wouldn't change.)
   */
  protected markGroupAll(magnification: Magnification, acceptable: boolean): void {
    this.newImages.update((list) => list.map((n) => (n.magnification === magnification ? { ...n, acceptable } : n)));
    this.markGroup.emit({ magnification, acceptable });
  }

  protected removeExisting(id: string): void {
    this.removedIds.update((ids) => [...ids, id]);
  }

  protected removeNew(index: number): void {
    this.newImages.update((list) => {
      const target = list[index];
      if (target) {
        URL.revokeObjectURL(target.url);
      }
      return list.filter((_, i) => i !== index);
    });
  }

  /** Equalizer saved: persist immediately when editing; stage for create-time otherwise. */
  protected onEqualizerSave(diagnoses: Record<string, number>): void {
    if (this.mode() === 'edit') {
      this.saveDiagnoses.emit(diagnoses);
    } else {
      this.pendingDiagnoses.set(diagnoses);
    }
  }

  /** Questionnaire saved: persist immediately when editing; stage for create-time otherwise. */
  protected onQuestionnaireSave(questionnaire: Questionnaire): void {
    if (this.mode() === 'edit') {
      this.saveQuestionnaire.emit(questionnaire);
    } else {
      this.pendingQuestionnaire.set(questionnaire);
    }
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    if (this.canSubmit()) {
      this.save.emit({
        title: this.title().trim(),
        description: this.description().trim(),
        system: this.system(),
        newImages: this.newImages().map((n) => ({ file: n.file, magnification: n.magnification, acceptable: n.acceptable })),
        removedImageIds: this.removedIds(),
        diagnoses: this.pendingDiagnoses(),
        questionnaire: this.pendingQuestionnaire(),
        nuclearPairs: this.stagedPairs().map((p) => ({ left: p.left, right: p.right })),
        notes: this.notes(),
      });
    }
  }

  private toMb(bytes: number): string {
    return (bytes / (1024 * 1024)).toFixed(1);
  }
}
