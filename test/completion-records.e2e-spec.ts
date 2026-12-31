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

describe('Completion records (e2e)', () => {
  const fake = new FakeOpenAi();
  const claude = new FakeAnthropic();
  const createdIds: string[] = [];
  let app: NestExpressApplication;

  const createKey = async () => {
    const { apiKey, token } = await app
      .get(ApiKeyService)
      .create({ name: 'completion-records-e2e' });
    createdIds.push(apiKey.id);
    return { id: apiKey.id, token };
  };

  const chat = (token: string, body: object = {}) =>
    request(app.getHttpServer())
      .post('/v1/chat/completions')
      .set('authorization', `Bearer ${token}`)
      .send({
        model: 'openai/gpt-4.1-mini',
        messages: [{ role: 'user', content: 'hi there' }],
        ...body,
      });

  const list = (id: string, query = '') =>
    request(app.getHttpServer())
      .get(`/admin/api-keys/${id}/completions${query}`)
      .set('authorization', `Bearer ${process.env.ADMIN_API_KEY}`);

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

  it('records each answer under its response id, cached ones included', async () => {
    const { id, token } = await createKey();
    const first = await chat(token, { cacheSeconds: 60 }).expect(200);
    const repeat = await chat(token, { cacheSeconds: 60 }).expect(200);

    const { body } = await list(id).expect(200);

    const row = {
      requestedModel: 'openai/gpt-4.1-mini',
      provider: 'openai',
      model: 'gpt-4.1-mini-fake',
      usage: { inputTokens: 2, outputTokens: 5 },
      latencyMs: expect.any(Number),
      prompt: null,
      interrupted: false,
      createdAt: expect.any(String),
    };
    expect(body).toEqual({
      completions: [
        { ...row, id: repeat.body.id, cached: true, costUsd: '0' },
        { ...row, id: first.body.id, cached: false, costUsd: null },
      ],
      nextCursor: null,
    });
  });

  it('records the model that answered next to the one asked for', async () => {
    const { id, token } = await createKey();
    fake.failNext(401);
    await chat(token, { fallbacks: ['anthropic/claude-sonnet-5-5'] }).expect(200);

    const { body } = await list(id).expect(200);

    expect(body.completions).toHaveLength(1);
    expect(body.completions[0]).toMatchObject({
      requestedModel: 'openai/gpt-4.1-mini',
      provider: 'anthropic',
    });
  });

  it('records nothing for a failed request', async () => {
    const { id, token } = await createKey();
    fake.failNext(400);
    await chat(token).expect(400);

    await list(id).expect(200, { completions: [], nextCursor: null });
  });

  it('pages newest first and only through the given key', async () => {
    const [mine, other] = [await createKey(), await createKey()];
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      ids.unshift((await chat(mine.token).expect(200)).body.id);
      await chat(other.token).expect(200);
    }

    const first = await list(mine.id, '?limit=2').expect(200);
    expect(first.body.completions.map((c: { id: string }) => c.id)).toEqual(ids.slice(0, 2));
    expect(first.body.nextCursor).toBe(ids[1]);

    const last = await list(mine.id, `?limit=2&before=${first.body.nextCursor}`).expect(200);
    expect(last.body.completions.map((c: { id: string }) => c.id)).toEqual(ids.slice(2));
    expect(last.body.nextCursor).toBeNull();
  });

  it('needs the admin key, a known api key and valid paging', async () => {
    const { id, token } = await createKey();

    await request(app.getHttpServer())
      .get(`/admin/api-keys/${id}/completions`)
      .set('authorization', `Bearer ${token}`)
      .expect(401);
    await list('00000000-0000-4000-8000-000000000000').expect(404);
    await list(id, '?limit=101').expect(400);
    await list(id, '?before=nope').expect(400);
  });
});
