import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LoginContainer } from './login.container';
import { AuthStore } from '../../core/data-access/auth/auth.store';

function configure(auth: any, route: { snapshot: { queryParamMap: { get: () => string | null } } }): { router: { navigateByUrl: ReturnType<typeof vi.fn> } } {
  const router = { navigateByUrl: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      { provide: AuthStore, useValue: auth },
      { provide: Router, useValue: router },
      { provide: ActivatedRoute, useValue: route },
    ],
  });
  return { router };
}

describe('LoginContainer', () => {
  it('forwards login to the auth store', () => {
    const auth = { isAuthenticating: signal(false), error: signal<string | null>(null), isAuthenticated: signal(false), login: vi.fn() };
    configure(auth, { snapshot: { queryParamMap: { get: () => null } } });
    const fixture = TestBed.createComponent(LoginContainer);
    fixture.detectChanges();
    (fixture.componentInstance as any).onLogin({ username: 'mama', password: 'demo-admin-pw' });
    expect(auth.login).toHaveBeenCalledWith('mama', 'demo-admin-pw');
  });

  it('navigates to the return URL once authenticated', () => {
    const auth = { isAuthenticating: signal(false), error: signal<string | null>(null), isAuthenticated: signal(true), login: vi.fn() };
    const { router } = configure(auth, { snapshot: { queryParamMap: { get: () => '/dashboard' } } });
    const fixture = TestBed.createComponent(LoginContainer);
    fixture.detectChanges();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/dashboard');
  });
});
