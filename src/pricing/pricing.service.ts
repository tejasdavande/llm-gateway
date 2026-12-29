import { Injectable, NotFoundException } from '@nestjs/common';
import { ModelPrice, Prisma } from '../generated/prisma/client';
import { SetModelPriceDto } from './dto/set-model-price.dto';
import { ModelPriceRepository } from './model-price.repository';

const TOKENS_PER_PRICE_UNIT = 1_000_000;

@Injectable()
export class PricingService {
  constructor(private readonly prices: ModelPriceRepository) {}

  async set({
    model,
    inputUsdPerMillion,
    outputUsdPerMillion,
  }: SetModelPriceDto): Promise<ModelPrice> {
    return await this.prices.upsert({ model, inputUsdPerMillion, outputUsdPerMillion });
  }

  async list(): Promise<ModelPrice[]> {
    return await this.prices.findAll();
  }

  async remove(model: string): Promise<void> {
    if (!(await this.prices.delete(model))) {
      throw new NotFoundException('model has no price');
    }
  }

  async costUsd(
    model: string,
    { inputTokens, outputTokens }: { inputTokens: number; outputTokens: number }
  ): Promise<Prisma.Decimal | null> {
    const price = await this.prices.find(model);
    if (!price) {
      return null;
    }

    return price.inputUsdPerMillion
      .times(inputTokens)
      .plus(price.outputUsdPerMillion.times(outputTokens))
      .dividedBy(TOKENS_PER_PRICE_UNIT);
  }
}
