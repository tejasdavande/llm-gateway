import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { errorReason } from '../common/error-reason';
import { CompletionRequest, CompletionResult, FinishReason, LlmProvider } from './llm-provider';
import { ProviderError } from './provider.error';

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

  // The Messages API takes the system prompt as its own field and has no temperature, so system
  // messages are joined into `system` and temperature is dropped.
  async complete(request: CompletionRequest): Promise<CompletionResult> {
    if (!this.client) {
      throw new ProviderError(this.name, 'anthropic is not configured', 503);
    }

    const system = request.messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n');
    const messages = request.messages
      .filter((message) => message.role !== 'system')
      .map((message) => ({ role: message.role as 'user' | 'assistant', content: message.content }));

    let reply: Anthropic.Message;
    try {
      reply = await this.client.messages.create({
        model: request.model,
        max_tokens: request.maxTokens ?? this.defaultMaxTokens,
        messages,
        ...(system ? { system } : {}),
      });
    } catch (error) {
      const status = error instanceof Anthropic.APIError ? error.status : undefined;
      throw new ProviderError(this.name, errorReason(error), status);
    }

    const usage = reply.usage;
    return {
      model: reply.model,
      content: reply.content
        .filter((block): block is Anthropic.TextBlock => block.type === 'text')
        .map((block) => block.text)
        .join(''),
      finishReason: (reply.stop_reason && FINISH_REASONS[reply.stop_reason]) || 'other',
      usage: {
        inputTokens:
          usage.input_tokens +
          (usage.cache_creation_input_tokens ?? 0) +
          (usage.cache_read_input_tokens ?? 0),
        outputTokens: usage.output_tokens,
      },
    };
  }
}
