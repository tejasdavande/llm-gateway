import OpenAI from 'openai';
import { OpenAiProvider } from './openai.provider';
import { ProviderError } from './provider.error';

describe('OpenAiProvider', () => {
  let create: jest.Mock;
  let provider: OpenAiProvider;

  const completion = (overrides: Partial<OpenAI.ChatCompletion.Choice> = {}) => ({
    id: 'chatcmpl-1',
    model: 'gpt-4.1-mini-2025-04-14',
    choices: [
      {
        index: 0,
        finish_reason: 'stop',
        message: { role: 'assistant', content: 'hello' },
        ...overrides,
      },
    ],
    usage: { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15 },
  });

  beforeEach(() => {
    create = jest.fn().mockResolvedValue(completion());
    provider = new OpenAiProvider({ chat: { completions: { create } } } as unknown as OpenAI);
  });

  it('sends the request in openai terms and maps the reply', async () => {
    const result = await provider.complete({
      model: 'gpt-4.1-mini',
      messages: [{ role: 'user', content: 'hi' }],
      maxTokens: 50,
      temperature: 0.2,
    });

    expect(create).toHaveBeenCalledWith({
      model: 'gpt-4.1-mini',
      messages: [{ role: 'user', content: 'hi' }],
      max_completion_tokens: 50,
      temperature: 0.2,
    });
    expect(result).toEqual({
      model: 'gpt-4.1-mini-2025-04-14',
      content: 'hello',
      finishReason: 'stop',
      usage: { inputTokens: 12, outputTokens: 3 },
    });
  });

  it.each([
    ['length', 'length'],
    ['content_filter', 'content_filter'],
    ['tool_calls', 'other'],
  ])('maps finish reason %s to %s', async (upstream, expected) => {
    create.mockResolvedValue(
      completion({ finish_reason: upstream as OpenAI.ChatCompletion.Choice['finish_reason'] })
    );

    const result = await provider.complete({ model: 'm', messages: [] });

    expect(result.finishReason).toBe(expected);
  });

  it('returns empty content when the model sends none', async () => {
    create.mockResolvedValue(
      completion({ message: { role: 'assistant', content: null, refusal: 'no' } })
    );

    await expect(provider.complete({ model: 'm', messages: [] })).resolves.toMatchObject({
      content: '',
    });
  });

  it('wraps api errors with their status', async () => {
    create.mockRejectedValue(
      new OpenAI.APIError(429, { message: 'slow down' }, 'slow down', new Headers())
    );

    const error = await provider.complete({ model: 'm', messages: [] }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ provider: 'openai', status: 429, retryable: true });
  });

  it('treats a connection error as retryable', async () => {
    create.mockRejectedValue(new OpenAI.APIConnectionError({ message: 'Connection error.' }));

    await expect(provider.complete({ model: 'm', messages: [] })).rejects.toMatchObject({
      status: undefined,
      retryable: true,
    });
  });

  it('is disabled without a client', async () => {
    const disabled = new OpenAiProvider(null);

    expect(disabled.enabled).toBe(false);
    await expect(disabled.complete({ model: 'm', messages: [] })).rejects.toBeInstanceOf(
      ProviderError
    );
  });
});
