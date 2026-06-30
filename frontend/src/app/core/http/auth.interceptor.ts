import { inject } from '@angular/core';
import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';
import { AuthStore } from '../data-access/auth/auth.store';

/**
 * Attaches the bearer token (if any) to outgoing requests, and — for
 * authenticated requests — signs the user out on a 401 so an expired/revoked
 * token bounces them to the login screen instead of leaving every call failing
 * with "invalid or expired token".
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthStore);
  const token = auth.token();
  if (!token) {
    return next(req); // unauthenticated (e.g. login/health): let the caller handle errors
  }
  return next(req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })).pipe(
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse && err.status === 401) {
        auth.sessionExpired();
      }
      return throwError(() => err);
    }),
  );
};
