import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { errorReason } from '../common/error-reason';
import {
  CompletionRequest,
  CompletionResult,
  CompletionStreamEvent,
  FinishReason,
  LlmProvider,
} from './llm-provider';
import { ProviderError } from './provider.error';
import { readWithIdleTimeout } from './read-with-idle-timeout';

const FINISH_REASONS: Record<string, FinishReason> = {
  end_turn: 'stop',
  stop_sequence: 'stop',
  max_tokens: 'length',
  model_context_window_exceeded: 'length',
  refusal: 'content_filter',
};

@Injectable()
export class AnthropicProvider implements LlmProvider {
  readonly name = 'anthropic';
  private readonly defaultMaxTokens: number;

  constructor(
    @Inject(Anthropic) private readonly client: Anthropic | null,
    config: ConfigService
  ) {
    this.defaultMaxTokens = config.getOrThrow<number>('ANTHROPIC_MAX_TOKENS');
  }

  get enabled(): boolean {
    return this.client !== null;
  }

  async complete(request: CompletionRequest): Promise<CompletionResult> {
    const client = this.requireClient();

    let reply: Anthropic.Message;
    try {
      reply = await client.messages.create(this.toParams(request));
    } catch (error) {
      throw this.toProviderError(error);
    }

    return {
      model: reply.model,
      content: reply.content
        .filter((block): block is Anthropic.TextBlock => block.type === 'text')
        .map((block) => block.text)
        .join(''),
      finishReason: toFinishReason(reply.stop_reason),
      usage: {
        inputTokens: countInputTokens(reply.usage),
        outputTokens: reply.usage.output_tokens,
      },
    };
  }

  async *stream(
    request: CompletionRequest,
    signal: AbortSignal
  ): AsyncGenerator<CompletionStreamEvent> {
    const client = this.requireClient();
    let inputTokens = 0;
    let outputTokens = 0;
    let stopReason: Anthropic.StopReason | null = null;
    let stopped = false;

    try {
      const events = await client.messages.create(
        { ...this.toParams(request), stream: true },
        { signal }
      );

      for await (const event of readWithIdleTimeout(events, client.timeout)) {
        if (event.type === 'message_start') {
          inputTokens = countInputTokens(event.message.usage);
          yield { type: 'start', model: event.message.model, inputTokens };
        } else if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
          yield { type: 'text', text: event.delta.text };
        } else if (event.type === 'message_delta') {
          stopReason = event.delta.stop_reason;
          outputTokens = event.usage.output_tokens;
        } else if (event.type === 'message_stop') {
          stopped = true;
        }
      }
    } catch (error) {
      throw this.toProviderError(error);
    }

    if (!stopped) {
      throw new ProviderError(this.name, 'stream ended early');
    }
    yield {
      type: 'end',
      finishReason: toFinishReason(stopReason),
      usage: { inputTokens, outputTokens },
    };
  }

  private requireClient(): Anthropic {
    if (!this.client) {
      throw new ProviderError(this.name, 'anthropic is not configured', 503);
    }

    return this.client;
  }

  // The Messages API takes the system prompt as its own field and has no temperature, so system
  // messages are joined into `system` and temperature is dropped.
  private toParams({ model, messages, maxTokens }: CompletionRequest) {
    const system = messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n');

    return {
      model,
      max_tokens: maxTokens ?? this.defaultMaxTokens,
      messages: messages
        .filter((message) => message.role !== 'system')
        .map(({ role, content }) => ({ role: role as 'user' | 'assistant', content })),
      ...(system ? { system } : {}),
    };
  }

  private toProviderError(error: unknown): ProviderError {
    const status = error instanceof Anthropic.APIError ? error.status : undefined;
    return new ProviderError(this.name, errorReason(error), status);
  }
}

function toFinishReason(stopReason: Anthropic.StopReason | null): FinishReason {
  return (stopReason && FINISH_REASONS[stopReason]) || 'other';
}

function countInputTokens(usage: Anthropic.Usage): number {
  return (
    usage.input_tokens +
    (usage.cache_creation_input_tokens ?? 0) +
    (usage.cache_read_input_tokens ?? 0)
  );
}
