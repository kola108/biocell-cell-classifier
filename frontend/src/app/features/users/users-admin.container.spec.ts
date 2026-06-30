import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { signal } from '@angular/core';
import { UsersAdminContainer } from './users-admin.container';
import { UsersStore } from '../../core/data-access/users/users.store';
import { AuthStore } from '../../core/data-access/auth/auth.store';
import type { AdminUser } from '../../core/http/api.types';

function fakeUsers(): {
  users: ReturnType<typeof signal<AdminUser[]>>;
  error: ReturnType<typeof signal<string | null>>;
  isLoading: ReturnType<typeof signal<boolean>>;
  isSaving: ReturnType<typeof signal<boolean>>;
  load: ReturnType<typeof vi.fn>;
  create: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
} {
  return {
    users: signal<AdminUser[]>([
      { username: 'mama', role: 'admin', credits: 0 },
      { username: 'user1', role: 'user', credits: 120 },
    ]),
    error: signal<string | null>(null),
    isLoading: signal(false),
    isSaving: signal(false),
    load: vi.fn(() => Promise.resolve()),
    create: vi.fn(() => Promise.resolve(true)),
    update: vi.fn(() => Promise.resolve(true)),
    remove: vi.fn(() => Promise.resolve()),
  };
}

function setup(): { fixture: ComponentFixture<UsersAdminContainer>; users: ReturnType<typeof fakeUsers>; inst: any } {
  const users = fakeUsers();
  const auth = {
    user: signal<AdminUser>({ username: 'mama', role: 'admin', credits: 0 }),
    isAdmin: signal(true),
    refresh: vi.fn(() => Promise.resolve()),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: UsersStore, useValue: users },
      { provide: AuthStore, useValue: auth },
    ],
  });
  const fixture = TestBed.createComponent(UsersAdminContainer);
  fixture.detectChanges();
  return { fixture, users, inst: fixture.componentInstance as any };
}

const findButton = (el: HTMLElement, label: string): HTMLButtonElement | undefined =>
  Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === label);

describe('UsersAdminContainer', () => {
  it('opens the manage modal and loads users', () => {
    const { fixture, users } = setup();
    const el = fixture.nativeElement as HTMLElement;
    findButton(el, 'Manage users')!.click();
    fixture.detectChanges();
    expect(users.load).toHaveBeenCalled();
    expect(el.querySelector('app-user-list')).toBeTruthy();
  });

  it('shows the form via the Add button and creates on save', async () => {
    const { fixture, users } = setup();
    const el = fixture.nativeElement as HTMLElement;
    findButton(el, 'Manage users')!.click();
    fixture.detectChanges();
    findButton(el, 'Add user')!.click();
    fixture.detectChanges();
    expect(el.querySelector('app-user-form')).toBeTruthy();

    const inst = fixture.componentInstance as any;
    await inst.onSave({ username: 'bob', password: 'secret', role: 'user' });
    expect(users.create).toHaveBeenCalledWith('bob', 'secret', 'user');
    expect(inst.formMode()).toBeNull();
  });

  it('opens the edit form when the list emits edit', () => {
    const { fixture, inst } = setup();
    const el = fixture.nativeElement as HTMLElement;
    findButton(el, 'Manage users')!.click();
    fixture.detectChanges();
    // Edit the second row (user1) via the rendered user-list.
    Array.from(el.querySelectorAll('button'))
      .filter((b) => b.textContent?.trim() === 'Edit')[1]!
      .click();
    fixture.detectChanges();
    expect(inst.formMode()).toBe('edit');
    expect(inst.editing()).toEqual({ username: 'user1', role: 'user', credits: 120 });
    expect(el.querySelector('app-user-form')).toBeTruthy();
  });

  it('cancelling the form returns to the list', () => {
    const { fixture, inst } = setup();
    const el = fixture.nativeElement as HTMLElement;
    findButton(el, 'Manage users')!.click();
    fixture.detectChanges();
    findButton(el, 'Add user')!.click();
    fixture.detectChanges();
    findButton(el, 'Cancel')!.click();
    fixture.detectChanges();
    expect(inst.formMode()).toBeNull();
    expect(el.querySelector('app-user-list')).toBeTruthy();
  });

  it('closes the modal via Close', () => {
    const { fixture, inst } = setup();
    const el = fixture.nativeElement as HTMLElement;
    findButton(el, 'Manage users')!.click();
    fixture.detectChanges();
    findButton(el, 'Close')!.click();
    fixture.detectChanges();
    expect(inst.open()).toBe(false);
    expect(el.querySelector('.modal')).toBeNull();
  });

  it('updates on edit save, omitting a blank password', async () => {
    const { users, inst } = setup();
    inst.editing.set({ username: 'user1', role: 'user', credits: 0 });
    inst.formMode.set('edit');
    await inst.onSave({ username: 'user1', password: '', role: 'admin' });
    expect(users.update).toHaveBeenCalledWith('user1', { role: 'admin' });
  });

  it('passes a password through on edit save when provided', async () => {
    const { users, inst } = setup();
    inst.formMode.set('edit');
    await inst.onSave({ username: 'user1', password: 'newpass', role: 'user' });
    expect(users.update).toHaveBeenCalledWith('user1', { role: 'user', password: 'newpass' });
  });

  it('updates a user’s credits inline from the table', async () => {
    const { users, inst } = setup();
    await inst.onSetCredits({ user: { username: 'user1', role: 'user', credits: 120 }, credits: 300 });
    expect(users.update).toHaveBeenCalledWith('user1', { credits: 300 });
  });

  it('confirms deletion of the pending user from the list', async () => {
    const { fixture, users, inst } = setup();
    const el = fixture.nativeElement as HTMLElement;
    findButton(el, 'Manage users')!.click();
    fixture.detectChanges();
    // Delete user1 (not self) → opens confirm dialog.
    Array.from(el.querySelectorAll('button'))
      .filter((b) => b.textContent?.trim() === 'Delete')[1]!
      .click();
    fixture.detectChanges();
    expect(inst.pendingDelete()).toEqual({ username: 'user1', role: 'user', credits: 120 });
    expect(el.querySelector('app-confirm-dialog')).toBeTruthy();

    await inst.confirmDelete();
    expect(users.remove).toHaveBeenCalledWith('user1');
    expect(inst.pendingDelete()).toBeNull();
  });

  it('does nothing on confirm when no user is pending', async () => {
    const { users, inst } = setup();
    await inst.confirmDelete();
    expect(users.remove).not.toHaveBeenCalled();
  });
});
