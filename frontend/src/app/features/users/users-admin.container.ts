import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { UserListComponent } from '../../shared/ui/user-list/user-list.component';
import { UserFormComponent, type UserFormSubmit } from '../../shared/ui/user-form/user-form.component';
import { ConfirmDialogComponent } from '../../shared/ui/confirm-dialog/confirm-dialog.component';
import { SpinnerComponent } from '../../shared/ui/spinner/spinner.component';
import { UsersStore } from '../../core/data-access/users/users.store';
import { AuthStore } from '../../core/data-access/auth/auth.store';
import type { AdminUser } from '../../core/http/api.types';

/** Smart container (admin): a "Manage users" button that opens a modal with the
 * user list + create/edit form + delete confirmation. */
@Component({
  selector: 'app-users-admin-container',
  imports: [UserListComponent, UserFormComponent, ConfirmDialogComponent, SpinnerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './users-admin.container.html',
})
export class UsersAdminContainer {
  protected readonly users = inject(UsersStore);
  protected readonly auth = inject(AuthStore);

  protected readonly open = signal(false);
  protected readonly formMode = signal<'create' | 'edit' | null>(null);
  protected readonly editing = signal<AdminUser | null>(null);
  protected readonly pendingDelete = signal<AdminUser | null>(null);

  protected openManage(): void {
    this.open.set(true);
    this.formMode.set(null);
    void this.users.load();
  }

  protected close(): void {
    this.open.set(false);
    this.formMode.set(null);
  }

  protected openAdd(): void {
    this.editing.set(null);
    this.formMode.set('create');
  }

  protected openEdit(user: AdminUser): void {
    this.editing.set(user);
    this.formMode.set('edit');
  }

  protected askDelete(user: AdminUser): void {
    this.pendingDelete.set(user);
  }

  protected async confirmDelete(): Promise<void> {
    const user = this.pendingDelete();
    this.pendingDelete.set(null);
    if (user) {
      await this.users.remove(user.username);
    }
  }

  protected async onSave(data: UserFormSubmit): Promise<void> {
    const ok =
      this.formMode() === 'edit'
        ? await this.users.update(data.username, { role: data.role, ...(data.password ? { password: data.password } : {}) })
        : await this.users.create(data.username, data.password, data.role);
    if (ok) {
      this.formMode.set(null);
    }
  }

  /** Inline credit change from the table. */
  protected async onSetCredits(event: { user: AdminUser; credits: number }): Promise<void> {
    await this.users.update(event.user.username, { credits: event.credits });
  }
}
