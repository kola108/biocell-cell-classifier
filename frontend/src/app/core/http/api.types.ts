/** DTOs returned by the @biocell/server API. The HTTP boundary's contract. */
import type { QSeverity, QFrequency, QTriage, QSex, QHabit } from '../../shared/constants/questionnaire.constants';

export type Role = 'admin' | 'user';

/** Why a user's credit balance changed. */
export type CreditReason = 'diagnose' | 'nuclear' | 'admin_adjust' | 'admin_create';

/** One credit movement in the admin audit ledger. */
export interface CreditEntry {
  id: string;
  at: string;
  username: string;
  delta: number;
  balanceAfter: number;
  reason: CreditReason;
  by: string;
}

export interface CreditLedgerResponse {
  entries: CreditEntry[];
}

/** Image magnification category for a test. */
export type Magnification = '200x' | '400x';

/** Systems/organs a probe can sample. Keep in sync with the server's classes.ts. */
export const SYSTEMS = ['General', 'Respiratory', 'Blood'] as const;
export type System = (typeof SYSTEMS)[number];

/** Phase 2 diagnostic conditions. Keep in sync with the server's classes.ts. */
export const CONDITIONS = [
  'Liver diseases',
  'Gastrointestinal (GI) diseases – gastroduodenal zone',
  'Gastrointestinal (GI) diseases – intestines',
  'Respiratory system diseases',
  'Pancreatic diseases',
  'Cardiovascular system diseases',
  'Urinary system diseases',
  'Reproductive system diseases',
  'Breast diseases',
  'Thyroid disease (endocrine system) – hypofunction',
  'Thyroid disease (endocrine system) – hyperfunction',
  'Central nervous system (CNS) diseases',
  'Allergic reaction (true allergy)',
  'Benign neoplasms',
  'Malignant neoplasm',
  'Healthy',
] as const;
export type Condition = (typeof CONDITIONS)[number];

/** Per-probe diagnosis: fit score per condition (0–1), sorted strongest first. */
export interface DiagnoseResponse {
  conditions: { label: string; score: number }[];
}

export interface AuthUser {
  username: string;
  role: Role;
  /** Credit points granted by an admin. */
  credits: number;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}

export interface HealthResponse {
  ok: boolean;
  modelLoaded: boolean;
  classes: string[];
  /** Phase 2 diagnosis model status (separate classifier). */
  diagnosisLoaded: boolean;
  diagnosisClasses: string[];
  /** Phase 3 nuclear-activity model status. */
  nuclearLoaded: boolean;
  nuclearClasses: string[];
  /** §4E — false when the server has no ANTHROPIC_API_KEY configured. */
  aiObservationsAvailable: boolean;
}

/** Public upload limits, so the UI can inform users before uploading. */
export interface LimitsResponse {
  maxUploadBytes: number;
  maxImagesPerRequest: number;
}

export interface TeachResponse {
  ok: boolean;
  label: string;
  added: number;
  exampleCount: number;
}

export interface PredictResponse {
  label: string;
  confidence: number;
  scores: Record<string, number>;
  /** Set by album analyze: which image this result is for, and its magnification. */
  imageId?: string;
  magnification?: Magnification;
}

/** /predict returns one result per uploaded image, in order. */
export interface PredictResultsResponse {
  results: PredictResponse[];
}

/** Admin correction of one image: the model re-learned it under `label`. */
export interface CorrectionResponse {
  ok: boolean;
  label: string;
  result: PredictResponse;
  exampleCount: number;
}

export interface SaveResponse {
  ok: boolean;
  path: string;
}

/** One image belonging to a test. Magnification, verdict and teaching are per-image. */
export interface AlbumImage {
  id: string;
  ext: string;
  bytes: number;
  magnification: Magnification;
  /** Verdict: true = good, false = bad, null = not marked yet. */
  acceptable: boolean | null;
  /** ISO timestamp this image was last taught to the verification model; null if never. */
  taughtAt: string | null;
  /** ISO timestamp this image was last used to train the diagnosis model; null if never. */
  diagnosisTaughtAt?: string | null;
}

