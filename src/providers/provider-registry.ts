import { Injectable } from '@nestjs/common';
import { LlmProvider } from './llm-provider';
import { OpenAiProvider } from './openai.provider';

@Injectable()
export class ProviderRegistry {
  private readonly providers: Map<string, LlmProvider>;

  constructor(openAi: OpenAiProvider) {
    this.providers = new Map([[openAi.name, openAi]]);
  }

  get(name: string): LlmProvider | undefined {
    return this.providers.get(name);
  }
}
