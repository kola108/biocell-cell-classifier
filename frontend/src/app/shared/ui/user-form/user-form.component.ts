import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { SpinnerComponent } from '../spinner/spinner.component';
import type { Role } from '../../../core/http/api.types';

export interface UserFormSubmit {
  username: string;
  password: string;
  role: Role;
}

/** Presentational create/edit user form. In edit mode the username is fixed and
 * the password is optional (blank = keep current). */
@Component({
  selector: 'app-user-form',
  imports: [SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user-form.component.html',
})
export class UserFormComponent {
  readonly mode = input<'create' | 'edit'>('create');
  readonly busy = input(false);
  readonly error = input<string | null>(null);
  readonly initialUsername = input('');
  readonly initialRole = input<Role>('user');

  readonly save = output<UserFormSubmit>();
  readonly cancelled = output<void>();

  protected readonly username = signal('');
  protected readonly password = signal('');
  protected readonly role = signal<Role>('user');

  protected readonly canSubmit = computed(() =>
    this.mode() === 'edit' ? true : this.username().trim().length > 0 && this.password().length >= 4,
  );

  constructor() {
    effect(() => {
      this.username.set(this.initialUsername());
      this.role.set(this.initialRole());
    });
  }

  protected onUsername(event: Event): void {
    this.username.set((event.target as HTMLInputElement).value);
  }

  protected onPassword(event: Event): void {
    this.password.set((event.target as HTMLInputElement).value);
  }

  protected onRole(event: Event): void {
    this.role.set((event.target as HTMLSelectElement).value as Role);
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    if (this.canSubmit()) {
      this.save.emit({ username: this.username().trim(), password: this.password(), role: this.role() });
    }
  }
}
