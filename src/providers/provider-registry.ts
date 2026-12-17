import { Injectable } from '@nestjs/common';
import { AnthropicProvider } from './anthropic.provider';
import { LlmProvider } from './llm-provider';
import { OpenAiProvider } from './openai.provider';

@Injectable()
export class ProviderRegistry {
  private readonly providers: Map<string, LlmProvider>;

  constructor(openAi: OpenAiProvider, anthropic: AnthropicProvider) {
    this.providers = new Map<string, LlmProvider>([
      [openAi.name, openAi],
      [anthropic.name, anthropic],
    ]);
  }

  get(name: string): LlmProvider | undefined {
    return this.providers.get(name);
  }
}
