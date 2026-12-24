import { Injectable } from '@nestjs/common';
import { ApiKey, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ApiKeyRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.ApiKeyCreateInput): Promise<ApiKey> {
    return await this.prisma.apiKey.create({ data });
  }

  async findAll(): Promise<ApiKey[]> {
    return await this.prisma.apiKey.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
  }

  async findActiveByHash(keyHash: string): Promise<ApiKey | null> {
    return await this.prisma.apiKey.findFirst({ where: { keyHash, revokedAt: null } });
  }

  async exists(id: string): Promise<boolean> {
    return (await this.prisma.apiKey.count({ where: { id } })) > 0;
  }

  async update(id: string, data: Prisma.ApiKeyUpdateInput): Promise<ApiKey> {
    return await this.prisma.apiKey.update({ where: { id }, data });
  }

  async revoke(id: string): Promise<void> {
    await this.prisma.apiKey.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
