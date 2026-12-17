import { LlmProvider } from './llm-provider';

export class ProviderRegistry {
  private readonly providers: Map<string, LlmProvider>;

  constructor(providers: LlmProvider[]) {
    this.providers = new Map(providers.map((provider) => [provider.name, provider]));
  }

  get(name: string): LlmProvider | undefined {
    return this.providers.get(name);
  }

  names(): string[] {
    return [...this.providers.keys()];
  }
}
