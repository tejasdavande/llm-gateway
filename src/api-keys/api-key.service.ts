import { Injectable, NotFoundException } from '@nestjs/common';
import { ApiKey } from '../generated/prisma/client';
import { currentMonth, TokenBudgetService } from '../limits/token-budget.service';
import { generateToken, hashToken } from './api-key-token';
import { ApiKeyRepository } from './api-key.repository';
import { ApiKeyUsageResponseDto } from './dto/api-key-usage-response.dto';
import { CreateApiKeyDto } from './dto/create-api-key.dto';
import { UpdateApiKeyDto } from './dto/update-api-key.dto';

@Injectable()
export class ApiKeyService {
  constructor(
    private readonly apiKeys: ApiKeyRepository,
    private readonly tokenBudget: TokenBudgetService
  ) {}

  async create({
    name,
    requestsPerMinute,
    monthlyTokenBudget,
  }: CreateApiKeyDto): Promise<{ apiKey: ApiKey; token: string }> {
    const { token, hash, prefix } = generateToken();
    const apiKey = await this.apiKeys.create({
      name,
      requestsPerMinute,
      monthlyTokenBudget,
      keyHash: hash,
      keyPrefix: prefix,
    });

    return { apiKey, token };
  }

  async list(): Promise<ApiKey[]> {
    return await this.apiKeys.findAll();
  }

  async update(
    id: string,
    { requestsPerMinute, monthlyTokenBudget }: UpdateApiKeyDto
  ): Promise<ApiKey> {
    await this.assertExists(id);
    return await this.apiKeys.update(id, { requestsPerMinute, monthlyTokenBudget });
  }

  async revoke(id: string): Promise<void> {
    await this.assertExists(id);
    await this.apiKeys.revoke(id);
  }

  async usage(id: string): Promise<ApiKeyUsageResponseDto> {
    const apiKey = await this.apiKeys.findById(id);
    if (!apiKey) {
      throw new NotFoundException('api key not found');
    }

    return {
      month: currentMonth(),
      tokensUsed: await this.tokenBudget.tokensUsed(id),
      monthlyTokenBudget: apiKey.monthlyTokenBudget,
    };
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
