import { safeApiMessage } from './safe-api-message';

describe('safeApiMessage: credenciales y sesión', () => {
  it('distingue credenciales inválidas de sesión expirada', () => {
    expect(safeApiMessage(401, 'Mensaje técnico', 'CREDENCIALES_INVALIDAS'))
      .toBe('El usuario o la contraseña no son válidos.');
    expect(safeApiMessage(401, null, 'SESION_INVALIDA'))
      .toBe('Su sesión no es válida. Inicie sesión nuevamente.');
  });

  it('no expone el texto técnico del servidor para credenciales inválidas', () => {
    expect(safeApiMessage(401, 'SQLException: detalle interno', 'CREDENCIALES_INVALIDAS'))
      .toBe('El usuario o la contraseña no son válidos.');
  });

  it('conserva los mensajes de conectividad y autorización', () => {
    expect(safeApiMessage(0, null, 'CREDENCIALES_INVALIDAS')).toBe('No se pudo conectar al sistema.');
    expect(safeApiMessage(403, null, 'ERROR_HTTP')).toBe('No cuenta con autorización para realizar esta acción.');
  });
});
