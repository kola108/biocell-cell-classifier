import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import type { QAreaEntry, Questionnaire } from '../../../core/http/api.types';
import {
  Q_AREA_SECTIONS,
  Q_CYCLICITY,
  Q_FREQUENCIES,
  Q_HABITS,
  Q_NUMBER_ITEMS,
  Q_SEVERITIES,
  Q_SEXES,
  Q_TRIAGE_ITEMS,
  Q_TRIAGE_LEVELS,
  Q_YESNO_ITEMS,
  type QAreaSection,
  type QGate,
  type QSectionKey,
  type QSex,
  type QTriage,
} from '../../constants/questionnaire.constants';

/** Single-item key → visibility gate (for pruning hidden answers on save). */
const SINGLE_GATES: Record<string, QGate> = {
  ...Object.fromEntries(Q_TRIAGE_ITEMS.map((i) => [i.key, i.gate])),
  ...Object.fromEntries(Q_YESNO_ITEMS.map((i) => [i.key, i.gate])),
  ...Object.fromEntries(Q_NUMBER_ITEMS.map((i) => [i.key, i.gate])),
  cyclicity: 'female',
};

/**
 * Collapsible structured patient questionnaire (all users). Sex + GDPR consent
 * are mandatory; sex gates the gender-specific items. Repeatable sections
 * (operations, injuries, diseases, complaints, bad habits, pregnancy quality)
 * add/remove rows; everything else is a single constrained choice. Presentational:
 * seeds from `initial`, emits the whole structured questionnaire via `save`.
 */
@Component({
  selector: 'app-questionnaire',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './questionnaire.component.html',
})
export class QuestionnaireComponent {
  readonly initial = input<Questionnaire | null>(null);
  readonly busy = input(false);
  readonly save = output<Questionnaire>();

  protected readonly areaSections = Q_AREA_SECTIONS;
  protected readonly triageItems = Q_TRIAGE_ITEMS;
  protected readonly yesnoItems = Q_YESNO_ITEMS;
  protected readonly numberItems = Q_NUMBER_ITEMS;
  protected readonly severities = Q_SEVERITIES;
  protected readonly triageLevels = Q_TRIAGE_LEVELS;
  protected readonly frequencies = Q_FREQUENCIES;
  protected readonly habits = Q_HABITS;
  protected readonly cyclicityOptions = Q_CYCLICITY;
  protected readonly sexes = Q_SEXES;

  protected readonly expanded = signal(false);
  protected readonly sex = signal<QSex | null>(null);
  protected readonly age = signal<number | null>(null);
  protected readonly notes = signal('');
  protected readonly consent = signal(false);
  /** Repeatable rows per section key (complaints ignore `year`). */
  private readonly sections = signal<Record<QSectionKey, QAreaEntry[]>>({
    operations: [],
    injuries: [],
    pastDiseases: [],
    chronicDiseases: [],
    complaints: [],
  });
  private readonly badHabits = signal<{ type: string; frequency: string }[]>([]);
  private readonly qualityOfPregnancy = signal<QTriage[]>([]);
  private readonly single = signal<Record<string, string>>({});

  /** True once a questionnaire has been saved for this probe (header tick). */
  protected readonly saved = computed(() => !!this.initial());
  protected readonly valid = computed(() => this.sex() !== null && this.consent());

  constructor() {
    effect(() => {
      const q = this.initial();
      if (!q) return;
      this.sex.set(q.sex);
      this.age.set(q.age ?? null);
      this.notes.set(q.notes ?? '');
      this.consent.set(q.consent);
      this.sections.set({
        operations: [...q.operations],
        injuries: [...q.injuries],
        pastDiseases: [...q.pastDiseases],
        chronicDiseases: [...q.chronicDiseases],
        complaints: q.complaints.map((c) => ({ year: null, area: c.area, severity: c.severity })),
      });
      this.badHabits.set(q.badHabits.map((h) => ({ type: h.type, frequency: h.frequency })));
      this.qualityOfPregnancy.set([...q.qualityOfPregnancy]);
      this.single.set({ ...q.single });
    });
  }

  protected toggle(): void {
    this.expanded.update((x) => !x);
  }

  /** Visible for everyone, or only when the chosen sex matches ('other' sees all). */
  protected gateVisible(gate: QGate): boolean {
    return gate === 'all' || this.sex() === 'other' || this.sex() === gate;
  }

  protected setSex(event: Event): void {
    const v = (event.target as HTMLSelectElement).value;
    this.sex.set(v === 'male' || v === 'female' || v === 'other' ? v : null);
  }

  protected setAge(event: Event): void {
    const raw = (event.target as HTMLInputElement).value.trim();
    const n = Number(raw);
    this.age.set(raw !== '' && Number.isInteger(n) && n >= 0 && n <= 120 ? n : null);
  }

