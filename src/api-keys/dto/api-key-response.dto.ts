import { ApiKey } from '../../generated/prisma/client';

export class ApiKeyResponseDto {
  id: string;
  name: string;
  keyPrefix: string;
  requestsPerMinute: number | null;
  monthlyTokenBudget: number | null;
  createdAt: Date;
  revokedAt: Date | null;

  static fromEntity({
    id,
    name,
    keyPrefix,
    requestsPerMinute,
    monthlyTokenBudget,
    createdAt,
    revokedAt,
  }: ApiKey): ApiKeyResponseDto {
    return { id, name, keyPrefix, requestsPerMinute, monthlyTokenBudget, createdAt, revokedAt };
  }
}

export class CreatedApiKeyResponseDto extends ApiKeyResponseDto {
  key: string;
}
