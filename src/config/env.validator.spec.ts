import 'reflect-metadata';
import { validate } from './env.validator';

describe('validate', () => {
  const valid = {
    PORT: '3000',
    REDIS_HOST: 'localhost',
    REDIS_PORT: '6379',
    DATABASE_URL: 'postgresql://gateway:gateway@localhost:5432/gateway',
    ADMIN_API_KEY: 'a'.repeat(32),
  };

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

  it('requires a postgres database url', () => {
    expect(() => validate({ ...valid, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
    expect(() => validate({ ...valid, DATABASE_URL: 'mysql://localhost/gateway' })).toThrow(
      /DATABASE_URL/
    );
  });

  it('requires an admin key of at least 32 characters', () => {
    expect(() => validate({ ...valid, ADMIN_API_KEY: undefined })).toThrow(/ADMIN_API_KEY/);
    expect(() => validate({ ...valid, ADMIN_API_KEY: 'short' })).toThrow(/ADMIN_API_KEY/);
  });

  it('rejects a port out of range', () => {
    expect(() => validate({ ...valid, REDIS_PORT: '70000' })).toThrow(/REDIS_PORT/);
  });

  it('defaults the provider timeout and leaves openai off', () => {
    expect(validate(valid)).toMatchObject({ PROVIDER_TIMEOUT_MS: 60_000 });
    expect(validate(valid).OPENAI_API_KEY).toBeUndefined();
  });

  it('converts the provider timeout', () => {
    expect(validate({ ...valid, PROVIDER_TIMEOUT_MS: '5000' })).toMatchObject({
      PROVIDER_TIMEOUT_MS: 5000,
    });
  });

  it('defaults and converts the rate limit', () => {
    expect(validate(valid)).toMatchObject({ RATE_LIMIT_REQUESTS_PER_MINUTE: 60 });
    expect(validate({ ...valid, RATE_LIMIT_REQUESTS_PER_MINUTE: '5' })).toMatchObject({
      RATE_LIMIT_REQUESTS_PER_MINUTE: 5,
    });
    expect(() => validate({ ...valid, RATE_LIMIT_REQUESTS_PER_MINUTE: '0' })).toThrow(
      /RATE_LIMIT_REQUESTS_PER_MINUTE/
    );
  });

  it('defaults and converts the retry settings', () => {
    expect(validate(valid)).toMatchObject({ PROVIDER_MAX_RETRIES: 2, PROVIDER_RETRY_BASE_MS: 500 });
    expect(validate({ ...valid, PROVIDER_MAX_RETRIES: '0' })).toMatchObject({
      PROVIDER_MAX_RETRIES: 0,
    });
    expect(() => validate({ ...valid, PROVIDER_MAX_RETRIES: '6' })).toThrow(/PROVIDER_MAX_RETRIES/);
  });

  it('rejects an openai base url that is not http', () => {
    expect(() => validate({ ...valid, OPENAI_BASE_URL: 'ftp://example.com' })).toThrow(
      /OPENAI_BASE_URL/
    );
  });

  it('defaults anthropic max tokens and rejects zero', () => {
    expect(validate(valid)).toMatchObject({ ANTHROPIC_MAX_TOKENS: 4096 });
    expect(() => validate({ ...valid, ANTHROPIC_MAX_TOKENS: '0' })).toThrow(/ANTHROPIC_MAX_TOKENS/);
  });
});
