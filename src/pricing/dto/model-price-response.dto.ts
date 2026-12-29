import { ModelPrice } from '../../generated/prisma/client';

export class ModelPriceResponseDto {
  model: string;
  inputUsdPerMillion: number;
  outputUsdPerMillion: number;
  updatedAt: Date;

  static fromEntity(price: ModelPrice): ModelPriceResponseDto {
    return {
      model: price.model,
      inputUsdPerMillion: price.inputUsdPerMillion.toNumber(),
      outputUsdPerMillion: price.outputUsdPerMillion.toNumber(),
      updatedAt: price.updatedAt,
    };
  }
}
