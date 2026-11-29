import { AppAlertConfig } from '../../shared/feedback/app-alert/app-alert.model';

/** Solo errores de validación de correo; no confundir con errores SMTP o de sesión. */
export function emailValidationAlert(code: string): AppAlertConfig | null {
  switch (code.trim().toUpperCase()) {
    case 'CORREO_REQUERIDO':
    case 'CORREO_NO_VALIDO':
      return { tone: 'warning', title: 'Revise el correo electrónico',
        message: 'Ingrese una dirección de correo electrónico válida para continuar.', confirmLabel: 'Entendido' };
    case 'CORREO_NO_NOTIFICABLE':
      return { tone: 'warning', title: 'Correo no notificable',
        message: 'El servicio de validación indicó que esta dirección no es notificable. Revise si está bien escrita o ingrese otro correo activo.', confirmLabel: 'Entendido' };
    case 'CORREO_VERIFICACION_NO_DISPONIBLE':
      return { tone: 'warning', title: 'No se pudo verificar el correo',
        message: 'No se pudo confirmar la dirección en este momento. Esto no significa que sea inválida. Intente guardar nuevamente. Si el problema persiste, contacte a soporte.', confirmLabel: 'Entendido' };
    default:
      return null;
  }
}
