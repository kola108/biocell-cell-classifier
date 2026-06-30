import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { AdminUser } from '../../../core/http/api.types';

/** Presentational: a table of users with edit/delete actions (self can't be deleted). */
@Component({
  selector: 'app-user-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user-list.component.html',
})
export class UserListComponent {
  readonly users = input<AdminUser[]>([]);
  readonly currentUsername = input<string | null>(null);

  readonly edit = output<AdminUser>();
  readonly remove = output<AdminUser>();
  /** Credit change for a (non-admin) user — emitted only on an explicit Save. */
  readonly setCredits = output<{ user: AdminUser; credits: number }>();

  /** Save the edited credits for a user; no-op if the value is invalid or unchanged. */
  protected onSaveCredits(user: AdminUser, raw: string): void {
    const credits = Math.max(0, Math.floor(Number(raw)));
    if (Number.isFinite(credits) && credits !== user.credits) {
      this.setCredits.emit({ user, credits });
    }
  }
}
