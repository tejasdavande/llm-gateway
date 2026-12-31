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

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface CompletionResult {
  model: string;
  content: string;
  finishReason: FinishReason;
  usage: TokenUsage;
}

export type CompletionStreamEvent =
  | { type: 'start'; model: string; inputTokens?: number }
  | { type: 'text'; text: string }
  | { type: 'end'; finishReason: FinishReason; usage: TokenUsage | null };

export interface LlmProvider {
  readonly name: string;
  readonly enabled: boolean;
  complete(request: CompletionRequest): Promise<CompletionResult>;
  /** Yields start, text events and end, or throws a ProviderError. Never ends without `end`. */
  stream(request: CompletionRequest, signal: AbortSignal): AsyncGenerator<CompletionStreamEvent>;
}
