import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

describe('Prompt versions (e2e)', () => {
  const suffix = randomUUID();
  let app: NestExpressApplication;
  let name: string;

  const admin = (method: 'get' | 'put' | 'post', path = '') =>
    request(app.getHttpServer())
      [method](`/admin/prompts${path}`)
      .set('authorization', `Bearer ${process.env.ADMIN_API_KEY}`);

  const addVersion = (template: string) =>
    admin('post', `/${name}/versions`).send({ template }).expect(201);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    setupApp(app);
    await app.listen(0);
  });

  beforeEach(() => {
    name = `p-${randomUUID().slice(0, 8)}-${suffix}`;
  });

  afterAll(async () => {
    await app.get(PrismaService).prompt.deleteMany({ where: { name: { endsWith: suffix } } });
    await app.close();
  });

  it('keeps every version and leaves the first one active until told otherwise', async () => {
    const { body: first } = await addVersion('Answer {{user}} in {{language}}.');
    await addVersion('Be brief with {{user}}.');

    expect(first).toEqual({
      version: 1,
      template: 'Answer {{user}} in {{language}}.',
      variables: ['user', 'language'],
      createdAt: expect.any(String),
    });
    const { body } = await admin('get', `/${name}`).expect(200);
    expect(body).toMatchObject({ name, activeVersion: 1, latestVersion: 2 });
    expect(
      body.versions.map(({ version, template }: { version: number; template: string }) => [
        version,
        template,
      ])
    ).toEqual([
      [2, 'Be brief with {{user}}.'],
      [1, 'Answer {{user}} in {{language}}.'],
    ]);
  });

  it('activates a version and rolls back to an older one', async () => {
    await addVersion('one');
    await addVersion('two');
    const active = async () => (await admin('get', `/${name}`)).body.activeVersion;

    await admin('put', `/${name}/active-version`).send({ version: 2 }).expect(204);
    expect(await active()).toBe(2);
    await admin('put', `/${name}/active-version`).send({ version: 1 }).expect(204);
    expect(await active()).toBe(1);

    await admin('put', `/${name}/active-version`).send({ version: 3 }).expect(404);
    expect(await active()).toBe(1);
  });

  it('numbers versions added at the same time without gaps or clashes', async () => {
    const added = await Promise.all(Array.from({ length: 8 }, (_, i) => addVersion(`v${i}`)));

    expect(added.map(({ body }) => body.version).sort()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('lists prompts without their templates', async () => {
    await addVersion('one');

    const { body } = await admin('get').expect(200);

    expect(body.filter((prompt: { name: string }) => prompt.name === name)).toEqual([
      { name, activeVersion: 1, latestVersion: 1, createdAt: expect.any(String) },
    ]);
  });

  it('refuses bad names, blank templates, unknown prompts and a missing admin key', async () => {
    await admin('post', '/Not%20Valid/versions').send({ template: 'x' }).expect(400);
    await admin('post', `/${name}/versions`).send({ template: ' \n' }).expect(400);
    await admin('put', `/${name}/active-version`).send({ version: 0 }).expect(400);
    await admin('get', `/${name}`).expect(404);
    await admin('put', `/${name}/active-version`).send({ version: 1 }).expect(404);
    await request(app.getHttpServer()).get('/admin/prompts').expect(401);
  });
});
