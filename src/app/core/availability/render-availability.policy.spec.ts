import { HEALTH_INTERVAL_MS, healthDelay, isAvailabilityFailure, isFreshHealthConfirmation, isUpResponse } from './render-availability.policy';

describe('Render availability policy', () => {
  const now = 1_800_000_000_000;
  it('requires a new check without a confirmation or after five minutes', () => {
    expect(isFreshHealthConfirmation(null, now)).toBeFalse();
    expect(isFreshHealthConfirmation(now - HEALTH_INTERVAL_MS, now)).toBeFalse();
    expect(healthDelay(null, now)).toBe(0);
  });
  it('resumes the remaining time of a valid confirmation', () => {
    const last = now - 120_000;
    expect(isFreshHealthConfirmation(last, now)).toBeTrue();
    expect(healthDelay(last, now)).toBe(180_000);
  });
  it('rejects corrupted and future timestamps', () => {
    for (const value of [NaN, Infinity, -1, 0, now + 1]) {
      expect(isFreshHealthConfirmation(value, now)).toBeFalse();
    }
  });
  it('accepts only an actual HTTP 200 with UP', () => {
    expect(isUpResponse(200, { status: 'UP' })).toBeTrue();
    expect(isUpResponse(503, { status: 'UP' })).toBeFalse();
    expect(isUpResponse(200, { status: 'DOWN' })).toBeFalse();
    expect(isUpResponse(200, '<html>Starting</html>')).toBeFalse();
    expect(isUpResponse(200, null)).toBeFalse();
  });
  it('distinguishes availability failures from authentication and business errors', () => {
    for (const status of [0, 502, 503, 504]) expect(isAvailabilityFailure({ status })).toBeTrue();
    for (const status of [400, 401, 403, 404, 409, 422, 500]) expect(isAvailabilityFailure({ status })).toBeFalse();
    expect(isAvailabilityFailure(null)).toBeFalse();
  });
});
