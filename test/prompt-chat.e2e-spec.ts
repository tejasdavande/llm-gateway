import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import Redis from 'ioredis';
import OpenAI from 'openai';
import request from 'supertest';
import { ApiKeyService } from '../src/api-keys/api-key.service';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { PromptService } from '../src/prompts/prompt.service';
import { setupApp } from '../src/setup-app';
import { FakeOpenAi } from './fake-openai';

describe('Chat with a stored prompt (e2e)', () => {
  const fake = new FakeOpenAi();
  const name = `chat-${randomUUID()}`;
  let app: NestExpressApplication;
  let key: { id: string; token: string };

  const chat = (prompt: unknown, body: object = {}) =>
    request(app.getHttpServer())
      .post('/v1/chat/completions')
      .set('authorization', `Bearer ${key.token}`)
      .send({
        model: 'openai/gpt-4.1-mini',
        messages: [{ role: 'user', content: 'hi' }],
        prompt,
        ...body,
      });

  const sentMessages = () => fake.chatRequests.at(-1)?.messages;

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

    const created = await app.get(ApiKeyService).create({ name: 'prompt-chat-e2e' });
    key = { id: created.apiKey.id, token: created.token };
    const prompts = app.get(PromptService);
    await prompts.addVersion(name, 'Reply in {{language}}.');
    await prompts.addVersion(name, 'Reply briefly in {{language}}.');
  });

  afterEach(() => app.get(PromptService).activate(name, 1));

  afterAll(async () => {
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
    await prisma.prompt.delete({ where: { name } });
    await app.close();
    await fake.stop();
  });

  it('sends the active version as the first system message', async () => {
    const messages = [
      { role: 'system', content: 'The user is on the free plan.' },
      { role: 'user', content: 'hi' },
    ];

    const { body } = await chat({ name, variables: { language: 'Hindi' } }, { messages });

    expect(body.prompt).toEqual({ name, version: 1 });
    expect(sentMessages()).toEqual([{ role: 'system', content: 'Reply in Hindi.' }, ...messages]);
  });

  it('switches with the active version, while a pinned version stays', async () => {
    const variables = { language: 'Hindi' };
    await app.get(PromptService).activate(name, 2);

    const active = await chat({ name, variables }).expect(200);
    expect(active.body.prompt.version).toBe(2);
    expect(sentMessages()?.[0].content).toBe('Reply briefly in Hindi.');

    const pinned = await chat({ name, version: 1, variables }).expect(200);
    expect(pinned.body.prompt.version).toBe(1);
    expect(sentMessages()?.[0].content).toBe('Reply in Hindi.');
  });

  it('records which version answered', async () => {
    const { body: answer } = await chat({ name, version: 2, variables: { language: 'Tamil' } });

    const { body } = await request(app.getHttpServer())
      .get(`/admin/api-keys/${key.id}/completions?limit=1`)
      .set('authorization', `Bearer ${process.env.ADMIN_API_KEY}`)
      .expect(200);

    expect(body.completions[0]).toMatchObject({ id: answer.id, prompt: { name, version: 2 } });
  });

  it('never reuses a cached answer from another version or other variables', async () => {
    const ask = async (version: number, language: string) => {
      const res = await chat({ name, version, variables: { language } }, { cacheSeconds: 60 });
      return res.body.cached;
    };

    expect(await ask(1, 'Urdu')).toBe(false);
    expect(await ask(2, 'Urdu')).toBe(false);
    expect(await ask(1, 'Odia')).toBe(false);
    expect(await ask(1, 'Urdu')).toBe(true);
  });

  it('refuses an unknown prompt, version or variable before calling the provider', async () => {
    const calls = fake.chatRequests.length;
    const variables = { language: 'Hindi' };

    await chat({ name: 'no-such-prompt' }).expect(400);
    await chat({ name, version: 9, variables }).expect(400);
    await chat({ name }).expect(400);
    await chat({ name, variables: { ...variables, tone: 'warm' } }).expect(400);
    await chat({ name, variables: ['Hindi'] }).expect(400);
    await chat([{ name, variables }]).expect(400);
    await chat('Reply in Hindi.').expect(400);

    expect(fake.chatRequests).toHaveLength(calls);
  });
});
