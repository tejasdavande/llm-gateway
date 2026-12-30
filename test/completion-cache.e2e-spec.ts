import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import Anthropic from '@anthropic-ai/sdk';
import Redis from 'ioredis';
import OpenAI from 'openai';
import request from 'supertest';
import { ApiKeyService } from '../src/api-keys/api-key.service';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { FakeAnthropic } from './fake-anthropic';
import { FakeOpenAi } from './fake-openai';

describe('Completion cache (e2e)', () => {
  const fake = new FakeOpenAi();
  const claude = new FakeAnthropic();
  const createdIds: string[] = [];
  let app: NestExpressApplication;
  let token: string;

  const createKey = async () => {
    const created = await app.get(ApiKeyService).create({ name: 'completion-cache-e2e' });
    createdIds.push(created.apiKey.id);
    return created.token;
  };

  const chat = (body: object = {}, key = token) =>
    request(app.getHttpServer())
      .post('/v1/chat/completions')
      .set('authorization', `Bearer ${key}`)
      .send({
        model: 'openai/gpt-4.1-mini',
        messages: [{ role: 'user', content: 'hi there' }],
        cacheSeconds: 60,
        ...body,
      });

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
    await app.init();
    while (app.get(Redis).status !== 'ready') {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  });

  beforeEach(async () => {
    token = await createKey();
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

  it('answers a repeated request from the cache without spending tokens', async () => {
    fake.answerNext('first answer', 'second answer');
    const before = fake.chatRequests.length;

    const first = await chat().expect(200);
    const repeat = await chat().expect(200);

    expect(first.body).toMatchObject({ content: 'first answer', cached: false });
    expect(repeat.body).toEqual({ ...first.body, id: expect.any(String), cached: true });
    expect(repeat.body.id).not.toBe(first.body.id);
    expect(fake.chatRequests).toHaveLength(before + 1);

    const usage = await request(app.getHttpServer())
      .get(`/admin/api-keys/${createdIds.at(-1)}/usage`)
      .set('authorization', `Bearer ${process.env.ADMIN_API_KEY}`)
      .expect(200);
    expect(usage.body.tokensUsed).toBe(4);

    await chat({ temperature: 1 }).expect(200, /second answer/);
  });

  it('neither reads nor writes the cache without cacheSeconds', async () => {
    fake.answerNext('one', 'two', 'three');

    await chat({ cacheSeconds: undefined }).expect(200, /one/);
    await chat().expect(200, /two/);
    await chat({ cacheSeconds: undefined }).expect(200, /three/);
  });

  it('does not share answers between client keys', async () => {
    fake.answerNext('for the first client', 'for the second client');
    await chat().expect(200, /for the first client/);

    await chat({}, await createKey()).expect(200, /for the second client/);
  });

  it('caches a fallback answer under the model that gave it', async () => {
    const fallbacks = ['anthropic/claude-sonnet-5-5'];
    fake.failNext(401, 401);
    const claudeCalls = claude.requests.length;

    await chat({ fallbacks }).expect(200);
    const repeat = await chat({ fallbacks }).expect(200);
    expect(repeat.body).toMatchObject({
      provider: 'anthropic',
      cached: true,
      fallbackFrom: ['openai/gpt-4.1-mini'],
    });
    expect(claude.requests).toHaveLength(claudeCalls + 1);

    const recovered = await chat({ fallbacks }).expect(200);
    expect(recovered.body).toMatchObject({ provider: 'openai', cached: false, fallbackFrom: [] });
  });

  it.each([0, 86_401, 1.5, '60'])('refuses cacheSeconds %p', async (cacheSeconds) => {
    await chat({ cacheSeconds }).expect(400);
  });
});
