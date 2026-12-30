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

describe('Rate limits (e2e)', () => {
  const fake = new FakeOpenAi();
  const createdIds: string[] = [];
  let apps: NestExpressApplication[];

  const boot = async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OpenAI)
      .useValue(new OpenAI({ apiKey: 'sk-test', baseURL: fake.baseUrl, maxRetries: 0 }))
      .compile();
    const app = moduleRef.createNestApplication<NestExpressApplication>();
    setupApp(app);
    await app.init();
    while (app.get(Redis).status !== 'ready') {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return app;
  };

  const createKey = async (requestsPerMinute: number) => {
    const { apiKey, token } = await apps[0]
      .get(ApiKeyService)
      .create({ name: 'rate-limit-e2e', requestsPerMinute });
    createdIds.push(apiKey.id);
    return { id: apiKey.id, token };
  };

  const chat = (token: string, instance = 0) =>
    request(apps[instance].getHttpServer())
      .post('/v1/chat/completions')
      .set('authorization', `Bearer ${token}`)
      .send({ model: 'openai/gpt-4.1-mini', messages: [{ role: 'user', content: 'hi' }] });

  beforeAll(async () => {
    await fake.start();
    apps = await Promise.all([boot(), boot()]);
  });

  // Shift the clock to the start of a minute, so no test crosses into the next window.
  beforeEach(() => {
    const realNow = Date.now.bind(Date);
    const offset = realNow() % 60_000;
    jest.spyOn(Date, 'now').mockImplementation(() => realNow() - offset);
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await apps[0].get(PrismaService).apiKey.deleteMany({ where: { id: { in: createdIds } } });
    await Promise.all(apps.map((app) => app.close()));
    await fake.stop();
  });

  it('shares the limit between instances and refuses without calling the provider', async () => {
    const { token } = await createKey(2);

    const first = await chat(token, 0).expect(200);
    expect(first.headers).toMatchObject({
      'x-ratelimit-limit': '2',
      'x-ratelimit-remaining': '1',
    });
    await chat(token, 1).expect(200);

    const before = fake.chatRequests.length;
    const refused = await chat(token, 0).expect(429);
    expect(refused.body.message).toBe('rate limit exceeded');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    expect(Number(refused.headers['retry-after'])).toBeLessThanOrEqual(60);
    expect(fake.chatRequests).toHaveLength(before);
  });

  it('counts each key on its own', async () => {
    const [busy, quiet] = [await createKey(1), await createKey(1)];
    await chat(busy.token).expect(200);
    await chat(busy.token).expect(429);

    await chat(quiet.token).expect(200);
  });

  it('allows requests again in the next minute', async () => {
    const { token } = await createKey(1);
    await chat(token).expect(200);
    await chat(token).expect(429);

    const now = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(now + 60_000);

    await chat(token).expect(200);
  });

  it('applies a changed limit to the next request', async () => {
    const { id, token } = await createKey(1);
    await chat(token).expect(200);
    await chat(token).expect(429);

    await request(apps[0].getHttpServer())
      .patch(`/admin/api-keys/${id}`)
      .set('authorization', `Bearer ${process.env.ADMIN_API_KEY}`)
      .send({ requestsPerMinute: 5 })
      .expect(200);

    await chat(token).expect(200);
  });
});
