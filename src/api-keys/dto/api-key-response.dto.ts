import { ApiKey } from '../../generated/prisma/client';

export class ApiKeyResponseDto {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: Date;
  revokedAt: Date | null;

  static fromEntity({ id, name, keyPrefix, createdAt, revokedAt }: ApiKey): ApiKeyResponseDto {
    return { id, name, keyPrefix, createdAt, revokedAt };
  }
}

export class CreatedApiKeyResponseDto extends ApiKeyResponseDto {
  key: string;
}