  protected setNotes(event: Event): void {
    this.notes.set((event.target as HTMLTextAreaElement).value);
  }

  protected setConsent(event: Event): void {
    this.consent.set((event.target as HTMLInputElement).checked);
  }

  // --- Repeatable area sections ---
  protected rows(key: QSectionKey): QAreaEntry[] {
    return this.sections()[key];
  }

  protected addRow(section: QAreaSection): void {
    const first = section.areas[0] ?? '';
    this.sections.update((m) => ({ ...m, [section.key]: [...m[section.key], { year: null, area: first, severity: 'light' }] }));
  }

  protected removeRow(key: QSectionKey, index: number): void {
    this.sections.update((m) => ({ ...m, [key]: m[key].filter((_, i) => i !== index) }));
  }

  protected setRowArea(key: QSectionKey, index: number, event: Event): void {
    const area = (event.target as HTMLSelectElement).value;
    this.updateRow(key, index, (r) => ({ ...r, area }));
  }

  protected setRowSeverity(key: QSectionKey, index: number, event: Event): void {
    const severity = (event.target as HTMLSelectElement).value as QAreaEntry['severity'];
    this.updateRow(key, index, (r) => ({ ...r, severity }));
  }

  protected setRowYear(key: QSectionKey, index: number, event: Event): void {
    const raw = (event.target as HTMLInputElement).value.trim();
    const n = Number(raw);
    const year = raw !== '' && Number.isInteger(n) ? n : null;
    this.updateRow(key, index, (r) => ({ ...r, year }));
  }

  private updateRow(key: QSectionKey, index: number, fn: (r: QAreaEntry) => QAreaEntry): void {
    this.sections.update((m) => ({ ...m, [key]: m[key].map((r, i) => (i === index ? fn(r) : r)) }));
  }

  // --- Bad habits ---
  protected habitRows(): { type: string; frequency: string }[] {
    return this.badHabits();
  }

  protected addHabit(): void {
    this.badHabits.update((l) => [...l, { type: 'alcohol', frequency: 'rare' }]);
  }

  protected removeHabit(index: number): void {
    this.badHabits.update((l) => l.filter((_, i) => i !== index));
  }

  protected setHabitType(index: number, event: Event): void {
    const type = (event.target as HTMLSelectElement).value;
    this.badHabits.update((l) => l.map((h, i) => (i === index ? { ...h, type } : h)));
  }

  protected setHabitFreq(index: number, event: Event): void {
    const frequency = (event.target as HTMLSelectElement).value;
    this.badHabits.update((l) => l.map((h, i) => (i === index ? { ...h, frequency } : h)));
  }

  // --- Quality of pregnancy (female/other) ---
  protected qopRows(): QTriage[] {
    return this.qualityOfPregnancy();
  }

  protected addQop(): void {
    this.qualityOfPregnancy.update((l) => [...l, 'normal']);
  }

  protected removeQop(index: number): void {
    this.qualityOfPregnancy.update((l) => l.filter((_, i) => i !== index));
  }

  protected setQop(index: number, event: Event): void {
    const v = (event.target as HTMLSelectElement).value as QTriage;
    this.qualityOfPregnancy.update((l) => l.map((x, i) => (i === index ? v : x)));
  }

  // --- Single-choice items ---
  protected singleValue(key: string): string {
    return this.single()[key] ?? '';
  }

  protected setSingle(key: string, event: Event): void {
    const value = (event.target as HTMLSelectElement | HTMLInputElement).value;
    this.single.update((m) => ({ ...m, [key]: value }));
  }

  protected emitSave(): void {
    if (!this.valid()) return;
    const s = this.sections();
    // Prune single answers whose (gendered) item is hidden for the chosen sex.
    const single: Record<string, string> = {};
    for (const [key, value] of Object.entries(this.single())) {
      if (value === '') continue;
      const gate = SINGLE_GATES[key];
      if (gate !== undefined && !this.gateVisible(gate)) continue;
      single[key] = value;
    }
    const femaleVisible = this.gateVisible('female');
    this.save.emit({
      sex: this.sex()!,
      age: this.age(),
      notes: this.notes().trim(),
      operations: s.operations,
      injuries: s.injuries,
      pastDiseases: s.pastDiseases,
      chronicDiseases: s.chronicDiseases,
      complaints: s.complaints.map((r) => ({ area: r.area, severity: r.severity })),
      badHabits: this.badHabits().map((h) => ({
        type: h.type as 'alcohol' | 'smoking' | 'other',
        frequency: h.frequency as 'rare' | 'medium' | 'often',
      })),
      qualityOfPregnancy: femaleVisible ? this.qualityOfPregnancy() : [],
      single,
      consent: true,
    });
  }
}
