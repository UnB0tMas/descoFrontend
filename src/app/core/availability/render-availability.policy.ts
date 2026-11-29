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
  const status = typeof error === 'object' && error !== null && 'status' in error
    ? error.status : undefined;
  return status === 0 || status === 502 || status === 503 || status === 504;
}
