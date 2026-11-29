import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { isAvailabilityFailure } from '../../availability/render-availability.policy';
import { RenderAvailabilityService } from '../../availability/render-availability.service';

export const renderAvailabilityInterceptor: HttpInterceptorFn = (request, next) => {
  const availability = inject(RenderAvailabilityService);
  if (!availability.isBackendRequest(request.url)) return next(request);
  return availability.ensureReady().pipe(
    switchMap(() => next(request)),
    catchError((error: unknown) => {
      if (isAvailabilityFailure(error)) {
        availability.recheckAfterFailure();
      }
      // No reproducir POST/PUT/DELETE ni alterar los errores y la lógica de sesión.
      return throwError(() => error);
    }),
  );
};
