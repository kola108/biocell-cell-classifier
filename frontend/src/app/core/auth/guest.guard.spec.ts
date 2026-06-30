import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter, UrlTree } from '@angular/router';
import { guestGuard } from './guest.guard';
import { AuthStore } from '../data-access/auth/auth.store';

function run(isAuthenticated: boolean): boolean | UrlTree {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: AuthStore, useValue: { isAuthenticated: signal(isAuthenticated) } }],
  });
  return TestBed.runInInjectionContext(() => guestGuard({} as never, {} as never)) as boolean | UrlTree;
}

describe('guestGuard', () => {
  it('allows guests through', () => {
    expect(run(false)).toBe(true);
  });

  it('redirects signed-in users to /album', () => {
    const result = run(true);
    expect(result).toBeInstanceOf(UrlTree);
    expect((result as UrlTree).toString()).toContain('/album');
  });
});
