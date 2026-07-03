import Anthropic from '@anthropic-ai/sdk';
import { logger } from './logger.js';
import {
  CytologyOutputSchema,
  SectionOutputSchema,
  SynthesisOutputSchema,
  type AiObservationService,
  type AiObservations,
  type CytologyInput,
  type CytologyObservation,
  type ObservationInput,
  type SectionObservation,
} from './ai-observation.js';

/** Appended to every agent's system prompt — the §0 "no clinical claims" rule, for this feature. */
const CAVEAT =
  'This is a research/screening tool, not a medical diagnosis. Never state or imply a diagnosis, ' +
  'a disease name as a fact, or medical advice — describe patterns in plain, hedged language ' +
  '("may suggest", "is consistent with", "consider discussing with a specialist"). Keep it under 120 words.';

const SECTION_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: { summary: { type: 'string' } },
  required: ['summary'],
  additionalProperties: false,
};

const CYTOLOGY_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    images: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          imageId: { type: 'string' },
          magnification: { type: 'string' },
          findings: {
            type: 'array',
            items: {
              type: 'object',
              properties: { name: { type: 'string' }, percent: { type: 'number' } },
              required: ['name', 'percent'],
              additionalProperties: false,
            },
          },
        },
        required: ['imageId', 'magnification', 'findings'],
        additionalProperties: false,
      },
    },
  },
  required: ['summary', 'images'],
  additionalProperties: false,
};

const SYNTHESIS_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: { summary: { type: 'string' }, caveat: { type: 'string' } },
  required: ['summary', 'caveat'],
  additionalProperties: false,
};

/** Pulls the guaranteed-JSON text block out of a structured-output response. */
function textOf(response: { content: readonly { type: string; text?: string }[] }): string {
  for (const block of response.content) {
    if (block.type === 'text' && typeof block.text === 'string') {
      return block.text;
    }
  }
  return '{}';
}

const EMPTY_CYTOLOGY: CytologyObservation = { available: false, summary: '', images: [] };

/** No `ANTHROPIC_API_KEY` configured — routes must check `available` before calling `generate`. */
export class NullAiObservationService implements AiObservationService {
  readonly available = false;

  generate(): Promise<AiObservations> {
    return Promise.reject(new Error('AI observations are not configured on this server.'));
  }
}

export interface ClaudeObservationServiceOptions {
  apiKey: string;
  agentModel: string;
  synthesisModel: string;
}

type OtherSections = Record<'nuclear' | 'ph' | 'questionnaire', SectionObservation>;

/**
 * Runs independent section agents in parallel — a vision-based cytology agent
 * (compares the probe's images against admin-defined etalon parameters) plus
 * text agents for nuclear/CNAV, pH, and the questionnaire — then a synthesis
 * call combines them into one narrative. Never receives `AlbumTest.notes` (see
 * docs/ARCHITECTURE.md §4E).
 */
export class ClaudeObservationService implements AiObservationService {
  readonly available = true;
  private readonly client: Anthropic;
  private readonly agentModel: string;
  private readonly synthesisModel: string;

  constructor(opts: ClaudeObservationServiceOptions) {
    this.client = new Anthropic({ apiKey: opts.apiKey });
    this.agentModel = opts.agentModel;
    this.synthesisModel = opts.synthesisModel;
  }

  async generate(input: ObservationInput): Promise<AiObservations> {
    const [cytology, nuclear, ph, questionnaire] = await Promise.all([
      this.runCytology(input.cytology),
      this.runSection('nuclear', this.nuclearPrompt(input)),
      this.runSection('ph', this.phPrompt(input)),
      this.runSection('questionnaire', this.questionnairePrompt(input)),
    ]);
    const { summary, caveat } = await this.runSynthesis(cytology, { nuclear, ph, questionnaire });
    return { cytology, nuclear, ph, questionnaire, synthesis: summary, caveat, generatedAt: new Date().toISOString() };
  }

