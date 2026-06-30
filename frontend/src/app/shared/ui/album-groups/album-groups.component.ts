import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** One date bucket in the main album (a day's worth of probes). */
export interface DateGroup {
  /** Stable key: yyyy-mm-dd, or `yyyy-mm-dd|owner` for admins. */
  key: string;
  /** yyyy-mm-dd of the day. */
  date: string;
  /** Owner username (admins group per user); null for a normal user's own album. */
  owner: string | null;
  /** Display label, e.g. "20.06.2026" or "20.06.2026 · mama". */
  label: string;
  /** Number of probes in the bucket. */
  count: number;
}

/**
 * Presentational grid of date cards for the main album. Each card can only be
 * opened (no inline management) — opening reveals that day's probes.
 */
@Component({
  selector: 'app-album-groups',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './album-groups.component.html',
})
export class AlbumGroupsComponent {
  readonly groups = input<DateGroup[]>([]);
  readonly open = output<DateGroup>();
  readonly add = output<void>();
}
