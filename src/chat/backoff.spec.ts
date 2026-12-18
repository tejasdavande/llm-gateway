import { backoffDelayMs } from './backoff';

describe('backoffDelayMs', () => {
  it('doubles the ceiling on every retry', () => {
    expect(backoffDelayMs(0, 500, () => 1)).toBe(500);
    expect(backoffDelayMs(1, 500, () => 1)).toBe(1000);
    expect(backoffDelayMs(2, 500, () => 1)).toBe(2000);
  });

  it('keeps at least half the ceiling so retries never fire back to back', () => {
    expect(backoffDelayMs(0, 500, () => 0)).toBe(250);
    expect(backoffDelayMs(2, 500, () => 0)).toBe(1000);
    expect(backoffDelayMs(1, 500, () => 0.5)).toBe(750);
  });
});