  /**
   * Vision comparison of the probe's images against admin-defined etalon
   * parameters — one findings list per probe image. Never throws; failures
   * (or no etalons/no images defined yet) degrade to `available: false`.
   */
  private async runCytology(input: CytologyInput | null): Promise<CytologyObservation> {
    if (!input || input.params.length === 0 || input.probeImages.length === 0) {
      return EMPTY_CYTOLOGY;
    }
    try {
      const content: Anthropic.Messages.ContentBlockParam[] = [
        {
          type: 'text',
          text: 'Reference cytomorphology parameters (etalons) — each named example below shows what that parameter looks like:',
        },
      ];
      for (const p of input.params) {
        const label = p.description ? `Parameter "${p.name}" (${p.description}):` : `Parameter "${p.name}":`;
        content.push({ type: 'text', text: label });
        content.push({ type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.imageBase64 } });
      }
      content.push({ type: 'text', text: 'Now here are the probe images to analyze:' });
      for (const img of input.probeImages) {
        content.push({ type: 'text', text: `Probe image id="${img.id}" magnification="${img.magnification}":` });
        content.push({ type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.imageBase64 } });
      }
      content.push({
        type: 'text',
        text:
          'For each probe image, estimate the percentage of cells/structures that match each named reference ' +
          'parameter above (percentages need not sum to 100 — categories may overlap or leave a residue). Return one ' +
          'entry per probe image (repeat its exact id and magnification) with a findings list of {name, percent} ' +
          'covering every parameter defined above, plus one short overall plain-language summary across all images.',
      });
      const response = await this.client.messages.create({
        model: this.agentModel,
        max_tokens: 1500,
        system: `You are a cytology assistant comparing probe cell images against admin-defined reference (etalon) parameters for a non-diagnostic screening tool. ${CAVEAT}`,
        messages: [{ role: 'user', content }],
        output_config: { format: { type: 'json_schema', schema: CYTOLOGY_SCHEMA } },
      });
      const parsed = CytologyOutputSchema.safeParse(JSON.parse(textOf(response)));
      if (!parsed.success) {
        logger.error('AI observation cytology returned invalid JSON');
        return EMPTY_CYTOLOGY;
      }
      return { available: true, summary: parsed.data.summary, images: parsed.data.images };
    } catch (err) {
      logger.error('AI observation cytology failed', { error: err instanceof Error ? err.message : String(err) });
      return EMPTY_CYTOLOGY;
    }
  }

  /** One data domain → one short interpretation. Never throws — failures degrade to `available: false`. */
  private async runSection(name: string, prompt: string | null): Promise<SectionObservation> {
    if (prompt === null) {
      return { summary: '', available: false };
    }
    try {
      const response = await this.client.messages.create({
        model: this.agentModel,
        max_tokens: 400,
        system: `You are summarizing one data point from a non-diagnostic cell-screening probe for a plain-language observation report. ${CAVEAT}`,
        messages: [{ role: 'user', content: prompt }],
        output_config: { format: { type: 'json_schema', schema: SECTION_SCHEMA } },
      });
      const parsed = SectionOutputSchema.safeParse(JSON.parse(textOf(response)));
      if (!parsed.success) {
        logger.error('AI observation section returned invalid JSON', { name });
        return { summary: '', available: false };
      }
      return { summary: parsed.data.summary, available: true };
    } catch (err) {
      logger.error('AI observation section failed', { name, error: err instanceof Error ? err.message : String(err) });
      return { summary: '', available: false };
    }
  }

  /** Combine whatever sections succeeded into one narrative. Never throws. */
  private async runSynthesis(cytology: CytologyObservation, others: OtherSections): Promise<{ summary: string; caveat: string }> {
    const lines: string[] = [];
    if (cytology.available) {
      const perImage = cytology.images
        .map((img) => `${img.magnification} image ${img.imageId}: ${img.findings.map((f) => `${f.name}=${f.percent}%`).join(', ')}`)
        .join('; ');
      lines.push(`cytology: ${cytology.summary}${perImage ? ` (${perImage})` : ''}`);
    }
    for (const [name, s] of Object.entries(others)) {
      if (s.available) lines.push(`${name}: ${s.summary}`);
    }
    if (lines.length === 0) {
      return { summary: '', caveat: CAVEAT };
    }
    try {
      const response = await this.client.messages.create({
        model: this.synthesisModel,
        max_tokens: 700,
        system: `You synthesize independent observation notes about a cell-screening probe into one coherent, plain-language summary. ${CAVEAT}`,
        messages: [{ role: 'user', content: lines.join('\n\n') }],
        output_config: { format: { type: 'json_schema', schema: SYNTHESIS_SCHEMA } },
      });
      const parsed = SynthesisOutputSchema.safeParse(JSON.parse(textOf(response)));
      if (!parsed.success) {
        logger.error('AI observation synthesis returned invalid JSON');
        return { summary: '', caveat: CAVEAT };
      }
      return parsed.data;
    } catch (err) {
      logger.error('AI observation synthesis failed', { error: err instanceof Error ? err.message : String(err) });
      return { summary: '', caveat: CAVEAT };
    }
  }

  private nuclearPrompt(input: ObservationInput): string | null {
    if (input.nucleiActivePercent === null) {
      return null;
    }
    const age = input.biologicalAge === null ? 'not available' : `${input.biologicalAge} years`;
    return `Electro-active nuclei share (cell microelectrophoresis / CNAV): ${input.nucleiActivePercent}%. Reference-curve-estimated biological age: ${age}.`;
  }

  private phPrompt(input: ObservationInput): string | null {
    if (input.phValue === null) {
      return null;
    }
    return `Patient's measured saliva pH: ${input.phValue}.`;
  }

  private questionnairePrompt(input: ObservationInput): string | null {
    const q = input.questionnaire;
    if (!q) {
      return null;
    }
    const parts: string[] = [];
    if (q.age !== null) parts.push(`age ${q.age}`);
    if (q.sex) parts.push(`sex ${q.sex}`);
    const sections: [string, { area: string; severity: string }[]][] = [
      ['operations', q.operations],
      ['injuries', q.injuries],
      ['past diseases', q.pastDiseases],
      ['chronic diseases', q.chronicDiseases],
      ['complaints', q.complaints],
    ];
    for (const [label, entries] of sections) {
      if (entries.length > 0) {
        parts.push(`${label}: ${entries.map((e) => `${e.area} (${e.severity})`).join(', ')}`);
      }
    }
    if (q.badHabits.length > 0) {
      parts.push(`habits: ${q.badHabits.map((h) => `${h.type} (${h.frequency})`).join(', ')}`);
    }
    if (parts.length === 0) {
      return null;
    }
    return `Patient-reported questionnaire: ${parts.join('; ')}.`;
  }
}