/** A "test" (probe): a titled, described group of per-magnification images. */
export interface AlbumTest {
  id: string;
  owner: string;
  title: string;
  description: string;
  /** System/organ this probe samples; scopes the good/bad comparison. */
  system: System;
  createdAt: string;
  updatedAt: string;
  images: AlbumImage[];
  /** Admin override: diagnosis allowed on this probe even if not all images are good. */
  diagnosisAllowed: boolean;
  /** Admin's hand-set per-condition diagnoses (fit 0..1); empty = use the model. */
  diagnoses: Record<string, number>;
  /** Patient questionnaire; null/absent until filled. */
  questionnaire?: Questionnaire | null;
  /** Admin-authored specialist notes (display-only; never affects classification). */
  notes?: string;
  /** Phase 3 — Cells Nuclear Activity pairs (max-left/max-right frames). */
  nuclearPairs?: NuclearPair[];
  /** Admin's hand-set nuclear activity weights (class → 0..1); empty/absent until taught. */
  nuclearWeights?: Record<string, number>;
  /** Admin-finalized report (null/absent until saved). Users view it read-only. */
  report?: ProbeReport | null;
  /**
   * Claude-generated non-diagnostic narrative (§4E) — independent of `report`,
   * produced by the standalone "AI analyze" action (admin-only for now).
   * Null/absent until run at least once.
   */
  aiObservations?: AiObservations | null;
}

/** A per-probe report (percent values are 0..100). Derived from the probe, admin-overridable. */
export interface ProbeReport {
  patientName: string;
  sex: 'male' | 'female' | 'other' | null;
  age: number | null;
  diseases: { condition: string; percent: number }[];
  nucleiActivePercent: number | null;
  biologicalAge: number | null;
  notes: string;
  updatedAt?: string;
}

/** One data domain's plain-language interpretation. `available` false → `summary` is empty. */
export interface SectionObservation {
  summary: string;
  available: boolean;
}

/** Estimated percentage of cells/structures in one probe image matching one named etalon parameter. */
export interface CytologyImageFinding {
  name: string;
  percent: number;
}

/** One probe image's per-parameter percentage breakdown. */
export interface CytologyImageResult {
  imageId: string;
  magnification: string;
  findings: CytologyImageFinding[];
}

/**
 * The cytology section's result: a vision comparison of the probe's images
 * against admin-defined cytomorphology etalons (see CytomorphologyParam),
 * not a text summary — so it carries a per-image breakdown alongside its summary.
 */
export interface CytologyObservation {
  available: boolean;
  summary: string;
  images: CytologyImageResult[];
}

/** The per-domain notes plus the synthesized narrative and its caveat (§4E). */
export interface AiObservations {
  cytology: CytologyObservation;
  nuclear: SectionObservation;
  ph: SectionObservation;
  questionnaire: SectionObservation;
  synthesis: string;
  caveat: string;
  generatedAt: string;
}

/**
 * An admin-defined cytomorphology reference ("etalon") parameter: a name plus
 * one example image. The AI-analyze cytology agent compares a probe's images
 * against every defined parameter. Admin-only (see §4E in ARCHITECTURE.md).
 */
export interface CytomorphologyParam {
  id: string;
  name: string;
  /** Optional free-text criteria/characteristics beyond the name — extra context for the AI comparison. */
  description: string;
  ext: string;
  createdAt: string;
}

export interface CytomorphologyParamsResponse {
  params: CytomorphologyParam[];
}

/** A physiology dependency: condition `from` raises condition `to` by `weight` (0..1). Admin-only. */
export interface PhysiologyEdge {
  from: string;
  to: string;
  weight: number;
}

/** Phase 3 — the two nuclear-activity classes. Keep in sync with the server. */
export const NUCLEAR_CLASSES = ['Active nuclei', 'Passive nuclei'] as const;
export type NuclearClass = (typeof NUCLEAR_CLASSES)[number];

/** One stored frame of a nuclear-activity pair. */
export interface NuclearImage {
  id: string;
  ext: string;
  bytes: number;
}

