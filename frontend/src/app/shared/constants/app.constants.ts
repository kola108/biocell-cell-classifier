/**
 * App-wide constants and small shared union types. Anything reused across
 * components — or any "magic" value/union that would otherwise be inlined in a
 * component .ts — lives here, not in the component.
 */
import type { Magnification } from '../../core/http/api.types';

/** Main navigation tabs. */
export const TABS = ['album', 'communication', 'statistics', 'learning', 'credits', 'physiology', 'cytomorphology'] as const;
export type Tab = (typeof TABS)[number];

/** A probe/image verdict derived from its images. */
export type Verdict = 'good' | 'bad' | 'unmarked';

/** Magnification groups shown in the probe editor (order = display order). */
export const MAGNIFICATION_GROUPS: { mag: Magnification; label: string }[] = [
  { mag: '200x', label: '200X' },
  { mag: '400x', label: '400X' },
];

/** Credits a non-admin user spends per diagnosis. Must match the server's DIAGNOSE_COST. */
export const DIAGNOSE_COST = 100;

/** Credits a non-admin user spends per nuclear-activity analysis run. Matches the server. */
export const NUCLEAR_COST = 10;

/** How often the Communication tab polls for new messages (ms). */
export const COMMUNICATION_POLL_MS = 5000;

/**
 * Failsafe: how long the "saving + building overlay" loader may stay up before it
 * is force-cleared. The loader normally clears when the new pair is composited (or
 * on error), but this guarantees it can never hang the editor if the round-trip
 * stalls (e.g. an upload that never returns).
 */
export const NUCLEAR_MERGE_TIMEOUT_MS = 30000;
