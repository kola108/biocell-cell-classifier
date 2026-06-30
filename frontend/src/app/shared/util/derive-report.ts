import type { AlbumTest, ProbeReport } from '../../core/http/api.types';
import { biologicalAgeFromActivity } from './biological-age';

/** "Healthy" is never shown in the report's disease section (per spec). */
const HIDDEN_CONDITION = 'Healthy';

/**
 * Average "Active nuclei" fraction (0..1) across the probe's analyzed pairs, or
 * null if none have been analyzed yet.
 */
export function averageActiveFraction(test: AlbumTest): number | null {
  const results = (test.nuclearPairs ?? []).map((p) => p.result?.['Active nuclei']).filter((v): v is number => typeof v === 'number');
  if (results.length === 0) return null;
  return results.reduce((a, b) => a + b, 0) / results.length;
}

/**
 * Build the report's default values from a probe: name = title, age from the
 * questionnaire, diseases from hand-set diagnoses (> 0%, excluding "Healthy",
 * highest first), electro-active nuclei % from the nuclear analysis (+ the
 * biological age it implies), and the specialist notes. If the probe already has
 * a saved report, that is returned as-is (admin overrides win).
 */
export function deriveReport(test: AlbumTest): ProbeReport {
  if (test.report) return test.report;

  const diseases = Object.entries(test.diagnoses ?? {})
    .map(([condition, fit]) => ({ condition, percent: Math.round(fit * 100) }))
    .filter((d) => d.percent > 0 && d.condition !== HIDDEN_CONDITION)
    .sort((a, b) => b.percent - a.percent);

  const activeFraction = averageActiveFraction(test);
  const nucleiActivePercent = activeFraction === null ? null : Math.round(activeFraction * 100);
  const biologicalAge = activeFraction === null ? null : biologicalAgeFromActivity(activeFraction);

  return {
    patientName: test.title,
    sex: test.questionnaire?.sex ?? null,
    age: test.questionnaire?.age ?? null,
    diseases,
    nucleiActivePercent,
    biologicalAge,
    notes: test.notes ?? '',
  };
}

/** Whether the report can be generated: the questionnaire age must be filled. */
export function canGenerateReport(test: AlbumTest): boolean {
  return typeof test.questionnaire?.age === 'number';
}
