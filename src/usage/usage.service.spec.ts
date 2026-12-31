import { ApiKeyService } from '../api-keys/api-key.service';
import { TokenBudgetService } from '../limits/token-budget.service';
import { PricingService } from '../pricing/pricing.service';
import { CompletionRecordRepository } from './completion-record.repository';
import { AnsweredCompletion, UsageService } from './usage.service';

describe('UsageService', () => {
  const records = { create: jest.fn(), findPage: jest.fn() };
  const tokenBudget = { record: jest.fn() };
  const pricing = { costUsd: jest.fn() };
  const service = new UsageService(
    records as unknown as CompletionRecordRepository,
    tokenBudget as unknown as TokenBudgetService,
    { assertExists: jest.fn() } as unknown as ApiKeyService,
    pricing as unknown as PricingService
  );
  const completion: AnsweredCompletion = {
    id: 'c1',
    requestedModel: 'openai/m',
    pricedModel: 'openai/m',
    provider: 'openai',
    model: 'm-1',
    usage: { inputTokens: 2, outputTokens: 3 },
    cached: false,
    interrupted: false,
    latencyMs: 12,
    prompt: { name: 'greeting', version: 2 },
  };

  beforeEach(() => jest.resetAllMocks());

  it('spends the budget and saves a row', async () => {
    pricing.costUsd.mockResolvedValue(0.5);

    await service.record('key', completion);

    const { usage, pricedModel, prompt, ...rest } = completion;
    expect(pricing.costUsd).toHaveBeenCalledWith(pricedModel, usage);
    expect(tokenBudget.record).toHaveBeenCalledWith('key', usage);
    expect(records.create).toHaveBeenCalledWith({
      apiKeyId: 'key',
      ...rest,
      ...usage,
      costUsd: 0.5,
      promptName: prompt?.name,
      promptVersion: prompt?.version,
    });
  });

  it('saves a cached answer without spending the budget', async () => {
    await service.record('key', { ...completion, cached: true });

    expect(tokenBudget.record).not.toHaveBeenCalled();
    expect(records.create).toHaveBeenCalledWith(
      expect.objectContaining({ cached: true, costUsd: 0 })
    );
  });

  it('does not fail the request when the row cannot be saved', async () => {
    records.create.mockRejectedValue(new Error('postgres is down'));

    await expect(service.record('key', completion)).resolves.toBeUndefined();
    expect(tokenBudget.record).toHaveBeenCalled();
  });
});
