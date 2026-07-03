import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { TestCardComponent } from './test-card.component';
import type { AlbumImage, AlbumTest } from '../../../core/http/api.types';

const img = (over: Partial<AlbumImage> = {}): AlbumImage => ({
  id: Math.random().toString(36).slice(2),
  ext: 'png',
  bytes: 10,
  magnification: '200x',
  acceptable: null,
  taughtAt: null,
  ...over,
});

const TEST: AlbumTest = {
  id: 't1',
  owner: 'mama',
  title: 'Sample A',
  description: 'should not appear on the card',
  system: 'General',
  createdAt: '2026-06-18T13:01:00.000Z',
  updatedAt: '2026-06-18T13:01:00.000Z',
  images: [img({ magnification: '200x', acceptable: true }), img({ magnification: '400x', acceptable: true })],
  diagnosisAllowed: false,
  diagnoses: {},
};

describe('TestCardComponent', () => {
  function render(
    over: { canManage?: boolean; showVerdict?: boolean; canDiagnose?: boolean; canAiAnalyze?: boolean; canRequestAccess?: boolean; test?: AlbumTest } = {},
  ): ComponentFixture<TestCardComponent> {
    const fixture = TestBed.createComponent(TestCardComponent);
    fixture.componentRef.setInput('test', over.test ?? TEST);
    fixture.componentRef.setInput('canManage', over.canManage ?? false);
    fixture.componentRef.setInput('showVerdict', over.showVerdict ?? false);
    fixture.componentRef.setInput('canDiagnose', over.canDiagnose ?? true);
    fixture.componentRef.setInput('canAiAnalyze', over.canAiAnalyze ?? false);
    fixture.componentRef.setInput('canRequestAccess', over.canRequestAccess ?? false);
    fixture.detectChanges();
    return fixture;
  }

  it('report action emits only when the questionnaire age is filled (canReport)', () => {
    const withAge: AlbumTest = { ...TEST, questionnaire: { sex: 'male', age: 40 } as never };
    const fixture = render({ test: withAge });
    const inst = fixture.componentInstance as unknown as { onReport(e: Event): void };
    let fired = 0;
    fixture.componentInstance.report.subscribe(() => (fired += 1));
    inst.onReport(new Event('click'));
    expect(fired).toBe(1);

    // Without an age, the guard blocks the emit.
    const noAge = render({ test: TEST });
    const inst2 = noAge.componentInstance as unknown as { onReport(e: Event): void };
    let fired2 = 0;
    noAge.componentInstance.report.subscribe(() => (fired2 += 1));
    inst2.onReport(new Event('click'));
    expect(fired2).toBe(0);
  });

  it('shows date, name, owner and a per-magnification image summary, not the description', () => {
    const el = render().nativeElement as HTMLElement;
    expect(el.querySelector('.test-name')?.textContent).toContain('Sample A');
    expect(el.querySelector('.test-owner')?.textContent).toContain('mama');
    expect(el.querySelector('.test-date')?.textContent).toContain('2026-06-18');
    expect(el.querySelector('.mag-badge')?.textContent).toContain('200× 1');
    expect(el.querySelector('.mag-badge')?.textContent).toContain('400× 1');
    expect(el.textContent).not.toContain('should not appear');
  });

  it('shows Analyze always; Edit/Delete only when canManage; never a teach button', () => {
    const viewer = render().nativeElement as HTMLElement;
    expect(viewer.querySelector('[aria-label="Analyze"]')).toBeTruthy();
    expect(viewer.querySelector('[aria-label="Edit"]')).toBeNull();
    expect(viewer.querySelector('[aria-label="Delete"]')).toBeNull();
    expect(viewer.querySelector('[aria-label="Teach AI model"]')).toBeNull();

    const admin = render({ canManage: true }).nativeElement as HTMLElement;
    expect(admin.querySelector('[aria-label="Edit"]')).toBeTruthy();
    expect(admin.querySelector('[aria-label="Delete"]')).toBeTruthy();
    expect(admin.querySelector('[aria-label="Teach AI model"]')).toBeNull();
  });

  it('shows the derived verdict only when showVerdict (admins)', () => {
    expect((render().nativeElement as HTMLElement).querySelector('.accept-badge')).toBeNull();
    // all images good → Good
    expect((render({ showVerdict: true }).nativeElement as HTMLElement).querySelector('.accept-badge')?.textContent).toContain('Good');
  });

  it('flags probes with admin-added diagnoses (admins only)', () => {
    const withDx = { ...TEST, diagnoses: { 'Liver disease': 0.5 } };
    expect((render({ showVerdict: true, test: withDx }).nativeElement as HTMLElement).querySelector('.dx-flag')).toBeTruthy();
    // hidden for non-admins (no showVerdict) and when no diagnoses were added
    expect((render({ test: withDx }).nativeElement as HTMLElement).querySelector('.dx-flag')).toBeNull();
    expect((render({ showVerdict: true }).nativeElement as HTMLElement).querySelector('.dx-flag')).toBeNull();
  });

  it('derives Bad when any image is bad, Unmarked when some image is unmarked', () => {
    const bad = { ...TEST, images: [img({ acceptable: true }), img({ acceptable: false })] };
    expect((render({ showVerdict: true, test: bad }).nativeElement as HTMLElement).querySelector('.accept-badge')?.textContent).toContain('Bad');

    const mixed = { ...TEST, images: [img({ acceptable: true }), img({ acceptable: null })] };
    expect((render({ showVerdict: true, test: mixed }).nativeElement as HTMLElement).querySelector('.accept-badge')?.textContent).toContain('Unmarked');
  });

  it('summarizes "no images" and reads Unmarked for an empty probe', () => {
    const empty = { ...TEST, images: [] };
    const el = render({ showVerdict: true, test: empty }).nativeElement as HTMLElement;
    expect(el.querySelector('.mag-badge')?.textContent).toContain('no images');
    expect(el.querySelector('.accept-badge')?.textContent).toContain('Unmarked');
  });

  it('Diagnose is enabled only for a verified-good probe, disabled (but shown) otherwise, hidden without credits', () => {
    // TEST has all-good images → verdict good → enabled, click emits
    const fixture = render({ canManage: true });
    let diagnosed = 0;
    fixture.componentInstance.diagnose.subscribe(() => (diagnosed += 1));
    const btn = (fixture.nativeElement as HTMLElement).querySelector('[aria-label="Diagnose"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.disabled).toBe(false);
    btn.click();
    expect(diagnosed).toBe(1);

    // a probe with any bad image → disabled; clicking it does nothing
    const bad = { ...TEST, images: [img({ acceptable: true }), img({ acceptable: false })] };
    const badFix = render({ test: bad });
    let badDiagnosed = 0;
    badFix.componentInstance.diagnose.subscribe(() => (badDiagnosed += 1));
    const badBtn = (badFix.nativeElement as HTMLElement).querySelector('[aria-label="Diagnose"]') as HTMLButtonElement;
    expect(badBtn.disabled).toBe(true);
    badBtn.click();
    expect(badDiagnosed).toBe(0);

    // an unmarked probe → also disabled
    const unmarked = { ...TEST, images: [img({ acceptable: true }), img({ acceptable: null })] };
    const unmarkedBtn = (render({ test: unmarked }).nativeElement as HTMLElement).querySelector('[aria-label="Diagnose"]') as HTMLButtonElement;
    expect(unmarkedBtn.disabled).toBe(true);

    // an admin-granted override enables Diagnose even when images aren't all good
    const overridden = { ...TEST, images: [img({ acceptable: false })], diagnosisAllowed: true };
    expect(((render({ test: overridden }).nativeElement as HTMLElement).querySelector('[aria-label="Diagnose"]') as HTMLButtonElement).disabled).toBe(false);

    // hidden entirely when the user can't diagnose (too few credits)
    expect((render({ canDiagnose: false }).nativeElement as HTMLElement).querySelector('[aria-label="Diagnose"]')).toBeNull();
  });

  it('shows a request-access affordance when diagnosis is locked and the user may request it', () => {
    const bad = { ...TEST, images: [img({ acceptable: false })] };
    const fixture = render({ test: bad, canRequestAccess: true });
    let requested = 0;
    fixture.componentInstance.requestAccess.subscribe(() => (requested += 1));
    const btn = (fixture.nativeElement as HTMLElement).querySelector('[aria-label="Request diagnosis access"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    btn.click();
    expect(requested).toBe(1);

    // hidden once diagnosable (good probe), or when the user can't request, or with no images
    expect((render({ canRequestAccess: true }).nativeElement as HTMLElement).querySelector('[aria-label="Request diagnosis access"]')).toBeNull();
    expect((render({ test: bad, canRequestAccess: false }).nativeElement as HTMLElement).querySelector('[aria-label="Request diagnosis access"]')).toBeNull();
    const empty = { ...TEST, images: [] };
    expect((render({ test: empty, canRequestAccess: true }).nativeElement as HTMLElement).querySelector('[aria-label="Request diagnosis access"]')).toBeNull();
  });

  it('clicking the card opens it when manageable, and does nothing otherwise', () => {
    const managed = render({ canManage: true });
    let edits = 0;
    managed.componentInstance.edit.subscribe(() => (edits += 1));
    (managed.nativeElement.querySelector('.test-card') as HTMLElement).click();
    expect(edits).toBe(1);

    const viewer = render({ canManage: false });
    let viewerEdits = 0;
    viewer.componentInstance.edit.subscribe(() => (viewerEdits += 1));
    (viewer.nativeElement.querySelector('.test-card') as HTMLElement).click();
    expect(viewerEdits).toBe(0);
  });

  it('emits analyze / edit / remove on the matching action', () => {
    const fixture = render({ canManage: true });
    const inst = fixture.componentInstance;
    const fired: string[] = [];
    inst.analyze.subscribe(() => fired.push('analyze'));
    inst.edit.subscribe(() => fired.push('edit'));
    inst.remove.subscribe(() => fired.push('remove'));
    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[aria-label="Analyze"]') as HTMLButtonElement).click();
    (el.querySelector('[aria-label="Edit"]') as HTMLButtonElement).click();
    (el.querySelector('[aria-label="Delete"]') as HTMLButtonElement).click();
    expect(fired).toEqual(['analyze', 'edit', 'remove']);
  });

  it('AI analyze (§4E) is hidden by default, shown when canAiAnalyze, enabled only for a verified-good probe', () => {
    expect((render().nativeElement as HTMLElement).querySelector('[aria-label="AI analyze"]')).toBeNull();

    const fixture = render({ canAiAnalyze: true });
    let fired = 0;
    fixture.componentInstance.aiAnalyze.subscribe(() => (fired += 1));
    const btn = (fixture.nativeElement as HTMLElement).querySelector('[aria-label="AI analyze"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect(btn.disabled).toBe(false);
    btn.click();
    expect(fired).toBe(1);

    // a probe with any bad image → disabled; clicking it does nothing
    const bad = { ...TEST, images: [img({ acceptable: true }), img({ acceptable: false })] };
    const badFixture = render({ canAiAnalyze: true, test: bad });
    let badFired = 0;
    badFixture.componentInstance.aiAnalyze.subscribe(() => (badFired += 1));
    const badBtn = (badFixture.nativeElement as HTMLElement).querySelector('[aria-label="AI analyze"]') as HTMLButtonElement;
    expect(badBtn.disabled).toBe(true);
    badBtn.click();
    expect(badFired).toBe(0);
  });

  it('shows the nuclear-analyze action only when the probe has CNAV pairs, and emits', () => {
    // No pairs → no button.
    const plain = render().nativeElement as HTMLElement;
    expect(plain.querySelector('[aria-label="Analyze nuclear activity"]')).toBeNull();

    // With a pair → the chart-icon button appears and emits analyzeNuclear.
    const withPair: AlbumTest = { ...TEST, nuclearPairs: [{ id: 'np1', left: img(), right: img(), createdAt: TEST.createdAt, result: null }] };
    const fixture = render({ test: withPair });
    let fired = 0;
    fixture.componentInstance.analyzeNuclear.subscribe(() => (fired += 1));
    const btn = (fixture.nativeElement as HTMLElement).querySelector('[aria-label="Analyze nuclear activity"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    btn.click();
    expect(fired).toBe(1);
  });
});
