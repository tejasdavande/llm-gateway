import { Injectable } from '@nestjs/common';
import { CompletionRecord, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CompletionRecordRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.CompletionRecordUncheckedCreateInput): Promise<void> {
    await this.prisma.completionRecord.create({ data });
  }

  async findPage(apiKeyId: string, limit: number, before?: string): Promise<CompletionRecord[]> {
    return await this.prisma.completionRecord.findMany({
      where: { apiKeyId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      ...(before && { cursor: { id: before }, skip: 1 }),
    });
  }
}
