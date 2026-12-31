import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { AnthropicProvider } from '../src/providers/anthropic.provider';
import { CompletionStreamEvent, LlmProvider } from '../src/providers/llm-provider';
import { OpenAiCompatibleProvider } from '../src/providers/openai-compatible.provider';
import { FakeAnthropic } from './fake-anthropic';
import { FakeOpenAi } from './fake-openai';

describe('Provider streams through the real SDKs (e2e)', () => {
  const fake = new FakeOpenAi();
  const claude = new FakeAnthropic();
  const request = { model: 'm', messages: [{ role: 'user' as const, content: 'hi there' }] };
  let openai: OpenAiCompatibleProvider;
  let anthropic: AnthropicProvider;

  const read = async (provider: LlmProvider, signal = new AbortController().signal) => {
    const events: CompletionStreamEvent[] = [];
    let error: unknown = null;
    try {
      for await (const event of provider.stream(request, signal)) {
        events.push(event);
      }
    } catch (caught) {
      error = caught;
    }
    const text = events.map((event) => (event.type === 'text' ? event.text : '')).join('');
    return { events, text, error };
  };

  beforeAll(async () => {
    await Promise.all([fake.start(), claude.start()]);
    openai = new OpenAiCompatibleProvider(
      'openai',
      new OpenAI({ apiKey: 'sk-test', baseURL: fake.baseUrl, maxRetries: 0, timeout: 300 })
    );
    anthropic = new AnthropicProvider(
      new Anthropic({ apiKey: 'sk-test', baseURL: claude.baseUrl, maxRetries: 0, timeout: 300 }),
      { getOrThrow: () => 4096 } as unknown as ConfigService
    );
  });

  afterAll(() => Promise.all([fake.stop(), claude.stop()]));

  it('streams text from openai and asks for the usage', async () => {
    const { events, text, error } = await read(openai);

    expect(error).toBeNull();
    expect(events[0]).toEqual({ type: 'start', model: 'm-fake' });
    expect(events).toHaveLength(7);
    expect(text).toBe('Hello from the fake model.');
    expect(events.at(-1)).toEqual({
      type: 'end',
      finishReason: 'stop',
      usage: { inputTokens: 2, outputTokens: 5 },
    });
  });

  it('streams text from anthropic with the final output count', async () => {
    const { events, text, error } = await read(anthropic);

    expect(error).toBeNull();
    expect(events[0]).toEqual({ type: 'start', model: 'm-fake', inputTokens: 2 });
    expect(text).toBe('Hello from the fake Claude.');
    expect(events.at(-1)).toEqual({
      type: 'end',
      finishReason: 'stop',
      usage: { inputTokens: 2, outputTokens: 5 },
    });
  });

  it('keeps the status of a refused stream', async () => {
    fake.failNext(429);

    expect((await read(openai)).error).toMatchObject({ status: 429, retryable: true });
  });

  it('fails as retryable when the connection drops or anthropic reports an overload', async () => {
    fake.breakNextStream(2);
    claude.overloadNextStream();

    const broken = await read(openai);
    const overloaded = await read(anthropic);

    expect(broken.text).toBe('Hello from ');
    expect(broken.error).toMatchObject({ provider: 'openai', retryable: true });
    expect(overloaded.text).toBe('');
    expect(overloaded.error).toMatchObject({ provider: 'anthropic', retryable: true });
  });

  it('gives up on a stream that goes quiet', async () => {
    const aborted = fake.abortedStreams;
    fake.stallNextStream(1);

    const { text, error } = await read(openai);

    expect(text).toBe('Hello ');
    expect(error).toMatchObject({ message: 'stream sent nothing for 300ms', retryable: true });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fake.abortedStreams).toBe(aborted + 1);
  });

  it('never reports an aborted stream as finished', async () => {
    const abort = new AbortController();
    fake.stallNextStream(1);
    setTimeout(() => abort.abort(), 50);

    const { events, error } = await read(openai, abort.signal);

    expect(events.some((event) => event.type === 'end')).toBe(false);
    expect(error).toMatchObject({ provider: 'openai' });
  });
});
