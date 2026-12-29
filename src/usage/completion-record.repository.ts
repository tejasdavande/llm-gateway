import { Injectable } from '@nestjs/common';
import { CompletionRecord, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface ModelCostRow {
  provider: string;
  model: string;
  requests: number;
  cachedRequests: number;
  unpricedRequests: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: Prisma.Decimal;
}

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

  async sumByModel(apiKeyId: string, from: Date, to: Date): Promise<ModelCostRow[]> {
    return await this.prisma.$queryRaw<ModelCostRow[]>`
      SELECT
        provider,
        model,
        count(*)::int AS "requests",
        (count(*) FILTER (WHERE cached))::int AS "cachedRequests",
        (count(*) FILTER (WHERE cost_usd IS NULL))::int AS "unpricedRequests",
        coalesce(sum(input_tokens) FILTER (WHERE NOT cached), 0)::float8 AS "inputTokens",
        coalesce(sum(output_tokens) FILTER (WHERE NOT cached), 0)::float8 AS "outputTokens",
        coalesce(sum(cost_usd), 0) AS "costUsd"
      FROM completion_records
      WHERE api_key_id = ${apiKeyId}::uuid AND created_at >= ${from} AND created_at < ${to}
      GROUP BY provider, model
      ORDER BY "costUsd" DESC, provider, model
    `;
  }
}
