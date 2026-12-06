import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';

import { BackendHealthService } from './backend-health.service';

/**
 * Report an API call that never reached the server (status 0: connection
 * refused, network down) so the shell shows the "Backend unavailable" page.
 * HTTP errors sent by the backend itself, 502 included, mean it is up. The
 * error still propagates to the caller.
 */
export const backendHealthInterceptor: HttpInterceptorFn = (req, next) => {
  const health = inject(BackendHealthService);

  return next(req).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 0 && req.url.startsWith('/api/')) {
        health.reportUnreachable();
      }
      return throwError(() => error);
    }),
  );
};
