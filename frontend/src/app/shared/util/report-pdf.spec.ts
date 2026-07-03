import { downloadReportPdf } from './report-pdf';
import type { AiObservations, ProbeReport } from '../../core/http/api.types';

const downloadSpy = vi.fn();
const createPdfSpy = vi.fn(() => ({ download: downloadSpy }));

// Match the real CJS shapes: both modules expose their value as `default`.
vi.mock('pdfmake/build/pdfmake', () => ({ default: { createPdf: createPdfSpy, addVirtualFileSystem: vi.fn() } }));
vi.mock('pdfmake/build/vfs_fonts', () => ({ default: { 'Roboto-Regular.ttf': '' } }));

const t = (k: string): string => k;
const cond = (c: string): string => c;

describe('downloadReportPdf', () => {
  it('builds + downloads a PDF including the biophysical section', async () => {
    const report: ProbeReport = {
      patientName: 'Ann Lee',
      sex: 'female',
      age: 30,
      diseases: [{ condition: 'Liver diseases', percent: 40 }],
      nucleiActivePercent: 55,
      biologicalAge: 36,
      notes: 'x',
    };
    await downloadReportPdf(report, t, cond);
    expect(createPdfSpy).toHaveBeenCalledTimes(1);
    expect(downloadSpy).toHaveBeenCalledWith(expect.stringContaining('report-Ann_Lee'));
  });

  it('omits the biophysical section and handles empty name/diseases/notes', async () => {
    const report: ProbeReport = { patientName: '', sex: null, age: null, diseases: [], nucleiActivePercent: null, biologicalAge: null, notes: '' };
    await downloadReportPdf(report, t, cond);
    expect(createPdfSpy).toHaveBeenCalledTimes(2);
    expect(downloadSpy).toHaveBeenCalledWith(expect.stringContaining('report-report'));
  });

  it('includes the AI Observations section when passed separately (available + unavailable sections, and a missing synthesis)', async () => {
    const report: ProbeReport = {
      patientName: 'Ann Lee',
      sex: 'female',
      age: 30,
      diseases: [],
      nucleiActivePercent: null,
      biologicalAge: null,
      notes: '',
    };
    const aiObservations: AiObservations = {
      cytology: {
        summary: 'Cytology note.',
        available: true,
        images: [{ imageId: 'img1', magnification: '200x', findings: [{ name: 'Oval nuclear form', percent: 80 }] }],
      },
      nuclear: { summary: '', available: false },
      ph: { summary: 'pH note.', available: true },
      questionnaire: { summary: '', available: false },
      synthesis: '',
      caveat: 'Not a diagnosis.',
      generatedAt: '2026-06-26T00:00:00.000Z',
    };
    await downloadReportPdf(report, t, cond, aiObservations);
    const [docDefinition] = createPdfSpy.mock.calls.at(-1) as unknown as [{ content: { text?: string }[] }];
    const text = docDefinition.content.map((c) => c.text).join('\n');
    expect(text).toContain('Cytology note.');
    expect(text).toContain('200x: Oval nuclear form 80%');
    expect(text).toContain('ai.unavailable'); // unavailable section + empty synthesis both fall back to this key
    expect(text).toContain('Not a diagnosis.');
  });

  it('omits the AI Observations section when aiObservations is null (default)', async () => {
    const report: ProbeReport = { patientName: 'Ann Lee', sex: null, age: null, diseases: [], nucleiActivePercent: null, biologicalAge: null, notes: '' };
    await downloadReportPdf(report, t, cond);
    const [docDefinition] = createPdfSpy.mock.calls.at(-1) as unknown as [{ content: { text?: string }[] }];
    const text = docDefinition.content.map((c) => c.text).join('\n');
    expect(text).not.toContain('ai.title');
  });
});
