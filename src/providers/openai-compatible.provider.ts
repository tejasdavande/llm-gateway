import OpenAI from 'openai';
import { errorReason } from '../common/error-reason';
import {
  CompletionRequest,
  CompletionResult,
  CompletionStreamEvent,
  FinishReason,
  LlmProvider,
  TokenUsage,
} from './llm-provider';
import { ProviderError } from './provider.error';
import { readWithIdleTimeout } from './read-with-idle-timeout';

const FINISH_REASONS: Record<string, FinishReason> = {
  stop: 'stop',
  length: 'length',
  content_filter: 'content_filter',
};

export type MaxTokensField = 'max_completion_tokens' | 'max_tokens';

// OpenAI and servers that speak its chat API (Ollama). Older servers only know max_tokens, which
// OpenAI deprecated in favour of max_completion_tokens, hence the field option.
export class OpenAiCompatibleProvider implements LlmProvider {
  constructor(
    readonly name: string,
    private readonly client: OpenAI | null,
    private readonly maxTokensField: MaxTokensField = 'max_completion_tokens'
  ) {}

  get enabled(): boolean {
    return this.client !== null;
  }

  async complete(request: CompletionRequest): Promise<CompletionResult> {
    const client = this.requireClient();

    let completion: OpenAI.ChatCompletion;
    try {
      completion = await client.chat.completions.create(this.toParams(request));
    } catch (error) {
      throw this.toProviderError(error);
    }

    const choice = completion.choices[0];
    if (!choice) {
      throw new ProviderError(this.name, `${this.name} returned no choices`, 502);
    }

    return {
      model: completion.model,
      content: choice.message.content ?? '',
      finishReason: FINISH_REASONS[choice.finish_reason] ?? 'other',
      usage: toUsage(completion.usage) ?? { inputTokens: 0, outputTokens: 0 },
    };
  }

  async *stream(
    request: CompletionRequest,
    signal: AbortSignal
  ): AsyncGenerator<CompletionStreamEvent> {
    const client = this.requireClient();
    let started = false;
    let finishReason: FinishReason | null = null;
    let usage: TokenUsage | null = null;

    try {
      const chunks = await client.chat.completions.create(
        { ...this.toParams(request), stream: true, stream_options: { include_usage: true } },
        { signal }
      );

      for await (const chunk of readWithIdleTimeout(chunks, client.timeout)) {
        if (!started) {
          started = true;
          yield { type: 'start', model: chunk.model };
        }

        // Usage comes in a last chunk of its own, without choices.
        usage = toUsage(chunk.usage) ?? usage;
        const choice = chunk.choices[0];
        if (choice?.delta.content) {
          yield { type: 'text', text: choice.delta.content };
        }
        if (choice?.finish_reason) {
          finishReason = FINISH_REASONS[choice.finish_reason] ?? 'other';
        }
      }
    } catch (error) {
      throw this.toProviderError(error);
    }

    if (!finishReason) {
      throw new ProviderError(this.name, 'stream ended early');
    }
    yield { type: 'end', finishReason, usage };
  }

  private requireClient(): OpenAI {
    if (!this.client) {
      throw new ProviderError(this.name, `${this.name} is not configured`, 503);
    }

    return this.client;
  }

  private toParams(request: CompletionRequest) {
    return {
      model: request.model,
      messages: request.messages,
      [this.maxTokensField]: request.maxTokens,
      temperature: request.temperature,
    };
  }

  private toProviderError(error: unknown): ProviderError {
    const status = error instanceof OpenAI.APIError ? error.status : undefined;
    return new ProviderError(this.name, errorReason(error), status);
  }
}

function toUsage(usage: OpenAI.CompletionUsage | null | undefined): TokenUsage | null {
  return usage ? { inputTokens: usage.prompt_tokens, outputTokens: usage.completion_tokens } : null;
}
