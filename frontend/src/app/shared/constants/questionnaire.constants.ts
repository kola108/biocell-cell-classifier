/**
 * Structured patient-questionnaire vocabulary + render config. The questionnaire
 * is config-driven so the component template stays a set of loops rather than
 * one hand-written block per item. Area keys are stable identifiers (mapped to
 * diagnosis conditions in Phase 2); all user-facing text is via i18n keys
 * `q.area.*`, `q.severity.*`, `q.triage.*`, etc.
 */

export type QSeverity = 'light' | 'medium' | 'hard';
export type QFrequency = 'rare' | 'medium' | 'often';
export type QTriage = 'normal' | 'light' | 'hard';
export type QYesNo = 'yes' | 'no';
export type QSex = 'male' | 'female' | 'other';
export type QCyclicity = 'yes' | 'no' | 'unknown';
export type QHabit = 'alcohol' | 'smoking' | 'other';
/** Visibility gate: shown for all, or only a sex ('other' always sees everything). */
export type QGate = 'all' | 'male' | 'female';

export const Q_SEVERITIES: readonly QSeverity[] = ['light', 'medium', 'hard'];
export const Q_FREQUENCIES: readonly QFrequency[] = ['rare', 'medium', 'often'];
export const Q_TRIAGE_LEVELS: readonly QTriage[] = ['normal', 'light', 'hard'];
export const Q_HABITS: readonly QHabit[] = ['alcohol', 'smoking', 'other'];
export const Q_CYCLICITY: readonly QCyclicity[] = ['yes', 'no', 'unknown'];
export const Q_SEXES: readonly QSex[] = ['male', 'female', 'other'];

/** Area option lists per section (stable keys; differ slightly between sections). */
export const Q_AREAS_OPERATION = [
  'liver', 'biliary', 'gi_gastroduodenal', 'gi_intestines', 'respiratory', 'pancreatic', 'cardiovascular',
  'urinary', 'reproductive', 'breast', 'thyroid', 'cns', 'benign', 'malignant',
] as const;

export const Q_AREAS_INJURY = [
  'liver', 'biliary', 'gi_gastroduodenal', 'gi_intestines', 'respiratory', 'pancreatic', 'cardiovascular',
  'urinary', 'reproductive', 'breast', 'thyroid', 'cns', 'benign',
] as const;

export const Q_AREAS_DISEASE = [
  'liver', 'biliary', 'gi_gastroduodenal', 'gi_intestines', 'respiratory', 'pancreatic', 'cardiovascular',
  'urinary', 'reproductive', 'breast', 'thyroid_hypo', 'thyroid_hyper', 'cns', 'allergic', 'benign', 'malignant',
] as const;

export const Q_AREAS_COMPLAINT = Q_AREAS_INJURY;

/** Keys of the repeatable area sections. */
export type QSectionKey = 'operations' | 'injuries' | 'pastDiseases' | 'chronicDiseases' | 'complaints';

/** Repeatable (multi-item) sections built from {area, severity, [year]}. */
export interface QAreaSection {
  key: QSectionKey;
  areas: readonly string[];
  hasYear: boolean;
}

export const Q_AREA_SECTIONS: readonly QAreaSection[] = [
  { key: 'operations', areas: Q_AREAS_OPERATION, hasYear: true },
  { key: 'injuries', areas: Q_AREAS_INJURY, hasYear: true },
  { key: 'pastDiseases', areas: Q_AREAS_DISEASE, hasYear: true },
  { key: 'chronicDiseases', areas: Q_AREAS_DISEASE, hasYear: true },
  { key: 'complaints', areas: Q_AREAS_COMPLAINT, hasYear: false },
];

/** Single-choice item config (one stored value, gender-gated). */
export interface QChoiceItem {
  key: string;
  gate: QGate;
}

/** A numeric item's input bounds (defaults below preserve the old 0–50 integer behavior). */
export interface QNumberItem extends QChoiceItem {
  min?: number;
  max?: number;
  step?: number;
}

/** normal / light problems / hard problems items. */
export const Q_TRIAGE_ITEMS: readonly QChoiceItem[] = [
  { key: 'diuresis', gate: 'all' },
  { key: 'stool', gate: 'all' },
  { key: 'sleep', gate: 'all' },
  { key: 'musculoskeletal', gate: 'all' },
  { key: 'skin', gate: 'all' },
  { key: 'allergy', gate: 'all' },
  { key: 'erection', gate: 'male' },
  { key: 'libido', gate: 'male' },
  { key: 'vaginalDischarge', gate: 'female' },
  { key: 'menstruation', gate: 'female' },
];

/** yes / no items. */
export const Q_YESNO_ITEMS: readonly QChoiceItem[] = [
  { key: 'painWhenUrinating', gate: 'all' },
  { key: 'residualUrine', gate: 'all' },
  { key: 'abortionsMiscarriages', gate: 'female' },
];

/** Numeric items. */
export const Q_NUMBER_ITEMS: readonly QNumberItem[] = [
  { key: 'pregnancies', gate: 'female', min: 0, max: 50, step: 1 },
  { key: 'childbirth', gate: 'female', min: 0, max: 50, step: 1 },
  // Saliva pH, read into the §4E AI Observations "ph" agent (see ai.pH.observed).
  { key: 'salivaPh', gate: 'all', min: 0, max: 14, step: 0.1 },
];

export const QUESTIONNAIRE_MIN_YEAR = 1920;
export const QUESTIONNAIRE_MAX_YEAR = 2100;
