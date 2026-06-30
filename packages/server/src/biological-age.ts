/**
 * Biological-age estimation from nuclear electro-activity (server copy of the
 * frontend reference curve — keep the two in sync). The share of electro-active
 * oval cell nuclei (ПЭОЯ, %) maps onto a population reference curve; reading a
 * measurement back onto the descending (aging) branch gives an estimated age.
 * An estimate from a reference curve — never a clinical/diagnostic result.
 */
const REFERENCE_CURVE: readonly (readonly [age: number, pct: number])[] = [
  [21, 76],
  [26, 71],
  [31, 62],
  [36, 55],
  [41, 49],
  [46, 43],
  [51, 38],
  [56, 33],
  [61, 28],
  [66, 25],
  [71, 22],
  [76, 18],
  [81, 16],
  [86, 14],
  [91, 12],
  [96, 10],
];
const PEAK = REFERENCE_CURVE[0]!;
const OLDEST = REFERENCE_CURVE[REFERENCE_CURVE.length - 1]!;

/** Estimate biological age (whole years) from the electro-active nuclei fraction (0..1). */
export function biologicalAgeFromActivity(activeFraction: number): number | null {
  if (!Number.isFinite(activeFraction)) return null;
  const pct = activeFraction * 100;
  if (pct >= PEAK[1]) return PEAK[0];
  if (pct <= OLDEST[1]) return OLDEST[0];
  for (let i = 0; i < REFERENCE_CURVE.length - 1; i++) {
    const [a1, p1] = REFERENCE_CURVE[i]!;
    const [a2, p2] = REFERENCE_CURVE[i + 1]!;
    if (pct <= p1 && pct >= p2) {
      const t = (p1 - pct) / (p1 - p2);
      return Math.round(a1 + t * (a2 - a1));
    }
  }
  return OLDEST[0];
}
