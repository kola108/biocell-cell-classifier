/**
 * Biological-age estimation from nuclear electro-activity.
 *
 * Domain background: the share of electro-active oval cell nuclei (ПЭОЯ, %) follows
 * a population reference curve against chronological age — it climbs through childhood
 * to a peak (~76% around age 21) and then declines steadily with age. CNAV measures
 * that share for a probe ("Active nuclei" fraction); reading the measured value back
 * onto the curve's **descending (aging) branch** gives an estimated biological age:
 * the age at which the population average activity equals the measurement.
 *
 * This is an estimate from a reference curve — never a clinical/diagnostic result
 * (see CLAUDE.md §0). The curve below is digitised from the reference graph.
 */

/**
 * Descending branch of the reference curve: `[age, ПЭОЯ %]` from the peak to the
 * oldest sample, strictly decreasing in %, so it inverts unambiguously.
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

/** Youngest biological age the curve can report (its peak). */
export const PEAK_BIOLOGICAL_AGE = PEAK[0];
/** Oldest biological age the curve can report. */
export const MAX_BIOLOGICAL_AGE = OLDEST[0];

/**
 * Estimate biological age (whole years) from the measured fraction of electro-active
 * nuclei (`activeFraction`, 0..1 — e.g. the CNAV "Active nuclei" share). Inverts the
 * reference curve's aging branch by linear interpolation. Activity at/above the peak
 * clamps to the peak age (youngest); activity at/below the oldest sample clamps to the
 * oldest age. Returns `null` for a non-finite input.
 */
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
