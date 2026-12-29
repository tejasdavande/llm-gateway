import { NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { ModelPriceRepository } from './model-price.repository';
import { PricingService } from './pricing.service';

describe('PricingService', () => {
  const prices = { find: jest.fn(), delete: jest.fn() };
  const service = new PricingService(prices as unknown as ModelPriceRepository);

  it('prices input and output tokens separately, without rounding', async () => {
    prices.find.mockResolvedValue({
      inputUsdPerMillion: new Prisma.Decimal('0.1'),
      outputUsdPerMillion: new Prisma.Decimal('0.7'),
    });

    const cost = await service.costUsd('openai/m', { inputTokens: 3, outputTokens: 1 });

    expect(cost?.toFixed()).toBe('0.000001');
  });

  it('has no cost for a model without a price', async () => {
    prices.find.mockResolvedValue(null);

    await expect(
      service.costUsd('openai/m', { inputTokens: 3, outputTokens: 1 })
    ).resolves.toBeNull();
  });

  it('reports removing a price that does not exist', async () => {
    prices.delete.mockResolvedValue(false);

    await expect(service.remove('openai/m')).rejects.toThrow(NotFoundException);
  });
});
