import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { LlmProvider } from '../providers/llm-provider';
import { ProviderError } from '../providers/provider.error';
import { ProviderRegistry } from '../providers/provider-registry';
import { ChatService } from './chat.service';

describe('ChatService', () => {
  let provider: { name: string; enabled: boolean; complete: jest.Mock };
  let service: ChatService;

  const request = {
    model: 'openai/gpt-4.1-mini',
    messages: [{ role: 'user' as const, content: 'hi' }],
  };

  beforeEach(() => {
    provider = {
      name: 'openai',
      enabled: true,
      complete: jest.fn().mockResolvedValue({
        model: 'gpt-4.1-mini',
        content: 'hello',
        finishReason: 'stop',
        usage: { inputTokens: 1, outputTokens: 1 },
      }),
    };
    const registry = {
      get: (name: string) => (name === 'openai' ? (provider as LlmProvider) : undefined),
      names: () => ['openai', 'anthropic'],
    };
    service = new ChatService(registry as ProviderRegistry);
  });

  it('routes to the provider named in the model id, without the prefix', async () => {
    const result = await service.complete({ ...request, maxTokens: 10 });

    expect(provider.complete).toHaveBeenCalledWith({
      model: 'gpt-4.1-mini',
      messages: request.messages,
      maxTokens: 10,
      temperature: undefined,
    });
    expect(result).toMatchObject({ provider: 'openai', content: 'hello' });
    expect(result.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('rejects an unknown provider', async () => {
    await expect(service.complete({ ...request, model: 'acme/model' })).rejects.toThrow(
      new BadRequestException('unknown provider "acme", use one of: openai, anthropic')
    );
  });

  it('rejects a provider that is not configured', async () => {
    provider.enabled = false;

    await expect(service.complete(request)).rejects.toThrow(
      new BadRequestException('provider "openai" is not configured')
    );
    expect(provider.complete).not.toHaveBeenCalled();
  });

  it.each([400, 404, 422])('passes an upstream %s back as a 400', async (status) => {
    provider.complete.mockRejectedValue(new ProviderError('openai', 'model not found', status));

    await expect(service.complete(request)).rejects.toThrow(BadRequestException);
  });

  it.each([undefined, 401, 429, 500])('turns upstream status %s into a 502', async (status) => {
    provider.complete.mockRejectedValue(new ProviderError('openai', 'failed', status));

    await expect(service.complete(request)).rejects.toThrow(
      new BadGatewayException('openai request failed')
    );
  });
});
