import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import Anthropic from '@anthropic-ai/sdk';
import { randomUUID } from 'node:crypto';
import Redis from 'ioredis';
import OpenAI from 'openai';
import request from 'supertest';
import { ApiKeyService } from '../src/api-keys/api-key.service';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { FakeAnthropic } from './fake-anthropic';
import { FakeOpenAi } from './fake-openai';

describe('Model prices and request cost (e2e)', () => {
  const fake = new FakeOpenAi();
  const claude = new FakeAnthropic();
  const suffix = randomUUID();
  const openaiModel = `openai/priced-${suffix}`;
  const claudeModel = `anthropic/priced-${suffix}`;
  let app: NestExpressApplication;
  let key: { id: string; token: string };

  const admin = (method: 'get' | 'put' | 'delete', path: string) =>
    request(app.getHttpServer())
      [method](`/admin/${path}`)
      .set('authorization', `Bearer ${process.env.ADMIN_API_KEY}`);

  const setPrice = (model: string, inputUsdPerMillion: number, outputUsdPerMillion: number) =>
    admin('put', 'model-prices').send({ model, inputUsdPerMillion, outputUsdPerMillion });

  // The fake counts words: 2 in, 5 out.
  const chat = (body: object = {}) =>
    request(app.getHttpServer())
      .post('/v1/chat/completions')
      .set('authorization', `Bearer ${key.token}`)
      .send({ model: openaiModel, messages: [{ role: 'user', content: 'hi there' }], ...body })
      .expect(200);

  const costs = async () => {
    const { body } = await admin('get', `api-keys/${key.id}/completions`).expect(200);
    return body.completions.map((completion: { costUsd: string | null }) => completion.costUsd);
  };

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
    const created = await app.get(ApiKeyService).create({ name: 'pricing-e2e' });
    key = { id: created.apiKey.id, token: created.token };
  });

  afterEach(async () => {
    const redis = app.get(Redis);
    const keys = [
      ...(await redis.keys(`completion:${key.id}:*`)),
      ...(await redis.keys(`tokens:${key.id}:*`)),
    ];
    if (keys.length > 0) {
      await redis.del(keys);
    }
    const prisma = app.get(PrismaService);
    await prisma.apiKey.delete({ where: { id: key.id } });
    await prisma.modelPrice.deleteMany({ where: { model: { endsWith: suffix } } });
  });

  afterAll(async () => {
    await app.close();
    await Promise.all([fake.stop(), claude.stop()]);
  });

  it('sets, replaces, lists and removes a price', async () => {
    await setPrice(openaiModel, 1, 2).expect(200);
    await setPrice(openaiModel, 0.4, 1.6).expect(200);

    const { body } = await admin('get', 'model-prices').expect(200);
    expect(body.filter((price: { model: string }) => price.model === openaiModel)).toEqual([
      {
        model: openaiModel,
        inputUsdPerMillion: 0.4,
        outputUsdPerMillion: 1.6,
        updatedAt: expect.any(String),
      },
    ]);

    await admin('delete', 'model-prices').query({ model: openaiModel }).expect(204);
    await admin('delete', 'model-prices').query({ model: openaiModel }).expect(404);
  });

  it('keeps the cost at the price of the moment, and has none before a price is set', async () => {
    await chat();
    await setPrice(openaiModel, 0.4, 1.6).expect(200);
    await chat();
    await setPrice(openaiModel, 4, 16).expect(200);
    await chat();

    expect(await costs()).toEqual(['0.000088', '0.0000088', null]);
  });

  it('charges nothing for a cached answer', async () => {
    await setPrice(openaiModel, 0.4, 1.6).expect(200);
    await chat({ cacheSeconds: 60 });
    await chat({ cacheSeconds: 60 });

    expect(await costs()).toEqual(['0', '0.0000088']);
  });

  it('uses the price of the model that answered after a fallback', async () => {
    await setPrice(openaiModel, 1000, 1000).expect(200);
    await setPrice(claudeModel, 1, 0).expect(200);
    fake.failNext(401);
    const { body } = await chat({ fallbacks: [claudeModel] });

    expect(body.provider).toBe('anthropic');
    expect(Number((await costs())[0])).toBeCloseTo(body.usage.inputTokens / 1_000_000, 12);
  });

  it('needs the admin key and a valid price', async () => {
    await request(app.getHttpServer())
      .get('/admin/model-prices')
      .set('authorization', `Bearer ${key.token}`)
      .expect(401);
    await setPrice('no-provider', 1, 1).expect(400);
    await setPrice(openaiModel, -1, 1).expect(400);
    await setPrice(openaiModel, 0.1234567, 1).expect(400);
  });
});
