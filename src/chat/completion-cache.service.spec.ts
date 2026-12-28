import Redis from 'ioredis';
import { CompletionRequest, CompletionResult } from '../providers/llm-provider';
import { completionCacheKey, CompletionCacheService } from './completion-cache.service';

const result: CompletionResult = {
  model: 'gpt-4.1-mini',
  content: 'hello',
  finishReason: 'stop',
  usage: { inputTokens: 1, outputTokens: 1 },
};

describe('completionCacheKey', () => {
  const request: CompletionRequest = {
    model: 'm',
    messages: [{ role: 'user', content: 'hi' }],
  };
  const key = completionCacheKey('client', 'openai', request);

  it('is the same whatever order the message fields come in', () => {
    const reordered = { ...request, messages: [{ content: 'hi', role: 'user' as const }] };

    expect(completionCacheKey('client', 'openai', reordered)).toBe(key);
  });

  it('changes with everything that can change the answer, and with the client', () => {
    const others = [
      completionCacheKey('other', 'openai', request),
      completionCacheKey('client', 'ollama', request),
      completionCacheKey('client', 'openai', { ...request, model: 'n' }),
      completionCacheKey('client', 'openai', { ...request, maxTokens: 5 }),
      completionCacheKey('client', 'openai', { ...request, temperature: 5 }),
      completionCacheKey('client', 'openai', {
        ...request,
        messages: [{ role: 'system', content: 'hi' }],
      }),
    ];

    expect(new Set([key, ...others]).size).toBe(7);
  });
});

describe('CompletionCacheService', () => {
  const redis = { get: jest.fn(), set: jest.fn() };
  const cache = new CompletionCacheService(redis as unknown as Redis);

  beforeEach(() => jest.resetAllMocks());

  it('returns an entry only while it is younger than the max age', async () => {
    redis.get.mockResolvedValue(JSON.stringify({ storedAt: Date.now() - 30_000, result }));

    await expect(cache.get('k', 60)).resolves.toEqual(result);
    await expect(cache.get('k', 20)).resolves.toBeNull();
  });

  it('stores a finished answer with its ttl', async () => {
    await cache.set('k', result, 60);

    expect(redis.set).toHaveBeenCalledWith('k', expect.any(String), 'EX', 60);
  });

  it.each(['length', 'content_filter', 'other'] as const)(
    'does not store an answer that ended with %s',
    async (finishReason) => {
      await cache.set('k', { ...result, finishReason }, 60);

      expect(redis.set).not.toHaveBeenCalled();
    }
  );

  it('treats a redis failure or a broken entry as a miss', async () => {
    redis.get.mockRejectedValueOnce(new Error('redis is down')).mockResolvedValueOnce('{oops');
    redis.set.mockRejectedValue(new Error('redis is down'));

    await expect(cache.get('k', 60)).resolves.toBeNull();
    await expect(cache.get('k', 60)).resolves.toBeNull();
    await expect(cache.set('k', result, 60)).resolves.toBeUndefined();
  });
});
