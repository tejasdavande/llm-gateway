import { ServiceUnavailableException } from '@nestjs/common';
import Redis from 'ioredis';
import { PrismaService } from '../prisma/prisma.service';
import { HealthService } from './health.service';

describe('HealthService', () => {
  let ping: jest.Mock;
  let queryRaw: jest.Mock;
  let service: HealthService;

  beforeEach(() => {
    ping = jest.fn().mockResolvedValue('PONG');
    queryRaw = jest.fn().mockResolvedValue([{ '?column?': 1 }]);
    service = new HealthService(
      { ping } as unknown as Redis,
      { $queryRaw: queryRaw } as unknown as PrismaService
    );
  });

  afterEach(() => jest.useRealTimers());

  it('reports ok when redis and postgres answer', async () => {
    await expect(service.check()).resolves.toEqual({
      status: 'ok',
      redis: 'up',
      postgres: 'up',
    });
  });

  it('throws 503 naming redis when the ping fails', async () => {
    ping.mockRejectedValue(
      new Error("Stream isn't writeable and enableOfflineQueue options is false")
    );

    await expect(service.check()).rejects.toThrow(
      new ServiceUnavailableException('not reachable: redis')
    );
  });

  it('throws 503 naming postgres when the query fails', async () => {
    queryRaw.mockRejectedValue(Object.assign(new Error(''), { code: 'ECONNREFUSED' }));

    await expect(service.check()).rejects.toThrow(
      new ServiceUnavailableException('not reachable: postgres')
    );
  });

  it('names both when both are down', async () => {
    ping.mockRejectedValue(new Error('down'));
    queryRaw.mockRejectedValue(new Error('down'));

    await expect(service.check()).rejects.toThrow(
      new ServiceUnavailableException('not reachable: redis, postgres')
    );
  });

  it('throws 503 instead of hanging when a check never returns', async () => {
    jest.useFakeTimers();
    queryRaw.mockReturnValue(new Promise(() => undefined));

    const result = service.check();
    const assertion = expect(result).rejects.toThrow(ServiceUnavailableException);
    await jest.advanceTimersByTimeAsync(1000);
    await assertion;
  });
});
