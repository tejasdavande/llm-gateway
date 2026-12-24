import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { errorReason } from '../common/error-reason';
import { ApiKey } from '../generated/prisma/client';

const WINDOW_SECONDS = 60;

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetSeconds: number;
}

@Injectable()
export class RateLimitService {
  private readonly logger = new Logger(RateLimitService.name);
  private readonly defaultLimit: number;

  constructor(
    private readonly redis: Redis,
    config: ConfigService
  ) {
    this.defaultLimit = config.getOrThrow<number>('RATE_LIMIT_REQUESTS_PER_MINUTE');
  }

  async consume(apiKey: Pick<ApiKey, 'id' | 'requestsPerMinute'>): Promise<RateLimitResult | null> {
    const limit = apiKey.requestsPerMinute ?? this.defaultLimit;
    const seconds = Math.floor(Date.now() / 1000);
    const window = Math.floor(seconds / WINDOW_SECONDS);
    const count = await this.increment(`rate-limit:${apiKey.id}:${window}`);
    if (count === null) {
      return null;
    }

    return {
      allowed: count <= limit,
      limit,
      remaining: Math.max(0, limit - count),
      resetSeconds: WINDOW_SECONDS - (seconds % WINDOW_SECONDS),
    };
  }

  private async increment(key: string): Promise<number | null> {
    try {
      const replies = await this.redis
        .multi()
        .incr(key)
        .expire(key, WINDOW_SECONDS * 2)
        .exec();
      const [error, count] = replies?.[0] ?? [new Error('no reply'), null];
      if (error) {
        throw error;
      }

      return count as number;
    } catch (error) {
      this.logger.warn(`rate limit not checked: ${errorReason(error)}`);
      return null;
    }
  }
}
