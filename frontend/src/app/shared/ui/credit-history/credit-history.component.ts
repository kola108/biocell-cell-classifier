import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import type { CreditEntry } from '../../../core/http/api.types';

/**
 * Presentational credit-history table: one row per movement (date, user, change,
 * reason, resulting balance, who made it). Takes `entries` (newest first) only.
 */
@Component({
  selector: 'app-credit-history',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './credit-history.component.html',
})
export class CreditHistoryComponent {
  readonly entries = input<CreditEntry[]>([]);

  /** "2026-06-26 12:30" from an ISO timestamp. */
  protected when(at: string): string {
    return at.slice(0, 16).replace('T', ' ');
  }

  protected signed(delta: number): string {
    return delta > 0 ? `+${delta}` : `${delta}`;
  }
}
