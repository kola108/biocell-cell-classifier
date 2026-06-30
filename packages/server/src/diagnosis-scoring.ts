import type { Questionnaire } from './album-service.js';
import { AREA_TO_CONDITION, type PhysiologyEdge } from './physiology.js';

/** Reported-area severity → per-entry boost. */
const SEVERITY_WEIGHT: Readonly<Record<string, number>> = { light: 0.1, medium: 0.2, hard: 0.35 };
/** Cap on the total questionnaire boost for any one condition (keeps it the weakest signal). */
const QUEST_CAP = 0.5;

/**
 * Per-condition boost from the patient questionnaire: each reported area
 * (operations / injuries / past & chronic diseases / complaints) that maps to a
 * condition adds a severity-scaled amount, capped at QUEST_CAP. Empty/absent
 * questionnaire → no boost (it can be filled in later).
 */
export function questionnaireBoosts(q: Questionnaire | null): Record<string, number> {
  const out: Record<string, number> = {};
  if (!q) return out;
  const sections = [q.operations, q.injuries, q.pastDiseases, q.chronicDiseases, q.complaints];
  for (const section of sections) {
    for (const entry of section ?? []) {
      const condition = AREA_TO_CONDITION[entry.area];
      if (!condition) continue;
      out[condition] = Math.min(QUEST_CAP, (out[condition] ?? 0) + (SEVERITY_WEIGHT[entry.severity] ?? 0));
    }
  }
  return out;
}

/**
 * Combine the three signals into final per-condition scores (0..1), priority
 * image > physiology > questionnaire:
 *
 *   final(B) = clamp01( image(B) + physiology(B) + questionnaire(B) )
 *
 * - **image** is the base (the primary signal).
 * - **physiology** (strong): B is raised by its single strongest driver,
 *   `max over edges A→B of image(A) × weight`, so a dominant image finding pulls
 *   up the systems that depend on it.
 * - **questionnaire** (medium): the capped reported-area boost.
 */
export function combineScores(
  image: Record<string, number>,
  edges: readonly PhysiologyEdge[],
  questBoosts: Record<string, number>,
): Record<string, number> {
  const physBoost: Record<string, number> = {};
  for (const e of edges) {
    const contribution = (image[e.from] ?? 0) * e.weight;
    if (contribution > (physBoost[e.to] ?? 0)) physBoost[e.to] = contribution;
  }
  const out: Record<string, number> = {};
  for (const c of new Set<string>([...Object.keys(image), ...Object.keys(physBoost), ...Object.keys(questBoosts)])) {
    out[c] = Math.max(0, Math.min(1, (image[c] ?? 0) + (physBoost[c] ?? 0) + (questBoosts[c] ?? 0)));
  }
  return out;
}
