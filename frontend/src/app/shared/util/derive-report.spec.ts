import { deriveReport, averageActiveFraction, canGenerateReport } from './derive-report';
import type { AlbumTest, ProbeReport } from '../../core/http/api.types';

function test(over: Partial<AlbumTest> = {}): AlbumTest {
  return {
    id: 't1',
    owner: 'u',
    title: 'Ivan Petrov',
    description: '',
    system: 'General',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    images: [],
    diagnosisAllowed: false,
    diagnoses: {},
    ...over,
  };
}

const pair = (active: number | null): AlbumTest['nuclearPairs'] extends (infer T)[] ? T : never =>
  ({ id: 'p', leftUrl: '', rightUrl: '', result: active === null ? null : { 'Active nuclei': active, 'Passive nuclei': 1 - active } }) as never;

describe('deriveReport', () => {
  it('derives name from title, age from the questionnaire', () => {
    const r = deriveReport(test({ questionnaire: { sex: 'male', age: 42 } as never }));
    expect(r.patientName).toBe('Ivan Petrov');
    expect(r.sex).toBe('male');
    expect(r.age).toBe(42);
    expect(r.nucleiActivePercent).toBeNull();
    expect(r.biologicalAge).toBeNull();
  });

  it('shows diseases > 0% sorted desc, excludes Healthy and zeros', () => {
    const r = deriveReport(
      test({ diagnoses: { 'Respiratory system diseases': 0.3, 'Liver diseases': 0.5, Healthy: 0.9, 'Pancreatic diseases': 0 } }),
    );
    expect(r.diseases).toEqual([
      { condition: 'Liver diseases', percent: 50 },
      { condition: 'Respiratory system diseases', percent: 30 },
    ]);
  });

  it('averages Active% across analyzed pairs and derives biological age', () => {
    const r = deriveReport(test({ nuclearPairs: [pair(0.6), pair(0.4), pair(null)] }));
    expect(r.nucleiActivePercent).toBe(50); // (0.6 + 0.4) / 2 = 0.5
    expect(typeof r.biologicalAge).toBe('number');
  });

  it('age is null when the questionnaire exists but has no age', () => {
    expect(deriveReport(test({ questionnaire: { sex: 'male', age: null } as never })).age).toBeNull();
  });

  it('returns the saved report as-is (admin overrides win)', () => {
    const saved: ProbeReport = { patientName: 'Override', sex: 'female', age: 99, diseases: [], nucleiActivePercent: null, biologicalAge: null, notes: 'x' };
    expect(deriveReport(test({ report: saved }))).toBe(saved);
  });

  it('averageActiveFraction is null with no analyzed pairs; canGenerateReport needs age', () => {
    expect(averageActiveFraction(test())).toBeNull();
    expect(canGenerateReport(test())).toBe(false);
    expect(canGenerateReport(test({ questionnaire: { sex: 'other', age: 30 } as never }))).toBe(true);
  });
});
