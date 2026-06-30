import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { QuestionnaireComponent } from './questionnaire.component';
import type { Questionnaire } from '../../../core/http/api.types';

function render(initial: Questionnaire | null = null, busy = false): ComponentFixture<QuestionnaireComponent> {
  const fixture = TestBed.createComponent(QuestionnaireComponent);
  fixture.componentRef.setInput('initial', initial);
  fixture.componentRef.setInput('busy', busy);
  fixture.detectChanges();
  return fixture;
}

const emptyQ = (over: Partial<Questionnaire> = {}): Questionnaire => ({
  sex: 'female',
  operations: [],
  injuries: [],
  pastDiseases: [],
  chronicDiseases: [],
  complaints: [],
  badHabits: [],
  qualityOfPregnancy: [],
  single: {},
  consent: true,
  ...over,
});

describe('QuestionnaireComponent', () => {
  it('starts collapsed, expands, and keeps Save disabled until sex + consent are set', () => {
    const fixture = render();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.qn__body')).toBeNull();
    (el.querySelector('.qn__head') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('.qn__body')).toBeTruthy();
    expect((el.querySelector('.eq-correct') as HTMLButtonElement).disabled).toBe(true);
  });

  it('becomes valid once sex + consent are set and emits the structured payload', () => {
    const fixture = render();
    const inst = fixture.componentInstance as any;
    inst.setSex({ target: { value: 'male' } });
    inst.setConsent({ target: { checked: true } });
    expect(inst.valid()).toBe(true);

    let emitted: Questionnaire | undefined;
    fixture.componentInstance.save.subscribe((q) => (emitted = q));
    inst.emitSave();
    expect(emitted).toMatchObject({ sex: 'male', consent: true });
    expect(emitted?.operations).toEqual([]);
  });

  it('sex gates gender-specific items (female hides erection; other shows everything)', () => {
    const inst = render().componentInstance as any;
    inst.setSex({ target: { value: 'female' } });
    expect(inst.gateVisible('female')).toBe(true);
    expect(inst.gateVisible('male')).toBe(false);
    inst.setSex({ target: { value: 'other' } });
    expect(inst.gateVisible('male')).toBe(true);
    expect(inst.gateVisible('female')).toBe(true);
    inst.setSex({ target: { value: '' } }); // unknown → cleared
    expect(inst.sex()).toBeNull();
  });

  it('adds/edits/removes a repeatable area row and emits it', () => {
    const fixture = render();
    const inst = fixture.componentInstance as any;
    inst.setSex({ target: { value: 'male' } });
    inst.setConsent({ target: { checked: true } });

    inst.addRow({ key: 'operations', areas: ['liver', 'breast'] });
    inst.setRowYear('operations', 0, { target: { value: '2025' } });
    inst.setRowArea('operations', 0, { target: { value: 'breast' } });
    inst.setRowSeverity('operations', 0, { target: { value: 'hard' } });
    expect(inst.rows('operations')).toEqual([{ year: 2025, area: 'breast', severity: 'hard' }]);

    let emitted: Questionnaire | undefined;
    fixture.componentInstance.save.subscribe((q) => (emitted = q));
    inst.emitSave();
    expect(emitted?.operations).toEqual([{ year: 2025, area: 'breast', severity: 'hard' }]);

    // a blank/non-numeric year resets to null
    inst.setRowYear('operations', 0, { target: { value: '' } });
    expect(inst.rows('operations')[0].year).toBeNull();
    // a section with no areas falls back to an empty default area
    inst.addRow({ key: 'injuries', areas: [] });
    expect(inst.rows('injuries')[0].area).toBe('');

    inst.removeRow('operations', 0);
    expect(inst.rows('operations')).toEqual([]);
  });

  it('manages bad habits and complaints (complaints drop the year on emit)', () => {
    const fixture = render();
    const inst = fixture.componentInstance as any;
    inst.setSex({ target: { value: 'male' } });
    inst.setConsent({ target: { checked: true } });
    inst.addHabit();
    inst.setHabitType(0, { target: { value: 'smoking' } });
    inst.setHabitFreq(0, { target: { value: 'often' } });
    inst.addRow({ key: 'complaints', areas: ['liver'] });
    inst.setRowArea('complaints', 0, { target: { value: 'liver' } });

    let emitted: Questionnaire | undefined;
    fixture.componentInstance.save.subscribe((q) => (emitted = q));
    inst.emitSave();
    expect(emitted?.badHabits).toEqual([{ type: 'smoking', frequency: 'often' }]);
    expect(emitted?.complaints).toEqual([{ area: 'liver', severity: 'light' }]);

    inst.removeHabit(0);
    expect(inst.habitRows()).toEqual([]);
  });

  it('prunes hidden single answers and clears pregnancy quality for non-female on emit', () => {
    const fixture = render();
    const inst = fixture.componentInstance as any;
    inst.setSex({ target: { value: 'female' } });
    inst.setConsent({ target: { checked: true } });
    inst.setSingle('diuresis', { target: { value: 'normal' } });
    inst.setSingle('erection', { target: { value: 'hard' } }); // male-only → should be pruned
    inst.setSingle('custom', { target: { value: 'kept' } }); // no gate → always kept
    inst.addQop();
    inst.setQop(0, { target: { value: 'hard' } });

    let emitted: Questionnaire | undefined;
    fixture.componentInstance.save.subscribe((q) => (emitted = q));
    inst.emitSave();
    expect(emitted?.single).toEqual({ diuresis: 'normal', custom: 'kept' }); // erection pruned (hidden for female)
    expect(emitted?.qualityOfPregnancy).toEqual(['hard']);

    inst.removeQop(0);
    expect(inst.qopRows()).toEqual([]);

    // Switch to male: female-only pregnancy quality is dropped on emit.
    inst.setSex({ target: { value: 'male' } });
    inst.emitSave();
    expect(emitted?.qualityOfPregnancy).toEqual([]);
  });

  it('captures age (valid integer in range) and emits it; blank/out-of-range clears to null', () => {
    const fixture = render();
    const inst = fixture.componentInstance as any;
    inst.setSex({ target: { value: 'male' } });
    inst.setConsent({ target: { checked: true } });

    inst.setAge({ target: { value: '42' } });
    expect(inst.age()).toBe(42);
    inst.setNotes({ target: { value: '  free-text note  ' } });

    let emitted: Questionnaire | undefined;
    fixture.componentInstance.save.subscribe((q) => (emitted = q));
    inst.emitSave();
    expect(emitted?.age).toBe(42);
    expect(emitted?.notes).toBe('free-text note'); // trimmed on emit

    inst.setAge({ target: { value: '200' } }); // out of range → null
    expect(inst.age()).toBeNull();
    inst.setAge({ target: { value: '' } }); // blank → null
    expect(inst.age()).toBeNull();
  });

  it('seeds age and free notes from an existing questionnaire', () => {
    const inst = render(emptyQ({ age: 30, notes: 'prior note' })).componentInstance as any;
    expect(inst.age()).toBe(30);
    expect(inst.notes()).toBe('prior note');
  });

  it('does not emit while invalid (no sex / no consent)', () => {
    const fixture = render();
    const inst = fixture.componentInstance as any;
    let emitted: Questionnaire | undefined;
    fixture.componentInstance.save.subscribe((q) => (emitted = q));
    inst.setConsent({ target: { checked: true } }); // sex still null
    inst.emitSave();
    expect(emitted).toBeUndefined();
  });

  it('seeds from an existing questionnaire and renders rows/sections when expanded', () => {
    const q = emptyQ({
      sex: 'other',
      operations: [{ year: 2020, area: 'breast', severity: 'medium' }],
      complaints: [{ area: 'liver', severity: 'light' }],
      badHabits: [{ type: 'alcohol', frequency: 'rare' }],
      qualityOfPregnancy: ['light'],
      single: { diuresis: 'normal', erection: 'normal' },
    });
    const fixture = render(q);
    const inst = fixture.componentInstance as any;
    expect(inst.sex()).toBe('other');
    expect(inst.rows('operations')).toEqual([{ year: 2020, area: 'breast', severity: 'medium' }]);
    expect(inst.singleValue('diuresis')).toBe('normal');
    expect(inst.valid()).toBe(true);

    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('.qn__head') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelectorAll('.qn__section').length).toBeGreaterThan(0);
    expect(el.querySelectorAll('.qn__row').length).toBeGreaterThan(0);
  });

  it('reflects seeded values in the rendered <select>s (not just the model)', () => {
    const q = emptyQ({
      sex: 'female',
      operations: [{ year: null, area: 'cns', severity: 'medium' }],
      single: { diuresis: 'hard' },
    });
    const fixture = render(q);
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('.qn__head') as HTMLButtonElement).click();
    fixture.detectChanges();

    // sex select shows the seeded value, not the first option ('male')
    const sexSelect = el.querySelector('.qn__field select') as HTMLSelectElement;
    expect(sexSelect.value).toBe('female');

    // the seeded operation area ('cns') is reflected in a rendered <select>,
    // not silently dropped to the first option ('liver') — the bug this guards.
    const selectValues = Array.from(el.querySelectorAll('.qn__body select')).map((s) => (s as HTMLSelectElement).value);
    expect(selectValues).toContain('cns');
  });
});
