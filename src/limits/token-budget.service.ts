import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import Redis from 'ioredis';
import { errorReason } from '../common/error-reason';
import { CompletionResult } from '../providers/llm-provider';

const KEEP_SECONDS = 62 * 24 * 60 * 60;

export const currentMonth = () => new Date(Date.now()).toISOString().slice(0, 7);

export function secondsUntilNextMonth(): number {
  const now = new Date(Date.now());
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  return Math.ceil((next - now.getTime()) / 1000);
}

@Injectable()
export class TokenBudgetService {
  private readonly logger = new Logger(TokenBudgetService.name);

  constructor(private readonly redis: Redis) {}

  async tokensUsed(apiKeyId: string): Promise<number> {
    try {
      return Number(await this.redis.get(this.key(apiKeyId)));
    } catch (error) {
      this.logger.warn(`token usage lookup failed: ${errorReason(error)}`);
      throw new ServiceUnavailableException('could not check the token usage');
    }
  }

  async record(apiKeyId: string, usage: CompletionResult['usage']): Promise<void> {
    const tokens = usage.inputTokens + usage.outputTokens;
    const key = this.key(apiKeyId);

    try {
      const replies = await this.redis.multi().incrby(key, tokens).expire(key, KEEP_SECONDS).exec();
      const error = replies ? replies[0][0] : new Error('no reply');
      if (error) {
        throw error;
      }
    } catch (error) {
      this.logger.warn(`${tokens} tokens not counted for key ${apiKeyId}: ${errorReason(error)}`);
    }
  }

  private key(apiKeyId: string): string {
    return `tokens:${apiKeyId}:${currentMonth()}`;
  }
}
