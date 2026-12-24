import { Injectable, NotFoundException } from '@nestjs/common';
import { ApiKey } from '../generated/prisma/client';
import { generateToken, hashToken } from './api-key-token';
import { ApiKeyRepository } from './api-key.repository';
import { CreateApiKeyDto } from './dto/create-api-key.dto';
import { UpdateApiKeyDto } from './dto/update-api-key.dto';

@Injectable()
export class ApiKeyService {
  constructor(private readonly apiKeys: ApiKeyRepository) {}

  async create({
    name,
    requestsPerMinute,
  }: CreateApiKeyDto): Promise<{ apiKey: ApiKey; token: string }> {
    const { token, hash, prefix } = generateToken();
    const apiKey = await this.apiKeys.create({
      name,
      requestsPerMinute,
      keyHash: hash,
      keyPrefix: prefix,
    });

    return { apiKey, token };
  }

  async list(): Promise<ApiKey[]> {
    return await this.apiKeys.findAll();
  }

  async update(id: string, { requestsPerMinute }: UpdateApiKeyDto): Promise<ApiKey> {
    await this.assertExists(id);
    return await this.apiKeys.update(id, { requestsPerMinute });
  }

  async revoke(id: string): Promise<void> {
    await this.assertExists(id);
    await this.apiKeys.revoke(id);
  }

  async authenticate(token: string): Promise<ApiKey | null> {
    return await this.apiKeys.findActiveByHash(hashToken(token));
  }

  private async assertExists(id: string): Promise<void> {
    if (!(await this.apiKeys.exists(id))) {
      throw new NotFoundException('api key not found');
    }
  }
}
