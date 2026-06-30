import type { Prediction } from '@biocell/ml-core';

export type { Prediction };

/**
 * The capabilities the HTTP layer needs from the ML side. Defined as an
 * interface so routes can be tested with a fake (no MobileNet/network) and so
 * the API stays decoupled from ml-core internals.
 */
export interface MlService {
  /** True once a model with at least one class is ready to predict. */
  readonly modelLoaded: boolean;
  getClasses(): string[];
  getExampleCounts(): Record<string, number>;
  /** Teach one labeled example; returns the new count for that label. */
  teach(image: Buffer, label: string, ext: string): Promise<{ label: string; exampleCount: number }>;
  predict(image: Buffer): Promise<Prediction>;
  /** Persist the current model(s) to disk. */
  save(): Promise<{ path: string }>;
  /** Reload the model from disk. */
  load(): Promise<{ classes: string[] }>;

  // --- Phase 2: diagnosis (separate classifier over the diagnostic conditions) ---
  /** True once the diagnosis model has at least one condition. */
  readonly diagnosisLoaded: boolean;
  getDiagnosisClasses(): string[];
  /** Teach one image as a diagnostic condition. */
  teachDiagnosis(image: Buffer, condition: string, ext: string): Promise<{ condition: string; exampleCount: number }>;
  /** Teach one image under several conditions at once (embedded once), each `count` times. */
  teachDiagnosisBatch(image: Buffer, ext: string, entries: { label: string; count: number }[]): Promise<void>;
  /** Score one image against the diagnostic conditions. */
  diagnose(image: Buffer): Promise<Prediction>;

  // --- Phase 3: nuclear activity (active vs passive) ---
  /** True once the nuclear model has at least one class. */
  readonly nuclearLoaded: boolean;
  getNuclearClasses(): string[];
  /** Teach one nuclear frame under the active/passive classes (embedded once), weighted. */
  teachNuclearBatch(image: Buffer, ext: string, entries: { label: string; count: number }[]): Promise<void>;
  /** Score one nuclear frame as active vs passive. */
  analyzeNuclear(image: Buffer): Promise<Prediction>;
}
