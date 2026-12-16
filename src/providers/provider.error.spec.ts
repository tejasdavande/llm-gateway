import { ProviderError } from './provider.error';

describe('ProviderError', () => {
  it.each([undefined, 408, 409, 429, 500, 503])('treats status %s as retryable', (status) => {
    expect(new ProviderError('openai', 'failed', status).retryable).toBe(true);
  });

  it.each([400, 401, 403, 404, 422])('treats status %s as final', (status) => {
    expect(new ProviderError('openai', 'failed', status).retryable).toBe(false);
  });
});
