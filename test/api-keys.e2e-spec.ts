import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import OpenAI from 'openai';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { FakeOpenAi } from './fake-openai';

describe('API keys (e2e)', () => {
  const fake = new FakeOpenAi();
  const adminKey = process.env.ADMIN_API_KEY as string;
  const createdIds: string[] = [];
  let app: NestExpressApplication;
  let prisma: PrismaService;

  const asAdmin = (method: 'get' | 'post' | 'patch' | 'delete', path = '') =>
    request(app.getHttpServer())
      [method](`/admin/api-keys${path}`)
      .set('authorization', `Bearer ${adminKey}`);

  const createKey = async (name: string) => {
    const res = await asAdmin('post').send({ name }).expect(201);
    createdIds.push(res.body.id);
    return res.body as { id: string; key: string; keyPrefix: string };
  };

  const chat = (authorization?: string) => {
    const req = request(app.getHttpServer()).post('/v1/chat/completions');
    if (authorization) {
      req.set('authorization', authorization);
    }
    return req.send({
      model: 'openai/gpt-4.1-mini',
      messages: [{ role: 'user', content: 'hi' }],
    });
  };

  beforeAll(async () => {
    await fake.start();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OpenAI)
      .useValue(new OpenAI({ apiKey: 'sk-test', baseURL: fake.baseUrl, maxRetries: 0 }))
      .compile();

    app = moduleRef.createNestApplication<NestExpressApplication>();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.apiKey.deleteMany({ where: { id: { in: createdIds } } });
    await app.close();
    await fake.stop();
  });

  it('creates a key that works and stores only its hash', async () => {
    const created = await createKey('billing-service');

    expect(created).toEqual({
      id: expect.any(String),
      name: 'billing-service',
      key: expect.stringMatching(/^lgw_[A-Za-z0-9_-]{43}$/),
      keyPrefix: created.key.slice(0, 12),
      requestsPerMinute: null,
      monthlyTokenBudget: null,
      createdAt: expect.any(String),
      revokedAt: null,
    });
    const row = await prisma.apiKey.findUniqueOrThrow({ where: { id: created.id } });
    expect(JSON.stringify(row)).not.toContain(created.key);

    await chat(`Bearer ${created.key}`).expect(200);
  });

  it('lists keys without the key or its hash', async () => {
    const created = await createKey('listed');

    const res = await asAdmin('get').expect(200);

    const listed = res.body.find((item: { id: string }) => item.id === created.id);
    expect(Object.keys(listed).sort()).toEqual([
      'createdAt',
      'id',
      'keyPrefix',
      'monthlyTokenBudget',
      'name',
      'requestsPerMinute',
      'revokedAt',
    ]);
  });

  it('stops accepting a key once it is revoked, and leaves other keys alone', async () => {
    const revoked = await createKey('revoked');
    const other = await createKey('other');
    await chat(`Bearer ${revoked.key}`).expect(200);

    await asAdmin('delete', `/${revoked.id}`).expect(204);

    const before = fake.chatRequests.length;
    await chat(`Bearer ${revoked.key}`).expect(401);
    expect(fake.chatRequests).toHaveLength(before);
    await chat(`Bearer ${other.key}`).expect(200);
  });

  it('keeps the first revocation time when a key is revoked again', async () => {
    const { id } = await createKey('revoked-twice');
    await asAdmin('delete', `/${id}`).expect(204);
    const first = await prisma.apiKey.findUniqueOrThrow({ where: { id } });

    await asAdmin('delete', `/${id}`).expect(204);

    const second = await prisma.apiKey.findUniqueOrThrow({ where: { id } });
    expect(second.revokedAt).toEqual(first.revokedAt);
  });

  it.each([
    ['no key', undefined],
    ['an unknown key', 'Bearer lgw_unknown'],
    ['the admin key', `Bearer ${adminKey}`],
  ])('refuses chat with %s before calling a provider', async (_case, authorization) => {
    const before = fake.chatRequests.length;

    await chat(authorization).expect(401);

    expect(fake.chatRequests).toHaveLength(before);
  });

  it('sets, keeps and clears the rate limit', async () => {
    const { id } = await createKey('limited');
    const patch = (body: object) => asAdmin('patch', `/${id}`).send(body);

    expect((await patch({ requestsPerMinute: 5 }).expect(200)).body.requestsPerMinute).toBe(5);
    expect((await patch({}).expect(200)).body.requestsPerMinute).toBe(5);
    expect(
      (await patch({ requestsPerMinute: null }).expect(200)).body.requestsPerMinute
    ).toBeNull();
    await patch({ requestsPerMinute: 0 }).expect(400);
    await patch({ monthlyTokenBudget: 0 }).expect(400);
    await patch({ monthlyTokenBudget: 2_000_000_001 }).expect(400);
    await patch({ requestsPerMinute: 1.5 }).expect(400);
    await asAdmin('patch', '/00000000-0000-4000-8000-000000000000').send({}).expect(404);
  });

  it('refuses admin routes without the admin key', async () => {
    const { id, key } = await createKey('not-admin');
    const server = app.getHttpServer();
    const auth = `Bearer ${key}`;

    await request(server).get('/admin/api-keys').expect(401);
    await request(server).get('/admin/api-keys').set('authorization', auth).expect(401);
    await request(server)
      .post('/admin/api-keys')
      .set('authorization', auth)
      .send({ name: 'x' })
      .expect(401);
    await request(server)
      .patch(`/admin/api-keys/${id}`)
      .set('authorization', auth)
      .send({ requestsPerMinute: 1000 })
      .expect(401);
    await request(server).delete(`/admin/api-keys/${id}`).set('authorization', auth).expect(401);
  });

  it('rejects bad names and ids', async () => {
    await asAdmin('post').send({}).expect(400);
    await asAdmin('post').send({ name: '   ' }).expect(400);
    await asAdmin('post')
      .send({ name: 'a'.repeat(101) })
      .expect(400);
    await asAdmin('delete', '/not-a-uuid').expect(400);
    await asAdmin('delete', '/00000000-0000-4000-8000-000000000000').expect(404);
  });
});
