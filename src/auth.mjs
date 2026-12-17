// Password hashing, session tokens, and API tokens. Standard library only.
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(String(password), salt, SCRYPT.keylen, SCRYPT).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password, stored) {
  if (typeof stored !== 'string') return false;
  const [scheme, salt, expected] = stored.split(':');
  if (scheme !== 'scrypt' || !salt || !expected) return false;
  const derived = scryptSync(String(password), salt, SCRYPT.keylen, SCRYPT);
  const expectedBuf = Buffer.from(expected, 'hex');
  return derived.length === expectedBuf.length && timingSafeEqual(derived, expectedBuf);
}

export function newToken(prefix = '') {
  return `${prefix}${randomBytes(32).toString('hex')}`;
}

export function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

export function newId(prefix = '') {
  return `${prefix}${randomBytes(9).toString('hex')}`;
}

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function isSessionValid(session, now = Date.now()) {
  return Boolean(session) && Date.parse(session.expiresAt) > now;
}
