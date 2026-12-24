import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { RateLimitService } from './rate-limit.service';

describe('RateLimitService', () => {
  const exec = jest.fn();
  const pipeline = { incr: jest.fn(), expire: jest.fn(), exec };
  const service = new RateLimitService(
    { multi: () => pipeline } as unknown as Redis,
    { getOrThrow: () => 60 } as unknown as ConfigService
  );
  const count = (value: number) =>
    exec.mockResolvedValue([
      [null, value],
      [null, 1],
    ]);

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-12-24T10:00:45Z') });
    pipeline.incr.mockReset().mockReturnValue(pipeline);
    pipeline.expire.mockReset().mockReturnValue(pipeline);
  });

  afterEach(() => jest.useRealTimers());

  it('uses the default limit and reports what is left in the window', async () => {
    count(1);

    await expect(service.consume({ id: 'a', requestsPerMinute: null })).resolves.toEqual({
      allowed: true,
      limit: 60,
      remaining: 59,
      resetSeconds: 15,
    });
  });

  it("allows the key's own limit and refuses the request after it", async () => {
    const apiKey = { id: 'a', requestsPerMinute: 2 };

    count(2);
    await expect(service.consume(apiKey)).resolves.toMatchObject({ allowed: true, remaining: 0 });
    count(3);
    await expect(service.consume(apiKey)).resolves.toMatchObject({ allowed: false, remaining: 0 });
  });

  it('counts each minute separately', async () => {
    count(1);
    await service.consume({ id: 'a', requestsPerMinute: 2 });
    jest.setSystemTime(new Date('2026-12-24T10:01:00Z'));
    await service.consume({ id: 'a', requestsPerMinute: 2 });

    const [first, second] = pipeline.incr.mock.calls.map(([key]) => key);
    expect(first).not.toBe(second);
  });

  it('returns null when redis fails', async () => {
    exec.mockRejectedValue(new Error('redis is down'));

    await expect(service.consume({ id: 'a', requestsPerMinute: 2 })).resolves.toBeNull();
  });
});
