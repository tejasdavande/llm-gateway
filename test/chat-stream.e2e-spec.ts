import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import Anthropic from '@anthropic-ai/sdk';
import { AddressInfo } from 'node:net';
import Redis from 'ioredis';
import OpenAI from 'openai';
import request from 'supertest';
import { ApiKeyService } from '../src/api-keys/api-key.service';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { DEFAULT_FAKE_CLAUDE_ANSWER, FakeAnthropic } from './fake-anthropic';
import { DEFAULT_FAKE_ANSWER, FakeOpenAi } from './fake-openai';

interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

const parse = (body: string): SseEvent[] =>
  body
    .split('\n\n')
    .filter(Boolean)
    .map((block) => {
      const [event, data] = block.split('\n');
      return { event: event.slice(7), data: JSON.parse(data.slice(6)) };
    });

const textOf = (events: SseEvent[]) =>
  events.map(({ event, data }) => (event === 'delta' ? data.text : '')).join('');

describe('Streamed chat completions (e2e)', () => {
  const fake = new FakeOpenAi();
  const claude = new FakeAnthropic();
  const createdIds: string[] = [];
  let app: NestExpressApplication;
  let url: string;
  let key: { id: string; token: string };

  const open = (body: object = {}, signal?: AbortSignal) =>
    fetch(`${url}/v1/chat/completions/stream`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key.token}` },
      body: JSON.stringify({
        model: 'openai/gpt-4.1-mini',
        messages: [{ role: 'user', content: 'hi there' }],
        ...body,
      }),
      signal,
    });

  const stream = async (body: object = {}) => parse(await (await open(body)).text());

  const admin = async (path: string) => {
    const res = await request(app.getHttpServer())
      .get(`/admin/api-keys/${key.id}/${path}`)
      .set('authorization', `Bearer ${process.env.ADMIN_API_KEY}`)
      .expect(200);
    return res.body;
  };

  const records = async () => (await admin('completions')).completions;

  beforeAll(async () => {
    await Promise.all([fake.start(), claude.start()]);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OpenAI)
      .useValue(new OpenAI({ apiKey: 'sk-test', baseURL: fake.baseUrl, maxRetries: 0 }))
      .overrideProvider(Anthropic)
      .useValue(new Anthropic({ apiKey: 'sk-ant-test', baseURL: claude.baseUrl, maxRetries: 0 }))
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    setupApp(app);
    await app.listen(0);
    const { port } = app.getHttpServer().address() as AddressInfo;
    url = `http://127.0.0.1:${port}`;
    while (app.get(Redis).status !== 'ready') {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  });

  beforeEach(async () => {
    const created = await app.get(ApiKeyService).create({ name: 'chat-stream-e2e' });
    key = { id: created.apiKey.id, token: created.token };
    createdIds.push(key.id);
  });

  afterAll(async () => {
    const redis = app.get(Redis);
    for (const id of createdIds) {
      const keys = [
        ...(await redis.keys(`completion:${id}:*`)),
        ...(await redis.keys(`tokens:${id}:*`)),
      ];
      if (keys.length > 0) {
        await redis.del(keys);
      }
    }
    await app.get(PrismaService).apiKey.deleteMany({ where: { id: { in: createdIds } } });
    await app.close();
    await Promise.all([fake.stop(), claude.stop()]);
  });

  it('streams the answer, then records it like any other', async () => {
    const res = await open();
    const events = parse(await res.text());

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    expect(events.map(({ event }) => event)).toEqual(['start', ...Array(5).fill('delta'), 'done']);
    expect(events[0].data).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      provider: 'openai',
      fallbackFrom: [],
      cached: false,
      prompt: null,
    });
    expect(textOf(events)).toBe(DEFAULT_FAKE_ANSWER);
    const usage = { inputTokens: 2, outputTokens: 5 };
    expect(events.at(-1)?.data).toEqual({
      model: 'gpt-4.1-mini-fake',
      finishReason: 'stop',
      usage,
    });
    expect(await records()).toEqual([
      expect.objectContaining({ id: events[0].data.id, usage, interrupted: false, cached: false }),
    ]);
    expect((await admin('usage')).tokensUsed).toBe(7);
  });

  it('answers with plain json errors before the stream starts', async () => {
    fake.failNext(400);

    const rejected = await open();
    const invalid = await open({ messages: [] });

    expect(rejected.status).toBe(400);
    expect(((await rejected.json()) as { message: string }).message).toContain('openai rejected');
    expect(invalid.status).toBe(400);
    expect(await records()).toEqual([]);
  });

  it('retries a stream that breaks before any text', async () => {
    const calls = fake.chatRequests.length;
    fake.breakNextStream(0);

    expect(textOf(await stream())).toBe(DEFAULT_FAKE_ANSWER);
    expect(fake.chatRequests).toHaveLength(calls + 2);
  });

  it('falls back when a provider reports an overload inside the stream', async () => {
    for (let i = 0; i < 3; i++) {
      claude.overloadNextStream();
    }

    const events = await stream({
      model: 'anthropic/claude-sonnet-5-5',
      fallbacks: ['openai/gpt-4.1-mini'],
    });

    expect(events[0].data).toMatchObject({
      provider: 'openai',
      fallbackFrom: ['anthropic/claude-sonnet-5-5'],
    });
    expect(textOf(events)).toBe(DEFAULT_FAKE_ANSWER);
  });

  it('ends with an error event when the stream breaks midway, without another try', async () => {
    const calls = fake.chatRequests.length;
    fake.breakNextStream(2);

    const events = await stream({
      fallbacks: ['anthropic/claude-sonnet-5-5'],
      cacheSeconds: 60,
    });

    expect(textOf(events)).toBe('Hello from ');
    expect(events.at(-1)).toEqual({ event: 'error', data: { message: 'openai stream failed' } });
    expect(fake.chatRequests).toHaveLength(calls + 1);
    // Estimated from the length: 8 characters in, 11 out.
    expect(await records()).toEqual([
      expect.objectContaining({ interrupted: true, usage: { inputTokens: 2, outputTokens: 3 } }),
    ]);
    expect((await stream({ cacheSeconds: 60 }))[0].data.cached).toBe(false);
  });

  it('stops the provider and still counts the tokens when the client leaves', async () => {
    const aborted = fake.abortedStreams;
    const client = new AbortController();
    fake.stallNextStream(2);
    const res = await open({}, client.signal);
    await res.body!.getReader().read();

    client.abort();

    for (let i = 0; i < 100 && (await records()).length === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    expect(fake.abortedStreams).toBe(aborted + 1);
    expect(await records()).toEqual([expect.objectContaining({ interrupted: true })]);
    expect((await admin('usage')).tokensUsed).toBe(5);
  });

  it('shares the cache with the plain endpoint, both ways', async () => {
    const body = { model: 'anthropic/claude-sonnet-5-5', cacheSeconds: 60 };
    await stream(body);
    const calls = claude.requests.length;

    const plain = await request(app.getHttpServer())
      .post('/v1/chat/completions')
      .set('authorization', `Bearer ${key.token}`)
      .send({ ...body, messages: [{ role: 'user', content: 'hi there' }] })
      .expect(200);
    const replayed = await stream(body);

    expect(plain.body).toMatchObject({ cached: true, content: DEFAULT_FAKE_CLAUDE_ANSWER });
    expect(replayed[0].data.cached).toBe(true);
    expect(textOf(replayed)).toBe(DEFAULT_FAKE_CLAUDE_ANSWER);
    expect(claude.requests).toHaveLength(calls);
    expect((await admin('usage')).tokensUsed).toBe(7);
  });

  it('needs a client key', async () => {
    const res = await fetch(`${url}/v1/chat/completions/stream`, { method: 'POST' });

    expect(res.status).toBe(401);
  });
});
