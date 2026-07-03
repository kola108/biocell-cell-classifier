import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { AiObservations, ProbeReport } from '../../core/http/api.types';

/** Minimal surface of the pdfmake browser build we use (its own typings aren't ESM-friendly). */
interface PdfMakeStatic {
  addVirtualFileSystem(vfs: Record<string, string>): void;
  createPdf(def: TDocumentDefinitions): { download(filename?: string): void };
}

type Translate = (key: string, params?: Record<string, string | number>) => string;

/**
 * Build + download the probe report as a PDF, lazy-loading pdfmake so it stays
 * out of the initial bundle. `aiObservations` (§4E) lives on `AlbumTest`, not
 * `ProbeReport`, so the caller passes it separately (null if never generated).
 */
export async function downloadReportPdf(
  report: ProbeReport,
  t: Translate,
  conditionLabel: (condition: string) => string,
  aiObservations: AiObservations | null = null,
): Promise<void> {
  const [pdfMakeMod, vfsMod] = await Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/vfs_fonts')]);
  // Both pdfmake build files are CJS (`module.exports = …`); the bundler exposes each as `default`.
  // pdfmake/build/pdfmake → the pdfMake object; pdfmake/build/vfs_fonts → the font vfs map itself.
  const pdfMake = (pdfMakeMod as unknown as { default: PdfMakeStatic }).default;
  // pdfmake 0.3 registers fonts via addVirtualFileSystem (setting `.vfs` is a no-op);
  // the default Roboto → *.ttf mapping is built in, so we only register the vfs.
  pdfMake.addVirtualFileSystem((vfsMod as unknown as { default: Record<string, string> }).default);

  const dash = '—';
  const content: Content[] = [
    { text: t('report.title'), style: 'h1' },

    { text: t('report.section.general'), style: 'h2' },
    { text: `${t('report.patientName')}: ${report.patientName || dash}` },
    { text: `${t('q.sex')}: ${report.sex ? t('q.sex.' + report.sex) : dash}` },
    { text: `${t('report.age')}: ${report.age ?? dash}` },

    { text: t('report.section.diseases'), style: 'h2' },
    report.diseases.length > 0
      ? { ul: report.diseases.map((d) => `${conditionLabel(d.condition)} — ${d.percent}%`) }
      : { text: t('report.noDiseases'), italics: true },
  ];

  if (report.nucleiActivePercent !== null) {
    content.push(
      { text: t('report.section.biophysical'), style: 'h2' },
      { text: `${t('report.nucleiActive')}: ${report.nucleiActivePercent}%` },
      { text: `${t('report.biologicalAge')}: ${report.biologicalAge ?? dash}` },
    );
  }

  content.push({ text: t('report.section.notes'), style: 'h2' }, { text: report.notes || dash, italics: !report.notes });

  if (aiObservations) {
    const ai = aiObservations;
    content.push({ text: t('ai.title'), style: 'h2' });
    content.push({ text: `${t('ai.section.cytology')}: ${ai.cytology.available ? ai.cytology.summary : t('ai.unavailable')}` });
    for (const image of ai.cytology.images) {
      content.push({
        text: `${image.magnification}: ${image.findings.map((f) => `${f.name} ${f.percent}%`).join(', ')}`,
        margin: [12, 0, 0, 0],
      });
    }
    const sections: [string, { summary: string; available: boolean }][] = [
      ['ai.section.nuclear', ai.nuclear],
      ['ai.section.ph', ai.ph],
      ['ai.section.questionnaire', ai.questionnaire],
    ];
    for (const [labelKey, section] of sections) {
      content.push({ text: `${t(labelKey)}: ${section.available ? section.summary : t('ai.unavailable')}` });
    }
    content.push({ text: `${t('ai.section.synthesis')}: ${ai.synthesis || t('ai.unavailable')}` }, { text: ai.caveat, italics: true, fontSize: 9 });
  }

  const docDefinition: TDocumentDefinitions = {
    content,
    styles: {
      h1: { fontSize: 18, bold: true, margin: [0, 0, 0, 12] },
      h2: { fontSize: 13, bold: true, margin: [0, 14, 0, 4] },
    },
    defaultStyle: { fontSize: 11, lineHeight: 1.3 },
    info: { title: `${t('report.title')} — ${report.patientName}` },
  };

  const safeName = (report.patientName || 'report').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 60);
  pdfMake.createPdf(docDefinition).download(`report-${safeName}.pdf`);
}
