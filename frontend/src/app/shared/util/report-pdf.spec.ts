import { downloadReportPdf } from './report-pdf';
import type { ProbeReport } from '../../core/http/api.types';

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
});
