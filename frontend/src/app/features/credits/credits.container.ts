import { ChangeDetectionStrategy, Component, inject, type OnInit } from '@angular/core';
import { CreditHistoryComponent } from '../../shared/ui/credit-history/credit-history.component';
import { SpinnerComponent } from '../../shared/ui/spinner/spinner.component';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { CreditsStore } from '../../core/data-access/credits/credits.store';

/** Admin credit-history tab: loads the ledger and renders it as a table. */
@Component({
  selector: 'app-credits-container',
  imports: [CreditHistoryComponent, SpinnerComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './credits.container.html',
})
export class CreditsContainer implements OnInit {
  protected readonly credits = inject(CreditsStore);

  ngOnInit(): void {
    void this.credits.load();
  }
}
