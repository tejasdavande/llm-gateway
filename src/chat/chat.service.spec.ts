import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LlmProvider } from '../providers/llm-provider';
import { ProviderError } from '../providers/provider.error';
import { ProviderRegistry } from '../providers/provider-registry';
import { PromptService } from '../prompts/prompt.service';
import { ChatService } from './chat.service';
import { CompletionCacheService } from './completion-cache.service';

describe('ChatService', () => {
  let provider: { name: string; enabled: boolean; complete: jest.Mock };
  let anthropic: { name: string; enabled: boolean; complete: jest.Mock };
  let service: ChatService;
  const prompts = { render: jest.fn() };
  const cache = { get: jest.fn(), set: jest.fn() };
  let registry: Pick<ProviderRegistry, 'get' | 'names'>;

  const build = (maxRetries: number, retryBaseMs = 1) => {
    const settings: Record<string, number> = {
      PROVIDER_MAX_RETRIES: maxRetries,
      PROVIDER_RETRY_BASE_MS: retryBaseMs,
    };
    const config = { getOrThrow: (key: string) => settings[key] } as unknown as ConfigService;
    return new ChatService(
      registry as ProviderRegistry,
      cache as unknown as CompletionCacheService,
      prompts as unknown as PromptService,
      config
    );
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
    anthropic = {
      name: 'anthropic',
      enabled: true,
      complete: jest.fn().mockResolvedValue({
        model: 'claude-sonnet-5-5',
        content: 'hi from claude',
        finishReason: 'stop',
        usage: { inputTokens: 2, outputTokens: 3 },
      }),
    };
    registry = {
      get: (name: string) => ({ openai: provider, anthropic })[name] as LlmProvider | undefined,
      names: () => ['openai', 'anthropic'],
    };
    service = build(0);
  });

  it('routes to the provider named in the model id, without the prefix', async () => {
    const result = await service.complete({ ...request, maxTokens: 10 }, 'client');

    expect(provider.complete).toHaveBeenCalledWith({
      model: 'gpt-4.1-mini',
      messages: request.messages,
      maxTokens: 10,
      temperature: undefined,
    });
    expect(result).toMatchObject({ provider: 'openai', content: 'hello', fallbackFrom: [] });
    expect(result.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('rejects an unknown provider', async () => {
    await expect(service.complete({ ...request, model: 'acme/model' }, 'client')).rejects.toThrow(
      new BadRequestException('unknown provider "acme", use one of: openai, anthropic')
    );
  });

  it('rejects a provider that is not configured', async () => {
    provider.enabled = false;

    await expect(service.complete(request, 'client')).rejects.toThrow(
      new BadRequestException('provider "openai" is not configured')
    );
    expect(provider.complete).not.toHaveBeenCalled();
  });

  it.each([400, 404, 422])('passes an upstream %s back as a 400', async (status) => {
    provider.complete.mockRejectedValue(new ProviderError('openai', 'model not found', status));

    await expect(service.complete(request, 'client')).rejects.toThrow(BadRequestException);
  });

  it.each([undefined, 401, 429, 500])('turns upstream status %s into a 502', async (status) => {
    provider.complete.mockRejectedValue(new ProviderError('openai', 'failed', status));

    await expect(service.complete(request, 'client')).rejects.toThrow(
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

      await expect(service.complete(request, 'client')).resolves.toMatchObject({
        content: 'hello',
      });
      expect(provider.complete).toHaveBeenCalledTimes(3);
    });

    it('gives up after the configured number of retries', async () => {
      service = build(2);
      provider.complete.mockRejectedValue(new ProviderError('openai', 'unavailable', 503));

      await expect(service.complete(request, 'client')).rejects.toThrow(BadGatewayException);
      expect(provider.complete).toHaveBeenCalledTimes(3);
    });

    it.each([400, 401, 404])('does not retry a %s', async (status) => {
      service = build(2);
      provider.complete.mockRejectedValue(new ProviderError('openai', 'no', status));

      await expect(service.complete(request, 'client')).rejects.toThrow();
      expect(provider.complete).toHaveBeenCalledTimes(1);
    });

    it('waits before retrying', async () => {
      jest.useFakeTimers();
      service = build(1, 1000);
      provider.complete
        .mockRejectedValueOnce(new ProviderError('openai', 'rate limited', 429))
        .mockResolvedValueOnce(ok);

      const result = service.complete(request, 'client');
      await jest.advanceTimersByTimeAsync(499);
      expect(provider.complete).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(1000);
      await expect(result).resolves.toMatchObject({ content: 'hello' });
      expect(provider.complete).toHaveBeenCalledTimes(2);
    });
  });

  describe('fallbacks', () => {
    const withFallback = { ...request, fallbacks: ['anthropic/claude-sonnet-5-5'] };

    it('does not touch the fallback when the primary answers', async () => {
      await service.complete(withFallback, 'client');

      expect(anthropic.complete).not.toHaveBeenCalled();
    });

    it.each([undefined, 401, 404, 429, 503])(
      'falls back after the primary fails with %s',
      async (status) => {
        provider.complete.mockRejectedValue(new ProviderError('openai', 'failed', status));

        const result = await service.complete(withFallback, 'client');

        expect(anthropic.complete).toHaveBeenCalledWith(
          expect.objectContaining({ model: 'claude-sonnet-5-5', messages: request.messages })
        );
        expect(result).toMatchObject({
          provider: 'anthropic',
          content: 'hi from claude',
          fallbackFrom: ['openai/gpt-4.1-mini'],
        });
      }
    );

    it.each([400, 422])(
      'does not fall back when the request itself is rejected (%s)',
      async (status) => {
        provider.complete.mockRejectedValue(new ProviderError('openai', 'bad request', status));

        await expect(service.complete(withFallback, 'client')).rejects.toThrow(
          new BadRequestException('openai rejected the request: bad request')
        );
        expect(anthropic.complete).not.toHaveBeenCalled();
      }
    );

    it('returns 502 naming every model when all of them fail', async () => {
      provider.complete.mockRejectedValue(new ProviderError('openai', 'down', 503));
      anthropic.complete.mockRejectedValue(new ProviderError('anthropic', 'overloaded', 529));

      await expect(service.complete(withFallback, 'client')).rejects.toThrow(
        new BadGatewayException(
          'all models failed: openai/gpt-4.1-mini, anthropic/claude-sonnet-5-5'
        )
      );
    });

    it('passes an unknown model on the last fallback back as a 400', async () => {
      provider.complete.mockRejectedValue(new ProviderError('openai', 'down', 503));
      anthropic.complete.mockRejectedValue(new ProviderError('anthropic', 'no such model', 404));

      await expect(service.complete(withFallback, 'client')).rejects.toThrow(
        new BadRequestException('anthropic rejected the request: no such model')
      );
    });

    it('checks every fallback before calling anything', async () => {
      anthropic.enabled = false;

      await expect(service.complete(withFallback, 'client')).rejects.toThrow(
        new BadRequestException('provider "anthropic" is not configured')
      );
      await expect(
        service.complete({ ...request, fallbacks: ['acme/model'] }, 'client')
      ).rejects.toThrow(BadRequestException);
      expect(provider.complete).not.toHaveBeenCalled();
    });

    it('can fall back to another model of the same provider', async () => {
      provider.complete
        .mockRejectedValueOnce(new ProviderError('openai', 'no such model', 404))
        .mockResolvedValueOnce({
          model: 'gpt-4.1',
          content: 'hello',
          finishReason: 'stop',
          usage: { inputTokens: 1, outputTokens: 1 },
        });

      const result = await service.complete(
        { ...request, fallbacks: ['openai/gpt-4.1'] },
        'client'
      );

      expect(provider.complete).toHaveBeenLastCalledWith(
        expect.objectContaining({ model: 'gpt-4.1' })
      );
      expect(result).toMatchObject({ model: 'gpt-4.1', fallbackFrom: ['openai/gpt-4.1-mini'] });
    });
  });
});
