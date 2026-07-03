import { z } from 'zod';

/**
 * One data domain's plain-language interpretation. `available` is false when
 * there was no input to interpret, or the underlying LLM call failed — in
 * either case `summary` is empty and the UI/PDF should say so rather than
 * showing a blank section.
 */
export interface SectionObservation {
  summary: string;
  available: boolean;
}

/** Media types the vision calls accept — mirrors upload.ts's ALLOWED_MIME. */
export type ObservationMediaType = 'image/png' | 'image/jpeg' | 'image/webp';

/** One admin-defined cytomorphology reference ("etalon") parameter, as image bytes for a vision call. */
export interface CytologyParamImage {
  name: string;
  /** Optional free-text criteria/characteristics beyond the name — extra context for the vision comparison. */
  description: string;
  imageBase64: string;
  mediaType: ObservationMediaType;
}

/** One of the probe's own images, as bytes for a vision call. */
export interface CytologyProbeImage {
  id: string;
  magnification: string;
  imageBase64: string;
  mediaType: ObservationMediaType;
}

/** Everything the vision-based cytology agent needs: the etalons plus the probe's images to compare against them. */
export interface CytologyInput {
  params: CytologyParamImage[];
  probeImages: CytologyProbeImage[];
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
 * The cytology section's result: unlike the other sections this is a vision
 * comparison against admin-defined etalons, not a text summary of pre-computed
 * numbers — so it carries a structured per-image breakdown alongside its summary.
 */
export interface CytologyObservation {
  available: boolean;
  summary: string;
  images: CytologyImageResult[];
}

/** The questionnaire fields relevant to the observation agents (never `notes`). */
export interface ObservationQuestionnaire {
  sex: 'male' | 'female' | 'other' | null;
  age: number | null;
  operations: { area: string; severity: string }[];
  injuries: { area: string; severity: string }[];
  pastDiseases: { area: string; severity: string }[];
  chronicDiseases: { area: string; severity: string }[];
  complaints: { area: string; severity: string }[];
  badHabits: { type: string; frequency: string }[];
  single: Record<string, string>;
}

/**
 * Everything the observation agents may read. Nuclear/pH/questionnaire are
 * already-computed numbers (the local classifiers/questionnaire never re-derived
 * from raw images here); cytology is the one vision-based exception — see
 * docs/ARCHITECTURE.md §4E.
 */
export interface ObservationInput {
  cytology: CytologyInput | null;
  nucleiActivePercent: number | null;
  biologicalAge: number | null;
  phValue: number | null;
  questionnaire: ObservationQuestionnaire | null;
}

/** The four per-domain notes plus the synthesized narrative and its caveat. */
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
 * Turns a probe's images (compared against admin-defined cytomorphology etalons),
 * already-computed nuclear %/biological age, the patient's pH value, and the
 * questionnaire into a short, non-diagnostic narrative — independent section
 * calls, then 1 synthesis call. Never receives `AlbumTest.notes` (see
 * ARCHITECTURE.md §4E).
 */
export interface AiObservationService {
  /** False when no Anthropic API key is configured; routes must check this first. */
  readonly available: boolean;
  generate(input: ObservationInput): Promise<AiObservations>;
}

/** Validates one section agent's structured JSON response. */
export const SectionOutputSchema = z.object({ summary: z.string().max(1500) });

/** Validates the vision-based cytology agent's structured JSON response. */
export const CytologyOutputSchema = z.object({
  summary: z.string().max(1500),
  images: z
    .array(
      z.object({
        imageId: z.string(),
        magnification: z.string(),
        findings: z.array(z.object({ name: z.string(), percent: z.number().min(0).max(100) })).max(50),
      }),
    )
    .max(50),
});

/** Validates the synthesis call's structured JSON response. */
export const SynthesisOutputSchema = z.object({ summary: z.string().max(3000), caveat: z.string().max(800) });
