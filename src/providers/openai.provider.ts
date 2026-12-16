import { Inject, Injectable } from '@nestjs/common';
import OpenAI from 'openai';
import { errorReason } from '../common/error-reason';
import { CompletionRequest, CompletionResult, FinishReason, LlmProvider } from './llm-provider';
import { ProviderError } from './provider.error';

const FINISH_REASONS: Record<string, FinishReason> = {
  stop: 'stop',
  length: 'length',
  content_filter: 'content_filter',
};

@Injectable()
export class OpenAiProvider implements LlmProvider {
  readonly name = 'openai';

  constructor(@Inject(OpenAI) private readonly client: OpenAI | null) {}

  get enabled(): boolean {
    return this.client !== null;
  }

  async complete(request: CompletionRequest): Promise<CompletionResult> {
    if (!this.client) {
      throw new ProviderError(this.name, 'openai is not configured', 503);
    }

    let completion: OpenAI.ChatCompletion;
    try {
      completion = await this.client.chat.completions.create({
        model: request.model,
        messages: request.messages,
        max_completion_tokens: request.maxTokens,
        temperature: request.temperature,
      });
    } catch (error) {
      const status = error instanceof OpenAI.APIError ? error.status : undefined;
      throw new ProviderError(this.name, errorReason(error), status);
    }

    const choice = completion.choices[0];
    if (!choice) {
      throw new ProviderError(this.name, 'openai returned no choices', 502);
    }

    return {
      model: completion.model,
      content: choice.message.content ?? '',
      finishReason: FINISH_REASONS[choice.finish_reason] ?? 'other',
      usage: {
        inputTokens: completion.usage?.prompt_tokens ?? 0,
        outputTokens: completion.usage?.completion_tokens ?? 0,
      },
    };
  }
}
