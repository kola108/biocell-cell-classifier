import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { AlbumTest } from '../../../core/http/api.types';
import type { Verdict } from '../../constants/app.constants';

interface DateStat {
  date: string;
  label: string;
  total: number;
  good: number;
  bad: number;
  taught: number;
}
interface UserStat {
  owner: string;
  total: number;
  good: number;
  bad: number;
  taught: number;
}
interface CategoryStat {
  label: string;
  count: number;
}

const fmtDate = (yyyymmdd: string): string => {
  const [y, m, d] = yyyymmdd.split('-');
  return `${d}.${m}.${y}`;
};

/** A probe's derived verdict: any bad image → bad; ≥1 image & all good → good; else unmarked. */
const verdictOf = (t: AlbumTest): Verdict => {
  if (t.images.some((i) => i.acceptable === false)) return 'bad';
  if (t.images.length > 0 && t.images.every((i) => i.acceptable === true)) return 'good';
  return 'unmarked';
};
const taughtImages = (t: AlbumTest): number => t.images.filter((i) => i.taughtAt).length;

/**
 * Presentational statistics over the album's probes: totals, good/bad/unmarked
 * split (derived per probe from its images), a per-category (magnification ×
 * verdict) image breakdown, a by-date timeline, and — for admins — per-user rows
 * and how many images were taught to the AI.
 */
@Component({
  selector: 'app-statistics',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './statistics.component.html',
})
export class StatisticsComponent {
  readonly tests = input<AlbumTest[]>([]);
  readonly isAdmin = input(false);

  protected readonly total = computed(() => this.tests().length);
  protected readonly good = computed(() => this.tests().filter((t) => verdictOf(t) === 'good').length);
  protected readonly bad = computed(() => this.tests().filter((t) => verdictOf(t) === 'bad').length);
  protected readonly unmarked = computed(() => this.tests().filter((t) => verdictOf(t) === 'unmarked').length);
  protected readonly images = computed(() => this.tests().reduce((sum, t) => sum + t.images.length, 0));
  /** Images taught to the model. */
  protected readonly taught = computed(() => this.tests().reduce((sum, t) => sum + taughtImages(t), 0));

  protected readonly byCategory = computed<CategoryStat[]>(() => {
    // Image counts per actual class: system × magnification × verdict (unmarked excluded).
    const map = new Map<string, number>();
    for (const t of this.tests()) {
      for (const img of t.images) {
        if (img.acceptable === null) continue;
        const label = `${t.system} · ${img.magnification} · ${img.acceptable ? 'Good images' : 'Bad images'}`;
        map.set(label, (map.get(label) ?? 0) + 1);
      }
    }
    return [...map.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => a.label.localeCompare(b.label));
  });

  protected readonly byDate = computed<DateStat[]>(() => {
    const map = new Map<string, DateStat>();
    for (const t of this.tests()) {
      const date = t.createdAt.slice(0, 10);
      const row = map.get(date) ?? { date, label: fmtDate(date), total: 0, good: 0, bad: 0, taught: 0 };
      row.total += 1;
      const v = verdictOf(t);
      if (v === 'good') row.good += 1;
      else if (v === 'bad') row.bad += 1;
      row.taught += taughtImages(t);
      map.set(date, row);
    }
    return [...map.values()].sort((a, b) => b.date.localeCompare(a.date));
  });

  protected readonly byUser = computed<UserStat[]>(() => {
    const map = new Map<string, UserStat>();
    for (const t of this.tests()) {
      const row = map.get(t.owner) ?? { owner: t.owner, total: 0, good: 0, bad: 0, taught: 0 };
      row.total += 1;
      const v = verdictOf(t);
      if (v === 'good') row.good += 1;
      else if (v === 'bad') row.bad += 1;
      row.taught += taughtImages(t);
      map.set(t.owner, row);
    }
    return [...map.values()].sort((a, b) => b.total - a.total || a.owner.localeCompare(b.owner));
  });
}
