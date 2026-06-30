import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { UserFormComponent, type UserFormSubmit } from './user-form.component';

interface FormHarness {
  fixture: ComponentFixture<UserFormComponent>;
  el: HTMLElement;
  submitted: UserFormSubmit[];
}

function setInput(el: HTMLElement, selector: string, value: string): void {
  const input = el.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
  input.dispatchEvent(new Event('change'));
}

function render(inputs: Record<string, unknown>): FormHarness {
  const fixture = TestBed.createComponent(UserFormComponent);
  for (const [k, v] of Object.entries(inputs)) {
    fixture.componentRef.setInput(k, v);
  }
  fixture.detectChanges();
  const submitted: UserFormSubmit[] = [];
  fixture.componentInstance.save.subscribe((s) => submitted.push(s));
  return { fixture, el: fixture.nativeElement as HTMLElement, submitted };
}

describe('UserFormComponent', () => {
  it('create mode requires a username and a 4+ char password', () => {
    const { fixture, el, submitted } = render({ mode: 'create' });
    const button = el.querySelector('button[type="submit"]')!;

    setInput(el, 'input[aria-label="Username"]', 'bob');
    setInput(el, 'input[aria-label="Password"]', '123');
    fixture.detectChanges();
    expect((button as HTMLButtonElement).disabled).toBe(true);

    setInput(el, 'input[aria-label="Password"]', '1234');
    setInput(el, 'select[aria-label="Role"]', 'admin');
    fixture.detectChanges();
    (el.querySelector('form') as HTMLFormElement).requestSubmit();
    fixture.detectChanges();

    expect(submitted).toEqual([{ username: 'bob', password: '1234', role: 'admin' }]);
  });

  it('edit mode fixes the username and allows submit with a blank password', () => {
    const { fixture, el, submitted } = render({ mode: 'edit', initialUsername: 'user1', initialRole: 'user' });
    expect(el.querySelector<HTMLInputElement>('input[aria-label="Username"]')!.disabled).toBe(true);

    setInput(el, 'select[aria-label="Role"]', 'admin');
    fixture.detectChanges();
    (el.querySelector('form') as HTMLFormElement).requestSubmit();
    fixture.detectChanges();

    expect(submitted).toEqual([{ username: 'user1', password: '', role: 'admin' }]);
  });
});
