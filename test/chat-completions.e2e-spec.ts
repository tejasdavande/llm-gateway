import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { ApiKeyService } from '../src/api-keys/api-key.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { OLLAMA_CLIENT } from '../src/providers/provider-tokens';
import { setupApp } from '../src/setup-app';
import { DEFAULT_FAKE_CLAUDE_ANSWER, FakeAnthropic } from './fake-anthropic';
import { DEFAULT_FAKE_ANSWER, FakeOpenAi } from './fake-openai';

describe('POST /v1/chat/completions (e2e)', () => {
  const fake = new FakeOpenAi();
  const claude = new FakeAnthropic();
  const ollama = new FakeOpenAi();
  let app: NestExpressApplication;
  let apiKey: { id: string; token: string };

  const complete = (body: object) =>
    request(app.getHttpServer())
      .post('/v1/chat/completions')
      .set('authorization', `Bearer ${apiKey.token}`)
      .send(body);

  beforeAll(async () => {
    await Promise.all([fake.start(), claude.start(), ollama.start()]);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OpenAI)
      .useValue(new OpenAI({ apiKey: 'sk-test', baseURL: fake.baseUrl, maxRetries: 0 }))
      .overrideProvider(Anthropic)
      .useValue(new Anthropic({ apiKey: 'sk-ant-test', baseURL: claude.baseUrl, maxRetries: 0 }))
      .overrideProvider(OLLAMA_CLIENT)
      .useValue(new OpenAI({ apiKey: 'ollama', baseURL: ollama.baseUrl, maxRetries: 0 }))
      .compile();

    app = moduleRef.createNestApplication<NestExpressApplication>();
    setupApp(app);
    await app.init();

    const created = await app.get(ApiKeyService).create({ name: 'chat-completions-e2e' });
    apiKey = { id: created.apiKey.id, token: created.token };
  });

  afterAll(async () => {
    await app.get(PrismaService).apiKey.delete({ where: { id: apiKey.id } });
    await app.close();
    await Promise.all([fake.stop(), claude.stop(), ollama.stop()]);
  });

  it('answers through openai and reports token usage', async () => {
    const res = await complete({
      model: 'openai/gpt-4.1-mini',
      messages: [
        { role: 'system', content: 'Be brief.' },
        { role: 'user', content: 'Say hello' },
      ],
      maxTokens: 64,
      temperature: 0,
    }).expect(200);

    expect(res.body).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      provider: 'openai',
      model: 'gpt-4.1-mini-fake',
      content: DEFAULT_FAKE_ANSWER,
      finishReason: 'stop',
      usage: { inputTokens: 4, outputTokens: 5 },
      fallbackFrom: [],
      cached: false,
      prompt: null,
    });
    expect(fake.chatRequests.at(-1)).toEqual({
      model: 'gpt-4.1-mini',
      messages: [
        { role: 'system', content: 'Be brief.' },
        { role: 'user', content: 'Say hello' },
      ],
      max_completion_tokens: 64,
      temperature: 0,
    });
  });

  it('accepts a prompt as long as a message may be, and refuses a body over 5 MB', async () => {
    const ask = (length: number) =>
      complete({
        model: 'openai/gpt-4.1-mini',
        messages: [{ role: 'user', content: 'a'.repeat(length) }],
      });

    await ask(200_000).expect(200);
    expect(fake.chatRequests.at(-1)?.messages[0].content).toHaveLength(200_000);
    await ask(5 * 1024 * 1024).expect(413);
  });

  it('answers through anthropic in the same response shape', async () => {
    const res = await complete({
      model: 'anthropic/claude-sonnet-5-5',
      messages: [
        { role: 'system', content: 'Be brief.' },
        { role: 'user', content: 'Say hello' },
      ],
      temperature: 0.5,
    }).expect(200);

    expect(res.body).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      provider: 'anthropic',
      model: 'claude-sonnet-5-5-fake',
      content: DEFAULT_FAKE_CLAUDE_ANSWER,
      finishReason: 'stop',
      usage: { inputTokens: 4, outputTokens: 5 },
      fallbackFrom: [],
      cached: false,
      prompt: null,
    });
    expect(claude.requests.at(-1)).toEqual({
      model: 'claude-sonnet-5-5',
      max_tokens: 4096,
      system: 'Be brief.',
      messages: [{ role: 'user', content: 'Say hello' }],
    });
  });

  it('returns 502 when anthropic stays overloaded through every retry', async () => {
    claude.failNext(529, 529, 529);
    const before = claude.requests.length;

    const res = await complete({
      model: 'anthropic/claude-sonnet-5-5',
      messages: [{ role: 'user', content: 'hi' }],
    }).expect(502);

    expect(res.body.message).toBe('anthropic request failed');
    expect(claude.requests).toHaveLength(before + 3);
  });

  it('answers through ollama with max_tokens', async () => {
    const res = await complete({
      model: 'ollama/llama3.2:3b',
      messages: [{ role: 'user', content: 'Say hello' }],
      maxTokens: 32,
    }).expect(200);

    expect(res.body).toMatchObject({
      provider: 'ollama',
      model: 'llama3.2:3b-fake',
      content: DEFAULT_FAKE_ANSWER,
      usage: { inputTokens: 2, outputTokens: 5 },
    });
    expect(ollama.chatRequests.at(-1)).toEqual({
      model: 'llama3.2:3b',
      messages: [{ role: 'user', content: 'Say hello' }],
      max_tokens: 32,
    });
  });

  it('passes an ollama model that is not pulled back as a 400', async () => {
    ollama.failNext(404);

    const res = await complete({
      model: 'ollama/not-pulled:1b',
      messages: [{ role: 'user', content: 'hi' }],
    }).expect(400);

    expect(res.body.message).toMatch(/^ollama rejected the request: 404/);
  });

  it('retries a failed openai call and answers', async () => {
    fake.failNext(503, 429);
    const before = fake.chatRequests.length;

    const res = await complete({
      model: 'openai/gpt-4.1-mini',
      messages: [{ role: 'user', content: 'hi' }],
    }).expect(200);

    expect(res.body.content).toBe(DEFAULT_FAKE_ANSWER);
    expect(fake.chatRequests).toHaveLength(before + 3);
  });

  it('returns 502 once openai fails every retry', async () => {
    fake.failNext(500, 500, 500);
    const before = fake.chatRequests.length;

    const res = await complete({
      model: 'openai/gpt-4.1-mini',
      messages: [{ role: 'user', content: 'hi' }],
    }).expect(502);

    expect(res.body.message).toBe('openai request failed');
    expect(fake.chatRequests).toHaveLength(before + 3);
  });

  it('does not retry when openai rejects the gateway key', async () => {
    fake.failNext(401);
    const before = fake.chatRequests.length;

    await complete({
      model: 'openai/gpt-4.1-mini',
      messages: [{ role: 'user', content: 'hi' }],
    }).expect(502);

    expect(fake.chatRequests).toHaveLength(before + 1);
  });

  it('passes a request openai rejects back as a 400', async () => {
    fake.failNext(404);
    const before = fake.chatRequests.length;

    const res = await complete({
      model: 'openai/no-such-model',
      messages: [{ role: 'user', content: 'hi' }],
    }).expect(400);

    expect(res.body.message).toMatch(/^openai rejected the request: 404/);
    expect(fake.chatRequests).toHaveLength(before + 1);
  });

  it('falls back to anthropic once openai fails every retry', async () => {
    fake.failNext(503, 503, 503);
    const before = { openai: fake.chatRequests.length, claude: claude.requests.length };

    const res = await complete({
      model: 'openai/gpt-4.1-mini',
      fallbacks: ['anthropic/claude-sonnet-5-5'],
      messages: [{ role: 'user', content: 'hi' }],
    }).expect(200);

    expect(res.body).toMatchObject({
      provider: 'anthropic',
      model: 'claude-sonnet-5-5-fake',
      content: DEFAULT_FAKE_CLAUDE_ANSWER,
      fallbackFrom: ['openai/gpt-4.1-mini'],
    });
    expect(fake.chatRequests).toHaveLength(before.openai + 3);
    expect(claude.requests).toHaveLength(before.claude + 1);
  });

  it('falls back from a model ollama has not pulled', async () => {
    ollama.failNext(404);

    const res = await complete({
      model: 'ollama/llama3.2:3b',
      fallbacks: ['openai/gpt-4.1-mini'],
      messages: [{ role: 'user', content: 'hi' }],
    }).expect(200);

    expect(res.body).toMatchObject({ provider: 'openai', fallbackFrom: ['ollama/llama3.2:3b'] });
  });

  it('does not fall back when openai rejects the request itself', async () => {
    fake.failNext(400);
    const before = claude.requests.length;

    const res = await complete({
      model: 'openai/gpt-4.1-mini',
      fallbacks: ['anthropic/claude-sonnet-5-5'],
      messages: [{ role: 'user', content: 'hi' }],
    }).expect(400);

    expect(res.body.message).toMatch(/^openai rejected the request: 400/);
    expect(claude.requests).toHaveLength(before);
  });

  it('returns 502 naming every model when the whole chain fails', async () => {
    fake.failNext(401);
    claude.failNext(529, 529, 529);

    const res = await complete({
      model: 'openai/gpt-4.1-mini',
      fallbacks: ['anthropic/claude-sonnet-5-5'],
      messages: [{ role: 'user', content: 'hi' }],
    }).expect(502);

    expect(res.body.message).toBe(
      'all models failed: openai/gpt-4.1-mini, anthropic/claude-sonnet-5-5'
    );
  });

  it.each([
    ['more than three', ['openai/a', 'openai/b', 'openai/c', 'openai/d']],
    ['duplicates', ['openai/a', 'openai/a']],
    ['no provider prefix', ['gpt-4.1']],
    ['an unknown provider', ['acme/model']],
  ])('rejects fallbacks with %s without calling anything', async (_case, fallbacks) => {
    const before = fake.chatRequests.length;

    await complete({
      model: 'openai/gpt-4.1-mini',
      fallbacks,
      messages: [{ role: 'user', content: 'hi' }],
    }).expect(400);

    expect(fake.chatRequests).toHaveLength(before);
  });

  it('rejects an unknown provider without calling anything', async () => {
    const before = fake.chatRequests.length;

    const res = await complete({
      model: 'acme/model',
      messages: [{ role: 'user', content: 'hi' }],
    }).expect(400);

    expect(res.body.message).toBe('unknown provider "acme", use one of: openai, anthropic, ollama');

    expect(fake.chatRequests).toHaveLength(before);
  });

  it.each([
    ['no provider prefix', { model: 'gpt-4.1-mini', messages: [{ role: 'user', content: 'hi' }] }],
    ['no messages', { model: 'openai/gpt-4.1-mini', messages: [] }],
    ['a bad role', { model: 'openai/gpt-4.1-mini', messages: [{ role: 'tool', content: 'hi' }] }],
    [
      'a temperature above 2',
      { model: 'openai/gpt-4.1-mini', messages: [{ role: 'user', content: 'hi' }], temperature: 3 },
    ],
    [
      'a fractional maxTokens',
      { model: 'openai/gpt-4.1-mini', messages: [{ role: 'user', content: 'hi' }], maxTokens: 1.5 },
    ],
  ])('rejects %s', async (_, body) => {
    await complete(body).expect(400);
  });
});
