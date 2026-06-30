import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { LoginFormComponent, type LoginCredentials } from './login-form.component';

describe('LoginFormComponent', () => {
  function create(): ComponentFixture<LoginFormComponent> {
    const fixture = TestBed.createComponent(LoginFormComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('shows the Login title', () => {
    const el = create().nativeElement as HTMLElement;
    expect(el.querySelector('.login-title')?.textContent).toContain('Login');
  });

  it('emits login with trimmed username + password', () => {
    const fixture = create();
    const inst = fixture.componentInstance as any;
    let creds: LoginCredentials | null = null;
    inst.login.subscribe((c: LoginCredentials) => (creds = c));
    inst.onUsername({ target: { value: '  mama ' } });
    inst.onPassword({ target: { value: 'demo-admin-pw' } });
    inst.onSubmit(new Event('submit'));
    expect(creds).toEqual({ username: 'mama', password: 'demo-admin-pw' });
  });

  it('does not emit when fields are empty', () => {
    const fixture = create();
    const inst = fixture.componentInstance as any;
    let called = false;
    inst.login.subscribe(() => (called = true));
    inst.onSubmit(new Event('submit'));
    expect(called).toBe(false);
  });

  it('shows an error message', () => {
    const fixture = create();
    fixture.componentRef.setInput('error', 'Invalid username or password.');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Invalid username or password.');
  });
});
