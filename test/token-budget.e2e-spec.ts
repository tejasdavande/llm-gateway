import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import Redis from 'ioredis';
import OpenAI from 'openai';
import request from 'supertest';
import { ApiKeyService } from '../src/api-keys/api-key.service';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { FakeOpenAi } from './fake-openai';

describe('Token budgets (e2e)', () => {
  const fake = new FakeOpenAi();
  const createdIds: string[] = [];
  let app: NestExpressApplication;

  const createKey = async (monthlyTokenBudget?: number) => {
    const { apiKey, token } = await app
      .get(ApiKeyService)
      .create({ name: 'token-budget-e2e', monthlyTokenBudget });
    createdIds.push(apiKey.id);
    return { id: apiKey.id, token };
  };

  // The fake counts words: 2 in, 5 out, so 7 tokens a request.
  const chat = (token: string) =>
    request(app.getHttpServer())
      .post('/v1/chat/completions')
      .set('authorization', `Bearer ${token}`)
      .send({ model: 'openai/gpt-4.1-mini', messages: [{ role: 'user', content: 'hi there' }] });

  const asAdmin = (method: 'get' | 'patch', path: string) =>
    request(app.getHttpServer())
      [method](`/admin/api-keys/${path}`)
      .set('authorization', `Bearer ${process.env.ADMIN_API_KEY}`);

  beforeAll(async () => {
    await fake.start();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OpenAI)
      .useValue(new OpenAI({ apiKey: 'sk-test', baseURL: fake.baseUrl, maxRetries: 0 }))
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
      const keys = await redis.keys(`tokens:${id}:*`);
      if (keys.length > 0) {
        await redis.del(keys);
      }
    }
    await app.get(PrismaService).apiKey.deleteMany({ where: { id: { in: createdIds } } });
    await app.close();
    await fake.stop();
  });

  it('refuses requests once the budget is used up, without calling the provider', async () => {
    const { id, token } = await createKey(10);
    await chat(token).expect(200);
    await chat(token).expect(200);

    const before = fake.chatRequests.length;
    const refused = await chat(token).expect(429);
    expect(refused.body.message).toBe('monthly token budget used up');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    expect(fake.chatRequests).toHaveLength(before);

    const usage = await asAdmin('get', `${id}/usage`).expect(200);
    expect(usage.body).toEqual({
      month: new Date().toISOString().slice(0, 7),
      tokensUsed: 14,
      monthlyTokenBudget: 10,
    });
  });

  it('lets the key continue when its budget is raised', async () => {
    const { id, token } = await createKey(1);
    await chat(token).expect(200);
    await chat(token).expect(429);

    await asAdmin('patch', id).send({ monthlyTokenBudget: 1000 }).expect(200);

    await chat(token).expect(200);
  });

  it('counts tokens for a key without a budget, and nothing for a failed request', async () => {
    const { id, token } = await createKey();
    await chat(token).expect(200);
    fake.failNext(400);
    await chat(token).expect(400);

    const usage = await asAdmin('get', `${id}/usage`).expect(200);

    expect(usage.body).toMatchObject({ tokensUsed: 7, monthlyTokenBudget: null });
  });

  it('keeps usage behind the admin key and 404s an unknown key', async () => {
    const { id, token } = await createKey();

    await request(app.getHttpServer())
      .get(`/admin/api-keys/${id}/usage`)
      .set('authorization', `Bearer ${token}`)
      .expect(401);
    await asAdmin('get', '00000000-0000-4000-8000-000000000000/usage').expect(404);
  });
});
