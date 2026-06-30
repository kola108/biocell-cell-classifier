import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';

const base = { JWT_SECRET: 'a-sufficiently-long-secret' };

test('parses defaults with a valid JWT secret', () => {
  const c = loadConfig({ ...base });
  assert.equal(c.port, 3000);
  assert.equal(c.trustProxy, false);
  assert.equal(c.tokenTtlSeconds, 28_800);
  assert.equal(c.maxUploadBytes, 5 * 1024 * 1024);
});

test('throws when JWT_SECRET is missing or too short', () => {
  assert.throws(() => loadConfig({}), /Invalid configuration/);
  assert.throws(() => loadConfig({ JWT_SECRET: 'short' }), /Invalid configuration/);
});

test('splits comma-separated origins and trims blanks', () => {
  const c = loadConfig({ ...base, FRONTEND_ORIGINS: 'http://x , http://y ,' });
  assert.deepEqual(c.allowedOrigins, ['http://x', 'http://y']);
});

test('parses TRUST_PROXY as boolean, hop count, or false', () => {
  assert.equal(loadConfig({ ...base, TRUST_PROXY: 'true' }).trustProxy, true);
  assert.equal(loadConfig({ ...base, TRUST_PROXY: 'false' }).trustProxy, false);
  assert.equal(loadConfig({ ...base, TRUST_PROXY: '2' }).trustProxy, 2);
  assert.equal(loadConfig({ ...base, TRUST_PROXY: 'nonsense' }).trustProxy, false);
});
