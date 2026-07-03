import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { ReportComponent } from './report.component';
import type { ProbeReport } from '../../../core/http/api.types';

const REPORT: ProbeReport = {
  patientName: 'Ivan Petrov',
  sex: 'male',
  age: 42,
  diseases: [{ condition: 'Liver diseases', percent: 50 }],
  nucleiActivePercent: 55,
  biologicalAge: 36,
  notes: 'Follow up.',
};

function render(canEdit: boolean): { fixture: ComponentFixture<ReportComponent>; inst: any; el: HTMLElement } {
  const fixture = TestBed.createComponent(ReportComponent);
  fixture.componentRef.setInput('report', REPORT);
  fixture.componentRef.setInput('canEdit', canEdit);
  fixture.detectChanges();
  return { fixture, inst: fixture.componentInstance as any, el: fixture.nativeElement as HTMLElement };
}

describe('ReportComponent', () => {
  it('read-only: shows derived values, no inputs', () => {
    const { el } = render(false);
    expect(el.textContent).toContain('Ivan Petrov');
    expect(el.textContent).toContain('50%');
    expect(el.querySelectorAll('input').length).toBe(0);
  });

  it('admin: edits fields and emits the assembled report on save', () => {
    const { fixture, inst } = render(true);
    let saved: ProbeReport | undefined;
    inst.save.subscribe((r: ProbeReport) => (saved = r));

    inst.onName({ target: { value: 'New Name' } });
    inst.onAge({ target: { value: '50' } });
    inst.onNuclei({ target: { value: '60' } });
    inst.onBioAge({ target: { value: '33' } });
    inst.onNotes({ target: { value: 'Updated' } });
    fixture.detectChanges();

    inst.onSave();
    expect(saved).toEqual({
      patientName: 'New Name',
      sex: 'male',
      age: 50,
      diseases: [{ condition: 'Liver diseases', percent: 50 }],
      nucleiActivePercent: 60,
      biologicalAge: 33,
      notes: 'Updated',
    });
  });

  it('admin: add/edit/remove disease rows; 0% rows are dropped on assemble', () => {
    const { inst } = render(true);
    inst.addDisease();
    expect(inst.diseases().length).toBe(2);
    inst.setDiseaseCondition(1, { target: { value: 'Breast diseases' } });
    inst.setDiseasePercent(1, { target: { value: '0' } });
    // the 0% row is filtered out of current()
    expect(inst.current().diseases).toEqual([{ condition: 'Liver diseases', percent: 50 }]);
    inst.removeDisease(0);
    expect(inst.diseases().length).toBe(1);
  });

  it('empty age sets null', () => {
    const { inst } = render(true);
    inst.onAge({ target: { value: '' } });
    expect(inst.current().age).toBeNull();
  });

  it('read-only: renders the empty-diseases placeholder and dashes for missing values', () => {
    const fixture = TestBed.createComponent(ReportComponent);
    fixture.componentRef.setInput('report', { patientName: '', sex: null, age: null, diseases: [], nucleiActivePercent: null, biologicalAge: null, notes: '' });
    fixture.componentRef.setInput('canEdit', false);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.report__empty')).toBeTruthy();
    expect(el.textContent).toContain('—');
  });

  it('admin: empty nuclei/bio-age inputs become null', () => {
    const { inst } = render(true);
    inst.onNuclei({ target: { value: '' } });
    inst.onBioAge({ target: { value: '' } });
    expect(inst.current().nucleiActivePercent).toBeNull();
    expect(inst.current().biologicalAge).toBeNull();
  });

  it('admin: sex select updates the model (and clears to null)', () => {
    const { inst } = render(true);
    inst.onSex({ target: { value: 'female' } });
    expect(inst.current().sex).toBe('female');
    inst.onSex({ target: { value: '' } });
    expect(inst.current().sex).toBeNull();
  });

  it('emits download, regenerate and closed', () => {
    const { inst } = render(true);
    let downloaded = false;
    let regenerated = false;
    let closed = false;
    inst.download.subscribe(() => (downloaded = true));
    inst.regenerate.subscribe(() => (regenerated = true));
    inst.closed.subscribe(() => (closed = true));
    inst.onDownload();
    inst.regenerate.emit();
    inst.closed.emit();
    expect(downloaded).toBe(true);
    expect(regenerated).toBe(true);
    expect(closed).toBe(true);
  });

  it('surfaces a store error inside the modal (it has its own backdrop, hiding the album-level banner)', () => {
    const fixture = TestBed.createComponent(ReportComponent);
    fixture.componentRef.setInput('report', REPORT);
    fixture.componentRef.setInput('error', 'AI observations are not configured on this server.');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.msg')?.textContent).toContain('not configured');
  });
});
