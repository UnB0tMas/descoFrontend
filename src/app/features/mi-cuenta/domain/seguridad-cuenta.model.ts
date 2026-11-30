export interface CambioPasswordCuenta {
  passwordActual: string;
  nuevoPassword: string;
  confirmarPassword: string;
}

export interface SolicitudCambioCorreo {
  nuevoCorreo: string;
  passwordActual?: string;
}

export interface ConfirmacionCambioCorreo {
  codigo: string;
}
