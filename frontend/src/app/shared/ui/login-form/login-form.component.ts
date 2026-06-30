import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { SpinnerComponent } from '../spinner/spinner.component';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

export interface LoginCredentials {
  username: string;
  password: string;
}

/** Presentational: a centered login card (username/password), emits a login request. */
@Component({
  selector: 'app-login-form',
  imports: [SpinnerComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login-form.component.html',
})
export class LoginFormComponent {
  readonly busy = input(false);
  readonly error = input<string | null>('');

  readonly login = output<LoginCredentials>();

  protected readonly username = signal('');
  protected readonly password = signal('');

  protected onUsername(event: Event): void {
    this.username.set((event.target as HTMLInputElement).value);
  }

  protected onPassword(event: Event): void {
    this.password.set((event.target as HTMLInputElement).value);
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    const username = this.username().trim();
    if (username && this.password()) {
      this.login.emit({ username, password: this.password() });
    }
  }
}
