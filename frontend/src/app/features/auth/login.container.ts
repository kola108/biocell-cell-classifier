import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LoginFormComponent, type LoginCredentials } from '../../shared/ui/login-form/login-form.component';
import { AuthStore } from '../../core/data-access/auth/auth.store';

/** Smart container: wires the auth store to a centered login form and navigates
 * to the return URL (or /album) once authenticated. */
@Component({
  selector: 'app-login-container',
  imports: [LoginFormComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.container.html',
})
export class LoginContainer {
  protected readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  constructor() {
    effect(() => {
      if (this.auth.isAuthenticated()) {
        const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') ?? '/album';
        void this.router.navigateByUrl(returnUrl);
      }
    });
  }

  protected onLogin(credentials: LoginCredentials): void {
    this.auth.login(credentials.username, credentials.password);
  }
}