/** A CNAV pair: the nuclei at max-left and max-right; `result` = last analysis (% per class). */
export interface NuclearPair {
  id: string;
  left: NuclearImage;
  right: NuclearImage;
  createdAt: string;
  result: Record<string, number> | null;
}

/** Result of analyzing a probe's nuclear pairs: a run-level % + per-pair %. */
export interface NuclearAnalyzeResponse {
  result: Record<string, number>;
  pairs: { id: string; result: Record<string, number> }[];
}

/** One repeatable {year, area, severity} row (operations / injuries / diseases). */
export interface QAreaEntry {
  /** Year of the event (null = unspecified). */
  year: number | null;
  /** Stable area key (see questionnaire.constants); maps to a diagnosis condition in Phase 2. */
  area: string;
  severity: QSeverity;
}

/** A complaint row (no year). */
export interface QComplaintEntry {
  area: string;
  severity: QSeverity;
}

/** A bad-habit row. */
export interface QBadHabitEntry {
  type: QHabit;
  frequency: QFrequency;
}

/**
 * Per-probe structured patient questionnaire (replaces the old free-text form).
 * Repeatable sections are arrays; single-choice answers live in `single` keyed by
 * a stable item key with a constrained value (see questionnaire.constants).
 * `consent` (GDPR) must be true to save. Wired into diagnosis scoring in Phase 2.
 */
export interface Questionnaire {
  sex: QSex;
  /** Patient age in years (0–120); null/absent until filled. */
  age?: number | null;
  operations: QAreaEntry[];
  injuries: QAreaEntry[];
  pastDiseases: QAreaEntry[];
  chronicDiseases: QAreaEntry[];
  complaints: QComplaintEntry[];
  badHabits: QBadHabitEntry[];
  /** Quality-of-pregnancy levels (female/other), one per pregnancy. */
  qualityOfPregnancy: QTriage[];
  /** Single-choice answers keyed by item key → constrained value (triage/yesno/number/cyclicity). */
  single: Record<string, string>;
  /** Free-text notes the responder can add to the questionnaire; empty/absent until filled. */
  notes?: string;
  consent: boolean;
  updatedAt?: string;
}

/** A new image to upload, tagged with its magnification group and (admin) verdict. */
export interface ImageUpload {
  file: File;
  magnification: Magnification;
  acceptable: boolean | null;
}

export interface AlbumListResponse {
  tests: AlbumTest[];
}

export interface AlbumTestResponse {
  test: AlbumTest;
}

/** Result of saving the diagnosis equalizer: whether it taught the model, and how much. */
export interface DiagnosesResponse {
  test: AlbumTest;
  /** True if the probe was verified good and the model was taught. */
  verified: boolean;
  /** Number of weighted example-copies taught to the diagnosis model. */
  taught: number;
}

/** A user as managed in the admin panel (no password). */
export interface AdminUser {
  username: string;
  role: Role;
  credits: number;
}

export interface UsersListResponse {
  users: AdminUser[];
}

export interface UserResponse {
  user: AdminUser;
}

// --- Communication (admin ↔ user chat + diagnosis-permission requests) ---

export type MessageKind = 'text' | 'request';
export type RequestStatus = 'pending' | 'approved' | 'denied';

/** One message in a conversation (the conversation key is the non-admin `user`). */
export interface ChatMessage {
  id: string;
  user: string;
  sender: string;
  senderRole: Role;
  body: string;
  kind: MessageKind;
  attachmentExt: string | null;
  testId: string | null;
  testTitle: string | null;
  requestStatus: RequestStatus | null;
  createdAt: string;
  resolvedAt: string | null;
}

/** Admin overview: one row per user who has any messages. */
export interface ConversationSummary {
  user: string;
  lastBody: string;
  lastAt: string;
  count: number;
  pendingRequests: number;
}

export interface MessagesResponse {
  messages: ChatMessage[];
}

export interface ConversationsResponse {
  conversations: ConversationSummary[];
}

export interface MessageResponse {
  message: ChatMessage;
}
