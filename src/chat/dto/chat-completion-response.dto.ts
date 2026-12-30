import { FinishReason } from '../../providers/llm-provider';

export class ChatCompletionResponseDto {
  id: string;
  provider: string;
  model: string;
  content: string;
  finishReason: FinishReason;
  usage: { inputTokens: number; outputTokens: number };
  fallbackFrom: string[];
  cached: boolean;
  prompt: { name: string; version: number } | null;
}
