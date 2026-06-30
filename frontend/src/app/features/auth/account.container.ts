import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthStore } from '../../core/data-access/auth/auth.store';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

/** Smart container: shows the signed-in user and logs out (then routes to /login). */
@Component({
  selector: 'app-account-container',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './account.container.html',
})
export class AccountContainer {
  protected readonly auth = inject(AuthStore);
  private readonly router = inject(Router);

  protected logout(): void {
    this.auth.logout();
    void this.router.navigateByUrl('/login');
  }
}
