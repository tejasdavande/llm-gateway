import { Injectable, Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { createHash } from 'node:crypto';
import { errorReason } from '../common/error-reason';
import { CompletionRequest, CompletionResult } from '../providers/llm-provider';

interface CacheEntry {
  storedAt: number;
  result: CompletionResult;
}

export function completionCacheKey(
  apiKeyId: string,
  provider: string,
  { model, messages, maxTokens, temperature }: CompletionRequest
): string {
  const parts = [
    provider,
    model,
    messages.map(({ role, content }) => [role, content]),
    maxTokens ?? null,
    temperature ?? null,
  ];
  const hash = createHash('sha256').update(JSON.stringify(parts)).digest('hex');

  return `completion:${apiKeyId}:${hash}`;
}

@Injectable()
export class CompletionCacheService {
  private readonly logger = new Logger(CompletionCacheService.name);

  constructor(private readonly redis: Redis) {}

  async get(key: string, maxAgeSeconds: number): Promise<CompletionResult | null> {
    try {
      const stored = await this.redis.get(key);
      if (!stored) {
        return null;
      }

      const { storedAt, result } = JSON.parse(stored) as CacheEntry;
      return Date.now() - storedAt < maxAgeSeconds * 1000 ? result : null;
    } catch (error) {
      this.logger.warn(`cache read failed: ${errorReason(error)}`);
      return null;
    }
  }

  async set(key: string, result: CompletionResult, ttlSeconds: number): Promise<void> {
    if (result.finishReason !== 'stop') {
      return;
    }

    const entry: CacheEntry = { storedAt: Date.now(), result };
    try {
      await this.redis.set(key, JSON.stringify(entry), 'EX', ttlSeconds);
    } catch (error) {
      this.logger.warn(`cache write failed: ${errorReason(error)}`);
    }
  }
}
