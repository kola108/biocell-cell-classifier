import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { App } from './app';
import { AuthStore } from './core/data-access/auth/auth.store';

function fakeAuth(over: Record<string, unknown> = {}): any {
  return {
    isAuthenticated: signal(false),
    isAdmin: signal(false),
    user: signal<any>(null),
    role: signal<string | null>(null),
    credits: signal(0),
    logout: vi.fn(),
    ...over,
  };
}

function render(auth: any): HTMLElement {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), { provide: AuthStore, useValue: auth }],
  });
  const fixture = TestBed.createComponent(App);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('App shell', () => {
  it('shows only the router outlet (no header) when signed out', () => {
    const el = render(fakeAuth());
    expect(el.querySelector('router-outlet')).toBeTruthy();
    expect(el.querySelector('h1')).toBeNull();
    expect(el.querySelector('.caveat')).toBeNull();
    expect(el.querySelector('app-account-container')).toBeNull();
  });

  it('shows the account widget + settings menu (no title/caveat/nav) when signed in', () => {
    const el = render(fakeAuth({ isAuthenticated: signal(true), user: signal({ username: 'mama', role: 'admin' }), role: signal('admin') }));
    expect(el.querySelector('app-account-container')).toBeTruthy();
    expect(el.querySelector('app-settings-menu')).toBeTruthy();
    expect(el.querySelector('h1')).toBeNull();
    expect(el.querySelector('.caveat')).toBeNull();
    expect(el.querySelector('.app-nav')).toBeNull();
  });
});
