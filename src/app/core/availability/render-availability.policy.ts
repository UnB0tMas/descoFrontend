/** La confirmación de disponibilidad no representa una sesión ni una autorización. */
export const HEALTH_INTERVAL_MS = 5 * 60_000;

export function isFreshHealthConfirmation(lastUp: number | null, now: number): boolean {
  if (lastUp === null || !Number.isFinite(lastUp) || lastUp <= 0) return false;
  const age = now - lastUp;
  return age >= 0 && age < HEALTH_INTERVAL_MS;
}

export function healthDelay(lastUp: number | null, now: number): number {
  return isFreshHealthConfirmation(lastUp, now)
    ? HEALTH_INTERVAL_MS - (now - lastUp!) : 0;
}

export function isUpResponse(status: number, body: unknown): boolean {
  return status === 200 && typeof body === 'object' && body !== null &&
    'status' in body && body.status === 'UP';
}

export function isAvailabilityFailure(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const record = error as Record<string, unknown>;
  const payload = record['error'];
  const envelope = typeof payload === 'object' && payload !== null
    ? payload as Record<string, unknown> : {};
  const code = record['code'] ?? envelope['codigo'] ?? envelope['code'];
  const message = record['message'] ?? envelope['mensaje'] ?? envelope['message'];
  // Un 503 del validador externo no significa que Spring Boot esté caído.
  if (typeof code === 'string' && code.trim().toUpperCase() === 'CORREO_VERIFICACION_NO_DISPONIBLE') return false;
  if (typeof message === 'string' && /^(no se pudo confirmar la entregabilidad del correo|no se pudo verificar el correo)/i.test(message.trim())) return false;
  const status = record['status'];
  return status === 0 || status === 502 || status === 503 || status === 504;
}
