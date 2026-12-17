import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword, verifyPassword, newToken, hashToken, newId, isSessionValid,
} from '../src/auth.mjs';

test('password hashing round-trips and rejects wrong passwords', () => {
  const stored = hashPassword('correct horse battery staple');
  assert.match(stored, /^scrypt:/);
  assert.equal(verifyPassword('correct horse battery staple', stored), true);
  assert.equal(verifyPassword('wrong', stored), false);
  assert.equal(verifyPassword('correct horse battery staple', 'garbage'), false);
  assert.equal(verifyPassword('x', null), false);
});

test('password hashes are salted', () => {
  assert.notEqual(hashPassword('same-password'), hashPassword('same-password'));
});

test('tokens are unique and hash deterministically', () => {
  const a = newToken('aos_');
  const b = newToken('aos_');
  assert.notEqual(a, b);
  assert.ok(a.startsWith('aos_'));
  assert.equal(hashToken(a), hashToken(a));
  assert.notEqual(hashToken(a), hashToken(b));
  assert.equal(hashToken(a).length, 64);
});

test('ids carry their prefix and are unique', () => {
  assert.ok(newId('evt_').startsWith('evt_'));
  assert.notEqual(newId('evt_'), newId('evt_'));
});

test('session validity window', () => {
  const now = Date.now();
  assert.equal(isSessionValid({ expiresAt: new Date(now + 1000).toISOString() }, now), true);
  assert.equal(isSessionValid({ expiresAt: new Date(now - 1000).toISOString() }, now), false);
  assert.equal(isSessionValid(null, now), false);
});
