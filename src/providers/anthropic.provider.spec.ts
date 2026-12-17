import Anthropic from '@anthropic-ai/sdk';
import { ConfigService } from '@nestjs/config';
import { AnthropicProvider } from './anthropic.provider';
import { ProviderError } from './provider.error';

describe('AnthropicProvider', () => {
  let create: jest.Mock;
  let provider: AnthropicProvider;
  const config = { getOrThrow: () => 4096 } as unknown as ConfigService;

  const reply = (overrides: Partial<Anthropic.Message> = {}) => ({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-5',
    content: [{ type: 'text', text: 'hello', citations: null }],
    stop_reason: 'end_turn',
    usage: {
      input_tokens: 10,
      output_tokens: 2,
      cache_creation_input_tokens: null,
      cache_read_input_tokens: null,
    },
    ...overrides,
  });

  beforeEach(() => {
    create = jest.fn().mockResolvedValue(reply());
    provider = new AnthropicProvider({ messages: { create } } as unknown as Anthropic, config);
  });

  it('moves system messages into system, drops temperature and maps the reply', async () => {
    const result = await provider.complete({
      model: 'claude-sonnet-5-5',
      messages: [
        { role: 'system', content: 'Be brief.' },
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: 'hello' },
        { role: 'system', content: 'Answer in English.' },
        { role: 'user', content: 'again' },
      ],
      maxTokens: 50,
      temperature: 0.2,
    });

    expect(create).toHaveBeenCalledWith({
      model: 'claude-sonnet-5-5',
      max_tokens: 50,
      system: 'Be brief.\n\nAnswer in English.',
      messages: [
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: 'hello' },
        { role: 'user', content: 'again' },
      ],
    });
    expect(result).toEqual({
      model: 'claude-sonnet-5-5',
      content: 'hello',
      finishReason: 'stop',
      usage: { inputTokens: 10, outputTokens: 2 },
    });
  });

  it('uses the configured max tokens and sends no system field without system messages', async () => {
    await provider.complete({ model: 'm', messages: [{ role: 'user', content: 'hi' }] });

    expect(create).toHaveBeenCalledWith({
      model: 'm',
      max_tokens: 4096,
      messages: [{ role: 'user', content: 'hi' }],
    });
  });

  it('joins text blocks and skips the others', async () => {
    create.mockResolvedValue(
      reply({
        content: [
          { type: 'thinking', thinking: '...', signature: 's' },
          { type: 'text', text: 'Hello, ', citations: null },
          { type: 'text', text: 'world.', citations: null },
        ] as Anthropic.ContentBlock[],
      })
    );

    await expect(provider.complete({ model: 'm', messages: [] })).resolves.toMatchObject({
      content: 'Hello, world.',
    });
  });

  it('counts cached input tokens as input', async () => {
    create.mockResolvedValue(
      reply({
        usage: {
          input_tokens: 5,
          output_tokens: 2,
          cache_creation_input_tokens: 100,
          cache_read_input_tokens: 1000,
        } as Anthropic.Usage,
      })
    );

    await expect(provider.complete({ model: 'm', messages: [] })).resolves.toMatchObject({
      usage: { inputTokens: 1105, outputTokens: 2 },
    });
  });

  it.each([
    ['stop_sequence', 'stop'],
    ['max_tokens', 'length'],
    ['model_context_window_exceeded', 'length'],
    ['refusal', 'content_filter'],
    ['tool_use', 'other'],
    [null, 'other'],
  ])('maps stop reason %s to %s', async (stopReason, expected) => {
    create.mockResolvedValue(reply({ stop_reason: stopReason as Anthropic.StopReason | null }));

    const result = await provider.complete({ model: 'm', messages: [] });

    expect(result.finishReason).toBe(expected);
  });

  it('wraps api errors with their status, overloaded counts as retryable', async () => {
    create.mockRejectedValue(
      new Anthropic.APIError(529, { type: 'overloaded_error' }, 'Overloaded', new Headers())
    );

    const error = await provider.complete({ model: 'm', messages: [] }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ provider: 'anthropic', status: 529, retryable: true });
  });

  it('is disabled without a client', () => {
    expect(new AnthropicProvider(null, config).enabled).toBe(false);
  });
});
