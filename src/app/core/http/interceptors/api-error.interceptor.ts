import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { catchError, throwError } from 'rxjs';
import { inject } from '@angular/core';
import { AppAlertService } from '../../../shared/feedback/app-alert/app-alert.service';
import { emailValidationAlert, emailValidationCode } from '../email-validation-alert';

import { safeApiMessage } from '../safe-api-message';
import { ApiError } from '../models/api-error.model';

interface BackendErrorEnvelope {
  codigo?: unknown;
  mensaje?: unknown;
  correlacionId?: unknown;
  fechaHoraUtc?: unknown;
}

export const apiErrorInterceptor: HttpInterceptorFn = (request, next) => {
  const alerts = inject(AppAlertService);
  return next(request).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse)) {
        return throwError(() => error);
      }

      const payload =
        error.error && typeof error.error === 'object'
          ? (error.error as BackendErrorEnvelope)
          : null;
      const candidate =
        typeof payload?.mensaje === 'string' ? payload.mensaje : null;

      const code = emailValidationCode(typeof payload?.codigo === 'string'
        ? payload.codigo
        : error.status === 0 ? 'SERVICIO_NO_DISPONIBLE' : 'ERROR_HTTP', candidate);
      const normalized: ApiError = {
        status: error.status,
        code,
        message: safeApiMessage(error.status, candidate, code),
        correlationId:
          typeof payload?.correlacionId === 'string'
            ? payload.correlacionId
            : null,
        timestamp:
          typeof payload?.fechaHoraUtc === 'string'
            ? payload.fechaHoraUtc
            : null,
        details: null,
      };

      const alert = emailValidationAlert(code);
      if (alert) alerts.openOnce(alert);
      return throwError(() => normalized);
    }),
  );
};
