import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import Redis from 'ioredis';
import { errorReason } from '../common/error-reason';
import { PrismaService } from '../prisma/prisma.service';

export interface HealthStatus {
  status: 'ok';
  redis: 'up';
  postgres: 'up';
}

const CHECK_TIMEOUT_MS = 1000;

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly redis: Redis,
    private readonly prisma: PrismaService
  ) {}

  async check(): Promise<HealthStatus> {
    const [redis, postgres] = await Promise.all([
      this.probe('redis', () => this.redis.ping()),
      this.probe('postgres', () => this.prisma.$queryRaw`SELECT 1`),
    ]);
    const down = [redis ? null : 'redis', postgres ? null : 'postgres'].filter(Boolean);
    if (down.length > 0) {
      throw new ServiceUnavailableException(`not reachable: ${down.join(', ')}`);
    }

    return { status: 'ok', redis: 'up', postgres: 'up' };
  }

  private async probe(name: string, run: () => Promise<unknown>): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('timed out')), CHECK_TIMEOUT_MS);
    });

    try {
      await Promise.race([run(), timeout]);
      return true;
    } catch (error) {
      this.logger.warn(`${name} health check failed: ${errorReason(error)}`);
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
}
