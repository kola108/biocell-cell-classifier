import { ChangeDetectionStrategy, Component, computed, inject, signal, type OnInit } from '@angular/core';
import { AlbumContainer } from '../album/album.container';
import { AlbumGroupsComponent, type DateGroup } from '../../shared/ui/album-groups/album-groups.component';
import { StatisticsComponent } from '../../shared/ui/statistics/statistics.component';
import { LearningContainer } from '../learning/learning.container';
import { CommunicationContainer } from '../communication/communication.container';
import { CreditsContainer } from '../credits/credits.container';
import { PhysiologyContainer } from '../physiology/physiology.container';
import { CytomorphologyContainer } from '../cytomorphology/cytomorphology.container';
import { SpinnerComponent } from '../../shared/ui/spinner/spinner.component';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { AlbumStore } from '../../core/data-access/album/album.store';
import { AuthStore } from '../../core/data-access/auth/auth.store';
import { CommunicationStore } from '../../core/data-access/communication/communication.store';
import type { Tab } from '../../shared/constants/app.constants';

/**
 * Main page: two tabs (Main album, Statistics). The album tab is a two-level
 * view — a grid of date buckets (view-only) that opens into that day's probes
 * with full management (the AlbumContainer). Statistics is a placeholder.
 */
@Component({
  selector: 'app-main-container',
  imports: [
    AlbumContainer,
    AlbumGroupsComponent,
    StatisticsComponent,
    LearningContainer,
    CommunicationContainer,
    CreditsContainer,
    PhysiologyContainer,
    CytomorphologyContainer,
    SpinnerComponent,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './main.container.html',
})
export class MainContainer implements OnInit {
  protected readonly album = inject(AlbumStore);
  protected readonly auth = inject(AuthStore);
  protected readonly comm = inject(CommunicationStore);

  protected readonly tab = signal<Tab>('album');
  protected readonly opened = signal<DateGroup | null>(null);
  /** True when the detail view should open straight into the create form. */
  protected readonly createOnOpen = signal(false);
  /** A probe to auto-open in its editor when the detail view mounts (deep-link). */
  protected readonly openTestId = signal<string | null>(null);

  /** Open an existing date bucket (browse/manage). */
  protected openGroup(group: DateGroup): void {
    this.createOnOpen.set(false);
    this.openTestId.set(null);
    this.opened.set(group);
  }

  /** Leave the date-detail view back to the bucket grid. */
  protected closeDetail(): void {
    this.openTestId.set(null);
    this.opened.set(null);
  }

  /** Deep-link from the Communication tab: jump to a probe's editor to inspect its images. */
  protected openProbe(testId: string): void {
    const test = this.album.tests().find((t) => t.id === testId);
    if (!test) {
      return;
    }
    const date = test.createdAt.slice(0, 10);
    const [y, m, d] = date.split('-');
    const isAdmin = this.auth.isAdmin();
    this.createOnOpen.set(false);
    this.openTestId.set(testId);
    this.opened.set({
      key: isAdmin ? `${date}|${test.owner}` : date,
      date,
      owner: isAdmin ? test.owner : null,
      label: `${d}.${m}.${y}${isAdmin ? ` · ${test.owner}` : ''}`,
      count: 1,
    });
    this.tab.set('album');
  }

  /** Add a new probe: open today's bucket straight into the create form. */
  protected addProbe(): void {
    const today = new Date().toISOString().slice(0, 10);
    const [y, m, d] = today.split('-');
    const username = this.auth.user()?.username ?? null;
    const isAdmin = this.auth.isAdmin();
    this.createOnOpen.set(true);
    this.openTestId.set(null);
    this.opened.set({
      key: isAdmin ? `${today}|${username}` : today,
      date: today,
      owner: isAdmin ? username : null,
      label: `${d}.${m}.${y}${isAdmin && username ? ` · ${username}` : ''}`,
      count: 0,
    });
  }

  /** Group the visible tests into date buckets (per-user buckets for admins). */
  protected readonly groups = computed<DateGroup[]>(() => {
    const isAdmin = this.auth.isAdmin();
    const buckets = new Map<string, DateGroup>();
    for (const t of this.album.tests()) {
      const date = t.createdAt.slice(0, 10);
      const key = isAdmin ? `${date}|${t.owner}` : date;
      const existing = buckets.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        const [y, m, d] = date.split('-');
        const label = `${d}.${m}.${y}${isAdmin ? ` · ${t.owner}` : ''}`;
        buckets.set(key, { key, date, owner: isAdmin ? t.owner : null, label, count: 1 });
      }
    }
    return [...buckets.values()].sort(
      (a, b) => b.date.localeCompare(a.date) || (a.owner ?? '').localeCompare(b.owner ?? ''),
    );
  });

  ngOnInit(): void {
    void this.album.load();
    // Prime the conversation overview so the admin sees a pending-request badge.
    if (this.auth.isAdmin()) {
      void this.comm.loadConversations();
    }
  }
}
