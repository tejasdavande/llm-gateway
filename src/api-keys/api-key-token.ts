import { createHash, randomBytes } from 'node:crypto';

const TOKEN_PREFIX = 'lgw_';
const DISPLAY_LENGTH = 12;

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function generateToken() {
  const token = TOKEN_PREFIX + randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token), prefix: token.slice(0, DISPLAY_LENGTH) };
}

export function readBearerToken(header: string | undefined): string | undefined {
  return header?.match(/^Bearer (\S+)$/i)?.[1];
}
