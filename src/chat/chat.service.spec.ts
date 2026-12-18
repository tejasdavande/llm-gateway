import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LlmProvider } from '../providers/llm-provider';
import { ProviderError } from '../providers/provider.error';
import { ProviderRegistry } from '../providers/provider-registry';
import { ChatService } from './chat.service';

describe('ChatService', () => {
  let provider: { name: string; enabled: boolean; complete: jest.Mock };
  let service: ChatService;
  let registry: Pick<ProviderRegistry, 'get' | 'names'>;

  const build = (maxRetries: number, retryBaseMs = 1) => {
    const settings: Record<string, number> = {
      PROVIDER_MAX_RETRIES: maxRetries,
      PROVIDER_RETRY_BASE_MS: retryBaseMs,
    };
    const config = { getOrThrow: (key: string) => settings[key] } as unknown as ConfigService;
    return new ChatService(registry as ProviderRegistry, config);
  };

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
    registry = {
      get: (name: string) => (name === 'openai' ? (provider as LlmProvider) : undefined),
      names: () => ['openai', 'anthropic'],
    };
    service = build(0);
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

  describe('retries', () => {
    const ok = {
      model: 'gpt-4.1-mini',
      content: 'hello',
      finishReason: 'stop',
      usage: { inputTokens: 1, outputTokens: 1 },
    };

    afterEach(() => jest.useRealTimers());

    it('retries retryable failures until one succeeds', async () => {
      service = build(2);
      provider.complete
        .mockRejectedValueOnce(new ProviderError('openai', 'unavailable', 503))
        .mockRejectedValueOnce(new ProviderError('openai', 'connection reset'))
        .mockResolvedValueOnce(ok);

      await expect(service.complete(request)).resolves.toMatchObject({ content: 'hello' });
      expect(provider.complete).toHaveBeenCalledTimes(3);
    });

    it('gives up after the configured number of retries', async () => {
      service = build(2);
      provider.complete.mockRejectedValue(new ProviderError('openai', 'unavailable', 503));

      await expect(service.complete(request)).rejects.toThrow(BadGatewayException);
      expect(provider.complete).toHaveBeenCalledTimes(3);
    });

    it.each([400, 401, 404])('does not retry a %s', async (status) => {
      service = build(2);
      provider.complete.mockRejectedValue(new ProviderError('openai', 'no', status));

      await expect(service.complete(request)).rejects.toThrow();
      expect(provider.complete).toHaveBeenCalledTimes(1);
    });

    it('waits before retrying', async () => {
      jest.useFakeTimers();
      service = build(1, 1000);
      provider.complete
        .mockRejectedValueOnce(new ProviderError('openai', 'rate limited', 429))
        .mockResolvedValueOnce(ok);

      const result = service.complete(request);
      await jest.advanceTimersByTimeAsync(499);
      expect(provider.complete).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(1000);
      await expect(result).resolves.toMatchObject({ content: 'hello' });
      expect(provider.complete).toHaveBeenCalledTimes(2);
    });
  });
});
