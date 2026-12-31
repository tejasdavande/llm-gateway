import { LlmProvider } from './llm-provider';
import { ProviderRegistry } from './provider-registry';

describe('ProviderRegistry', () => {
  const provider = (name: string) =>
    ({ name, enabled: true, complete: jest.fn(), stream: jest.fn() }) as LlmProvider;

  it('finds providers by name', () => {
    const openAi = provider('openai');
    const registry = new ProviderRegistry([openAi, provider('ollama')]);

    expect(registry.get('openai')).toBe(openAi);
    expect(registry.get('acme')).toBeUndefined();
    expect(registry.names()).toEqual(['openai', 'ollama']);
  });
});
