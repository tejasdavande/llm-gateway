import { Injectable, Logger } from '@nestjs/common';
import { ApiKeyService } from '../api-keys/api-key.service';
import { errorReason } from '../common/error-reason';
import { CompletionRecord } from '../generated/prisma/client';
import { TokenBudgetService } from '../limits/token-budget.service';
import { PricingService } from '../pricing/pricing.service';
import { CompletionRecordRepository } from './completion-record.repository';

export interface AnsweredCompletion {
  id: string;
  requestedModel: string;
  pricedModel: string;
  provider: string;
  model: string;
  usage: { inputTokens: number; outputTokens: number };
  cached: boolean;
  latencyMs: number;
}

@Injectable()
export class UsageService {
  private readonly logger = new Logger(UsageService.name);

  constructor(
    private readonly records: CompletionRecordRepository,
    private readonly tokenBudget: TokenBudgetService,
    private readonly apiKeys: ApiKeyService,
    private readonly pricing: PricingService
  ) {}

  async record(apiKeyId: string, completion: AnsweredCompletion): Promise<void> {
    await Promise.all([
      completion.cached ? undefined : this.tokenBudget.record(apiKeyId, completion.usage),
      this.save(apiKeyId, completion),
    ]);
  }

  async list(
    apiKeyId: string,
    limit: number,
    before?: string
  ): Promise<{ records: CompletionRecord[]; nextCursor: string | null }> {
    await this.apiKeys.assertExists(apiKeyId);
    const found = await this.records.findPage(apiKeyId, limit + 1, before);
    const records = found.slice(0, limit);

    return { records, nextCursor: found.length > limit ? records[limit - 1].id : null };
  }

  private async save(
    apiKeyId: string,
    { usage, pricedModel, ...completion }: AnsweredCompletion
  ): Promise<void> {
    try {
      const costUsd = completion.cached ? 0 : await this.pricing.costUsd(pricedModel, usage);
      await this.records.create({ apiKeyId, ...completion, ...usage, costUsd });
    } catch (error) {
      this.logger.error(`completion ${completion.id} not recorded: ${errorReason(error)}`);
    }
  }
}
