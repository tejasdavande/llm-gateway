export type ChatRole = 'system' | 'user' | 'assistant';

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface CompletionRequest {
  model: string;
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
}

export type FinishReason = 'stop' | 'length' | 'content_filter' | 'other';

export interface CompletionResult {
  model: string;
  content: string;
  finishReason: FinishReason;
  usage: { inputTokens: number; outputTokens: number };
}

export interface LlmProvider {
  readonly name: string;
  readonly enabled: boolean;
  complete(request: CompletionRequest): Promise<CompletionResult>;
}
