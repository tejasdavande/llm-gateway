import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { ApiKeyService } from '../src/api-keys/api-key.service';
import { AppModule } from '../src/app.module';
import { Prisma } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

describe('Monthly cost report (e2e)', () => {
  const createdIds: string[] = [];
  let app: NestExpressApplication;

  const createKey = async () => {
    const { apiKey } = await app.get(ApiKeyService).create({ name: 'monthly-cost-e2e' });
    createdIds.push(apiKey.id);
    return apiKey.id;
  };

  const addRecords = (
    apiKeyId: string,
    records: Partial<Prisma.CompletionRecordCreateManyInput>[]
  ) =>
    app.get(PrismaService).completionRecord.createMany({
      data: records.map((record) => ({
        id: randomUUID(),
        apiKeyId,
        requestedModel: 'openai/small',
        provider: 'openai',
        model: 'small-1',
        inputTokens: 10,
        outputTokens: 5,
        cached: false,
        latencyMs: 1,
        createdAt: new Date('2026-11-15T12:00:00Z'),
        ...record,
      })),
    });

  const report = (id: string, query = '') =>
    request(app.getHttpServer())
      .get(`/admin/api-keys/${id}/costs${query}`)
      .set('authorization', `Bearer ${process.env.ADMIN_API_KEY}`);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    setupApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.get(PrismaService).apiKey.deleteMany({ where: { id: { in: createdIds } } });
    await app.close();
  });

  it('adds up each model, most expensive first', async () => {
    const id = await createKey();
    await addRecords(id, [
      { costUsd: '0.1' },
      { costUsd: '0.2' },
      { cached: true, costUsd: '0' },
      { costUsd: null },
      { provider: 'anthropic', model: 'large-1', inputTokens: 100, costUsd: '2.000000000001' },
    ]);
    await addRecords(await createKey(), [{ costUsd: '50' }]);

    const { body } = await report(id, '?month=2026-11').expect(200);

    expect(body).toEqual({
      month: '2026-11',
      costUsd: '2.300000000001',
      models: [
        {
          provider: 'anthropic',
          model: 'large-1',
          requests: 1,
          cachedRequests: 0,
          unpricedRequests: 0,
          inputTokens: 100,
          outputTokens: 5,
          costUsd: '2.000000000001',
        },
        {
          provider: 'openai',
          model: 'small-1',
          requests: 4,
          cachedRequests: 1,
          unpricedRequests: 1,
          inputTokens: 30,
          outputTokens: 15,
          costUsd: '0.3',
        },
      ],
    });
  });

  it('counts a utc month from its first to its last millisecond', async () => {
    const id = await createKey();
    await addRecords(id, [
      { createdAt: new Date('2026-11-30T23:59:59.999Z'), costUsd: '100' },
      { createdAt: new Date('2026-12-01T00:00:00.000Z'), costUsd: '1' },
      { createdAt: new Date('2026-12-31T23:59:59.999Z'), costUsd: '2' },
      { createdAt: new Date('2027-01-01T00:00:00.000Z'), costUsd: '100' },
    ]);

    const { body } = await report(id, '?month=2026-12').expect(200);

    expect(body.costUsd).toBe('3');
  });

  it('defaults to the current month and is empty for an unused key', async () => {
    await report(await createKey()).expect(200, {
      month: new Date().toISOString().slice(0, 7),
      costUsd: '0',
      models: [],
    });
  });

  it('refuses a bad month, an unknown key and a missing admin key', async () => {
    const id = await createKey();

    await report(id, '?month=2026-13').expect(400);
    await report('00000000-0000-4000-8000-000000000000').expect(404);
    await request(app.getHttpServer()).get(`/admin/api-keys/${id}/costs`).expect(401);
  });
});
