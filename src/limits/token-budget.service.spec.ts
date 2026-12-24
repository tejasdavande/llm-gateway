import { ServiceUnavailableException } from '@nestjs/common';
import Redis from 'ioredis';
import { secondsUntilNextMonth, TokenBudgetService } from './token-budget.service';

describe('TokenBudgetService', () => {
  const exec = jest.fn();
  const pipeline = { incrby: jest.fn().mockReturnThis(), expire: jest.fn().mockReturnThis(), exec };
  const get = jest.fn();
  const service = new TokenBudgetService({ get, multi: () => pipeline } as unknown as Redis);

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ now: new Date('2026-12-31T23:59:00Z') });
  });

  afterEach(() => jest.useRealTimers());

  it('adds input and output tokens to the current utc month', async () => {
    exec.mockResolvedValue([
      [null, 30],
      [null, 1],
    ]);

    await service.record('a', { inputTokens: 10, outputTokens: 20 });

    expect(pipeline.incrby).toHaveBeenCalledWith('tokens:a:2026-12', 30);
  });

  it('reads zero for a key that has not used anything this month', async () => {
    get.mockResolvedValue(null);
    jest.setSystemTime(new Date('2027-01-01T00:00:00Z'));

    await expect(service.tokensUsed('a')).resolves.toBe(0);
    expect(get).toHaveBeenCalledWith('tokens:a:2027-01');
  });

  it('answers 503 when the usage cannot be read', async () => {
    get.mockRejectedValue(new Error('redis is down'));

    await expect(service.tokensUsed('a')).rejects.toThrow(ServiceUnavailableException);
  });

  it('does not fail the request when the tokens cannot be counted', async () => {
    exec.mockRejectedValue(new Error('redis is down'));

    await expect(service.record('a', { inputTokens: 1, outputTokens: 1 })).resolves.toBeUndefined();
  });

  it('counts the seconds to the next month across a year end', () => {
    expect(secondsUntilNextMonth()).toBe(60);
  });
});
