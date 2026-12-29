export class ModelCostDto {
  provider: string;
  model: string;
  requests: number;
  cachedRequests: number;
  unpricedRequests: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: string;
}

export class MonthlyCostResponseDto {
  month: string;
  costUsd: string;
  models: ModelCostDto[];
}
