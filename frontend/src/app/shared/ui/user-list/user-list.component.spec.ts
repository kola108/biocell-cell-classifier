import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { UserListComponent } from './user-list.component';
import type { AdminUser } from '../../../core/http/api.types';

const USERS: AdminUser[] = [
  { username: 'mama', role: 'admin', credits: 0 },
  { username: 'user1', role: 'user', credits: 120 },
];

describe('UserListComponent', () => {
  function render(): ComponentFixture<UserListComponent> {
    const fixture = TestBed.createComponent(UserListComponent);
    fixture.componentRef.setInput('users', USERS);
    fixture.componentRef.setInput('currentUsername', 'mama');
    fixture.detectChanges();
    return fixture;
  }

  const buttons = (el: HTMLElement, label: string): HTMLButtonElement[] =>
    Array.from(el.querySelectorAll('button')).filter((b) => b.textContent?.trim() === label);

  it('lists users and disables deleting yourself', () => {
    const el = render().nativeElement as HTMLElement;
    expect(el.textContent).toContain('mama');
    expect(el.textContent).toContain('user1');
    // user1's credits are editable inline; admin (mama) shows a dash.
    const creditInputs = el.querySelectorAll<HTMLInputElement>('.credits-input');
    expect(creditInputs.length).toBe(1);
    expect(creditInputs[0]?.value).toBe('120');
    expect(el.querySelector('.muted-dash')?.textContent).toContain('—');
    const dels = buttons(el, 'Delete');
    expect(dels[0]?.disabled).toBe(true); // mama = self
    expect(dels[1]?.disabled).toBe(false);
  });

  it('emits edit and remove with the row user', () => {
    const fixture = render();
    let edited: AdminUser | undefined;
    let removed: AdminUser | undefined;
    fixture.componentInstance.edit.subscribe((u) => (edited = u));
    fixture.componentInstance.remove.subscribe((u) => (removed = u));
    const el = fixture.nativeElement as HTMLElement;
    buttons(el, 'Edit')[0]?.click();
    expect(edited?.username).toBe('mama');
    buttons(el, 'Delete')[1]?.click();
    expect(removed?.username).toBe('user1');
  });

  it('emits setCredits only when the Save button is clicked (not on input change)', () => {
    const fixture = render();
    let payload: { user: AdminUser; credits: number } | undefined;
    fixture.componentInstance.setCredits.subscribe((p) => (payload = p));
    const cell = fixture.nativeElement.querySelector('.credits-cell') as HTMLElement;
    const input = cell.querySelector('.credits-input') as HTMLInputElement;
    input.value = '250';
    input.dispatchEvent(new Event('change'));
    expect(payload).toBeUndefined(); // editing alone no longer saves
    (cell.querySelector('button') as HTMLButtonElement).click();
    expect(payload?.user.username).toBe('user1');
    expect(payload?.credits).toBe(250);
  });

  it('does not emit when the credits value is unchanged', () => {
    const fixture = render();
    let emitted = false;
    fixture.componentInstance.setCredits.subscribe(() => (emitted = true));
    (fixture.nativeElement.querySelector('.credits-cell button') as HTMLButtonElement).click();
    expect(emitted).toBe(false);
  });
});
