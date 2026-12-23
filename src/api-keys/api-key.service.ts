import { Injectable, NotFoundException } from '@nestjs/common';
import { ApiKey } from '../generated/prisma/client';
import { generateToken, hashToken } from './api-key-token';
import { ApiKeyRepository } from './api-key.repository';

@Injectable()
export class ApiKeyService {
  constructor(private readonly apiKeys: ApiKeyRepository) {}

  async create(name: string): Promise<{ apiKey: ApiKey; token: string }> {
    const { token, hash, prefix } = generateToken();
    const apiKey = await this.apiKeys.create({ name, keyHash: hash, keyPrefix: prefix });

    return { apiKey, token };
  }

  async list(): Promise<ApiKey[]> {
    return await this.apiKeys.findAll();
  }

  async revoke(id: string): Promise<void> {
    if (!(await this.apiKeys.exists(id))) {
      throw new NotFoundException('api key not found');
    }

    await this.apiKeys.revoke(id);
  }

  async authenticate(token: string): Promise<ApiKey | null> {
    return await this.apiKeys.findActiveByHash(hashToken(token));
  }
}
