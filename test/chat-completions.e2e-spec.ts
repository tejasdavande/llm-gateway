import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import OpenAI from 'openai';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { setupApp } from '../src/setup-app';
import { DEFAULT_FAKE_ANSWER, FakeOpenAi } from './fake-openai';

describe('POST /v1/chat/completions (e2e)', () => {
  const fake = new FakeOpenAi();
  let app: INestApplication;

  const complete = (body: object) =>
    request(app.getHttpServer()).post('/v1/chat/completions').send(body);

  beforeAll(async () => {
    await fake.start();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OpenAI)
      .useValue(new OpenAI({ apiKey: 'sk-test', baseURL: fake.baseUrl, maxRetries: 0 }))
      .compile();

    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    await fake.stop();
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

  it('returns 502 when openai fails', async () => {
    fake.failNext(500);

    const res = await complete({
      model: 'openai/gpt-4.1-mini',
      messages: [{ role: 'user', content: 'hi' }],
    }).expect(502);

    expect(res.body.message).toBe('openai request failed');
  });

  it('passes a request openai rejects back as a 400', async () => {
    fake.failNext(404);

    const res = await complete({
      model: 'openai/no-such-model',
      messages: [{ role: 'user', content: 'hi' }],
    }).expect(400);

    expect(res.body.message).toMatch(/^openai rejected the request: 404/);
  });

  it('rejects an unknown provider without calling anything', async () => {
    const before = fake.chatRequests.length;

    await complete({ model: 'acme/model', messages: [{ role: 'user', content: 'hi' }] }).expect(
      400
    );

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
