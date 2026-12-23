import { generateToken, hashToken, readBearerToken } from './api-key-token';

describe('api key tokens', () => {
  it('generates a different token each time, with its hash and a short prefix', () => {
    const first = generateToken();
    const second = generateToken();

    expect(first.token).toMatch(/^lgw_[A-Za-z0-9_-]{43}$/);
    expect(first.token).not.toBe(second.token);
    expect(first.hash).toBe(hashToken(first.token));
    expect(first.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(first.prefix).toBe(first.token.slice(0, 12));
  });

  it.each([
    ['Bearer abc', 'abc'],
    ['bearer abc', 'abc'],
    ['Basic abc', undefined],
    ['Bearer ', undefined],
    ['Bearer a b', undefined],
    [undefined, undefined],
  ])('reads %s as %s', (header, expected) => {
    expect(readBearerToken(header)).toBe(expected);
  });
});
