import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { authInterceptor } from './auth.interceptor';
import { AuthStore } from '../data-access/auth/auth.store';

describe('authInterceptor', () => {
  let sessionExpired: ReturnType<typeof vi.fn>;

  function setup(token: string | null): { http: HttpClient; mock: HttpTestingController } {
    sessionExpired = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthStore, useValue: { token: signal(token), sessionExpired } },
      ],
    });
    return { http: TestBed.inject(HttpClient), mock: TestBed.inject(HttpTestingController) };
  }

  it('adds the Authorization header when a token is present', () => {
    const { http, mock } = setup('abc');
    http.get('/x').subscribe();
    const req = mock.expectOne('/x');
    expect(req.request.headers.get('Authorization')).toBe('Bearer abc');
    req.flush({});
    mock.verify();
  });

  it('leaves requests unauthenticated when there is no token', () => {
    const { http, mock } = setup(null);
    http.get('/x').subscribe();
    const req = mock.expectOne('/x');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
    mock.verify();
  });

  it('signs the user out when an authenticated request returns 401', () => {
    const { http, mock } = setup('abc');
    let errored = false;
    http.get('/x').subscribe({ error: () => (errored = true) });
    mock.expectOne('/x').flush({ error: 'unauthorized', message: 'Invalid or expired token' }, { status: 401, statusText: 'Unauthorized' });
    expect(sessionExpired).toHaveBeenCalledTimes(1);
    expect(errored).toBe(true); // the error still propagates to the caller
    mock.verify();
  });

  it('does not sign out on a 401 to an unauthenticated request (e.g. login)', () => {
    const { http, mock } = setup(null);
    http.get('/auth/login').subscribe({ error: () => undefined });
    mock.expectOne('/auth/login').flush({ error: 'unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    expect(sessionExpired).not.toHaveBeenCalled();
    mock.verify();
  });
});
