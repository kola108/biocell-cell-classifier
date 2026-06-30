import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { StatisticsComponent } from './statistics.component';
import type { AlbumTest } from '../../../core/http/api.types';

type Img = AlbumTest['images'][number];
const img = (over: Partial<Img> = {}): Img => ({
  id: Math.random().toString(36).slice(2),
  ext: 'png',
  bytes: 1,
  magnification: '200x',
  acceptable: null,
  taughtAt: null,
  ...over,
});
const mk = (over: Partial<AlbumTest>): AlbumTest => ({
  id: Math.random().toString(36).slice(2),
  owner: 'user1',
  title: 'T',
  description: '',
  system: 'General',
  createdAt: '2026-06-20T10:00:00.000Z',
  updatedAt: '2026-06-20T10:00:00.000Z',
  images: [img()],
  diagnosisAllowed: false,
  diagnoses: {},
  ...over,
});

const SAMPLE: AlbumTest[] = [
  // mama, 20.06: two good 200x images, one taught → verdict good, 1 taught image
  mk({ owner: 'mama', images: [img({ magnification: '200x', acceptable: true, taughtAt: '2026-06-20T11:00:00.000Z' }), img({ magnification: '200x', acceptable: true })] }),
  // mama, 19.06: one bad 400x image → verdict bad
  mk({ owner: 'mama', createdAt: '2026-06-19T10:00:00.000Z', images: [img({ magnification: '400x', acceptable: false })] }),
  // user1, 20.06: one good 400x image, taught → verdict good, 1 taught image
  mk({ owner: 'user1', images: [img({ magnification: '400x', acceptable: true, taughtAt: '2026-06-20T12:00:00.000Z' })] }),
];

describe('StatisticsComponent', () => {
  function render(tests: AlbumTest[], isAdmin = false): ComponentFixture<StatisticsComponent> {
    const fixture = TestBed.createComponent(StatisticsComponent);
    fixture.componentRef.setInput('tests', tests);
    fixture.componentRef.setInput('isAdmin', isAdmin);
    fixture.detectChanges();
    return fixture;
  }

  it('shows an empty message with no probes', () => {
    const el = render([]).nativeElement as HTMLElement;
    expect(el.textContent).toContain('No probes yet.');
    expect(el.querySelector('.stat-tiles')).toBeNull();
  });

  it('computes totals, good/bad split and image count', () => {
    const inst = render(SAMPLE).componentInstance as unknown as {
      total: () => number;
      good: () => number;
      bad: () => number;
      images: () => number;
    };
    expect(inst.total()).toBe(3);
    expect(inst.good()).toBe(2);
    expect(inst.bad()).toBe(1);
    expect(inst.images()).toBe(4); // 2 + 1 + 1
  });

  it('buckets probes by date, newest first', () => {
    const inst = render(SAMPLE).componentInstance as unknown as { byDate: () => { label: string; total: number }[] };
    const rows = inst.byDate();
    expect(rows.map((r) => r.label)).toEqual(['20.06.2026', '19.06.2026']);
    expect(rows[0]?.total).toBe(2);
  });

  it('for admins, counts how many probes were added to AI learning and shows per-user rows', () => {
    const fixture = render(SAMPLE, true);
    const el = fixture.nativeElement as HTMLElement;
    const inst = fixture.componentInstance as unknown as {
      taught: () => number;
      byUser: () => { owner: string; taught: number }[];
    };
    expect(inst.taught()).toBe(2);
    expect(el.textContent).toContain('Added to AI');
    const mama = inst.byUser().find((u) => u.owner === 'mama');
    expect(mama?.taught).toBe(1);
  });

  it('hides the AI/teaching and per-user sections for non-admins', () => {
    const el = render(SAMPLE, false).nativeElement as HTMLElement;
    expect(el.textContent).not.toContain('Added to AI');
    expect(el.textContent).not.toContain('By user');
  });
});
