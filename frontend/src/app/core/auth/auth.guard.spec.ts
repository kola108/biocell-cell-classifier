import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter, type RouterStateSnapshot, type ActivatedRouteSnapshot, UrlTree } from '@angular/router';
import { authGuard } from './auth.guard';
import { AuthStore } from '../data-access/auth/auth.store';

function run(isAuthenticated: boolean, url = '/dashboard'): boolean | UrlTree {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: AuthStore, useValue: { isAuthenticated: signal(isAuthenticated) } }],
  });
  return TestBed.runInInjectionContext(
    () => authGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
  ) as boolean | UrlTree;
}

describe('authGuard', () => {
  it('allows access when authenticated', () => {
    expect(run(true)).toBe(true);
  });

  it('redirects to /login with returnUrl when not authenticated', () => {
    const result = run(false, '/dashboard');
    expect(result).toBeInstanceOf(UrlTree);
    const tree = result as UrlTree;
    expect(tree.toString()).toContain('/login');
    expect(tree.queryParams['returnUrl']).toBe('/dashboard');
  });
});
