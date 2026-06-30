/**
 * AI classification classes. A class is the tuple
 *   `<system> · <magnification> · <Good|Bad> images`
 * e.g. `Respiratory · 400x · Bad images`.
 *
 * System and magnification are KNOWN at capture (the operator picks the system on
 * the probe; each image is uploaded into a 200X/400X group). They are not guessed
 * by the model — they SCOPE the comparison: an image is only judged good-vs-bad
 * against other images of the same system + magnification. The model only ever
 * predicts the verdict (good/bad) within that known context.
 */
export const GOOD_LABEL = 'Good images';
export const BAD_LABEL = 'Bad images';

/** Supported magnifications. */
export const MAGNIFICATIONS = ['200x', '400x'] as const;
export type Magnification = (typeof MAGNIFICATIONS)[number];

/** Supported systems/organs. Extend this list to add more (e.g. cardiac). */
export const SYSTEMS = ['General', 'Respiratory', 'Blood'] as const;
export type System = (typeof SYSTEMS)[number];
export const DEFAULT_SYSTEM: System = 'General';

/**
 * Phase 2 — diagnosis. A separate, fixed class set evaluated per-probe (over its
 * verified good images) by a SEPARATE classifier from the verification one.
 * Extend this list to add more conditions.
 */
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

/**
 * Phase 3 — Cells Nuclear Activity (CNAV). A separate two-class model scoring how
 * much a probe's nuclei are active (moving) vs passive (still), taught by an admin.
 */
export const NUCLEAR_CLASSES = ['Active nuclei', 'Passive nuclei'] as const;
export type NuclearClass = (typeof NUCLEAR_CLASSES)[number];

/** The context portion of a class label: `<system> · <magnification> · `. */
export const contextPrefix = (system: string, magnification: Magnification): string => `${system} · ${magnification} · `;

/** Full class label for a (system, magnification, verdict). */
export const labelFor = (system: string, magnification: Magnification, acceptable: boolean): string =>
  `${contextPrefix(system, magnification)}${acceptable ? GOOD_LABEL : BAD_LABEL}`;
