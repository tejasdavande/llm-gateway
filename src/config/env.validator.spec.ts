import 'reflect-metadata';
import { validate } from './env.validator';

describe('validate', () => {
  const valid = { PORT: '3000', REDIS_HOST: 'localhost', REDIS_PORT: '6379' };

  it('converts numeric strings', () => {
    expect(validate(valid)).toMatchObject({
      PORT: 3000,
      REDIS_HOST: 'localhost',
      REDIS_PORT: 6379,
    });
  });

  it('rejects a missing redis host', () => {
    expect(() => validate({ ...valid, REDIS_HOST: undefined })).toThrow(/REDIS_HOST/);
  });

  it('rejects a port out of range', () => {
    expect(() => validate({ ...valid, REDIS_PORT: '70000' })).toThrow(/REDIS_PORT/);
  });
});
