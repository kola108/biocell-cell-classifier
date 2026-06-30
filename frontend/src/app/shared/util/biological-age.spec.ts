import { biologicalAgeFromActivity, MAX_BIOLOGICAL_AGE, PEAK_BIOLOGICAL_AGE } from './biological-age';

describe('biologicalAgeFromActivity', () => {
  it('clamps activity at/above the peak to the youngest (peak) age', () => {
    expect(biologicalAgeFromActivity(0.76)).toBe(PEAK_BIOLOGICAL_AGE);
    expect(biologicalAgeFromActivity(0.9)).toBe(PEAK_BIOLOGICAL_AGE);
    expect(biologicalAgeFromActivity(1)).toBe(PEAK_BIOLOGICAL_AGE);
  });

  it('clamps activity at/below the oldest sample to the maximum age', () => {
    expect(biologicalAgeFromActivity(0.1)).toBe(MAX_BIOLOGICAL_AGE);
    expect(biologicalAgeFromActivity(0.0)).toBe(MAX_BIOLOGICAL_AGE);
  });

  it('returns a sample age exactly at a curve knot', () => {
    expect(biologicalAgeFromActivity(0.55)).toBe(36); // [36, 55] knot
    expect(biologicalAgeFromActivity(0.28)).toBe(61); // [61, 28] knot
  });

  it('interpolates linearly between knots', () => {
    // Between [31,62] and [36,55]: 58.5% is the midpoint → age ~33-34.
    const age = biologicalAgeFromActivity(0.585);
    expect(age).toBeGreaterThanOrEqual(33);
    expect(age).toBeLessThanOrEqual(34);
  });

  it('is monotonic: lower activity → older biological age', () => {
    const at = (a: number): number => biologicalAgeFromActivity(a) ?? Number.NaN;
    expect(at(0.6)).toBeLessThan(at(0.4));
    expect(at(0.4)).toBeLessThan(at(0.2));
  });

  it('returns null for non-finite input', () => {
    expect(biologicalAgeFromActivity(Number.NaN)).toBeNull();
    expect(biologicalAgeFromActivity(Number.POSITIVE_INFINITY)).toBeNull();
  });
});
