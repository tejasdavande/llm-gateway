import { CompletionRecord } from '../../generated/prisma/client';

export class CompletionRecordResponseDto {
  id: string;
  requestedModel: string;
  provider: string;
  model: string;
  usage: { inputTokens: number; outputTokens: number };
  cached: boolean;
  latencyMs: number;
  createdAt: Date;

  static fromEntity(record: CompletionRecord): CompletionRecordResponseDto {
    return {
      id: record.id,
      requestedModel: record.requestedModel,
      provider: record.provider,
      model: record.model,
      usage: { inputTokens: record.inputTokens, outputTokens: record.outputTokens },
      cached: record.cached,
      latencyMs: record.latencyMs,
      createdAt: record.createdAt,
    };
  }
}

export class CompletionPageResponseDto {
  completions: CompletionRecordResponseDto[];
  nextCursor: string | null;
}
