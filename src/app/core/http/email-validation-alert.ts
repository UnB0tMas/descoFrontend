import { AppAlertConfig } from '../../shared/feedback/app-alert/app-alert.model';

const EMAIL_CODES = new Set([
  'CORREO_REQUERIDO', 'CORREO_NO_VALIDO', 'CORREO_NO_NOTIFICABLE',
  'CORREO_VERIFICACION_NO_DISPONIBLE', 'CORREO_VALIDACION_OCUPADA',
]);

/** Compatibilidad con respuestas normalizadas y versiones anteriores del backend. */
export function emailValidationCode(code: string, message?: string | null): string {
  const normalized = code.trim().toUpperCase();
  if (EMAIL_CODES.has(normalized)) return normalized;
  const text = (message ?? '').trim().toLowerCase();
  if (text.startsWith('no se pudo confirmar la entregabilidad del correo') ||
      text.startsWith('no se pudo verificar el correo')) return 'CORREO_VERIFICACION_NO_DISPONIBLE';
  if (text.startsWith('el correo no puede recibir mensajes')) return 'CORREO_NO_NOTIFICABLE';
  if (text.startsWith('ingrese un correo electrónico real para continuar')) return 'CORREO_NO_VALIDO';
  return normalized;
}

/** Solo errores de validación de correo; no confundir con errores SMTP o de sesión. */
export function emailValidationAlert(code: string, message?: string | null): AppAlertConfig | null {
  switch (emailValidationCode(code, message)) {
    case 'CORREO_REQUERIDO':
    case 'CORREO_NO_VALIDO':
      return { tone: 'warning', title: 'Revise el correo electrónico',
        message: 'Ingrese un correo válido.', confirmLabel: 'Entendido' };
    case 'CORREO_NO_NOTIFICABLE':
      return { tone: 'warning', title: 'Correo no notificable',
        message: 'Ingrese otro correo activo.', confirmLabel: 'Entendido' };
    case 'CORREO_VALIDACION_OCUPADA':
      return { tone: 'warning', title: 'Validación de correo ocupada',
        message: 'Intente nuevamente en unos momentos.', confirmLabel: 'Entendido' };
    case 'CORREO_VERIFICACION_NO_DISPONIBLE':
      return { tone: 'warning', title: 'No se pudo verificar el correo',
        message: 'Intente nuevamente.', confirmLabel: 'Entendido' };
    default:
      return null;
  }
}
