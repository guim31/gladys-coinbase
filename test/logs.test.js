// -----------------------------------------------------------------------------
// What the integration writes to `docker logs`: at info, only the lifecycle
// (the start, a key problem, Coinbase lost and back, a user action), never one
// line per refresh cycle nor per balance change; a failure that repeats at
// every cycle is logged once, plus one line when it is over. Never a secret.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  captureLogs,
  createAll,
  createKey,
  createWorld,
  cycle,
  keyConfig,
} from './helpers/world.js';

const strip = (line) => line.text.replace(/^\[[^\]]+\] /, '');

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

test('the start is one info line', async (t) => {
  const lines = captureLogs(t, 'info');
  await world(t, { key: createKey() });
  assert.deepEqual(lines.map(strip), [
    '[INFO] [coinbase] Started: 2 rate(s), with API key, every 5 min',
  ]);
});

test('normal cycles write nothing at info, balance changes included', async (t) => {
  const w = await world(t, { key: createKey() });
  await createAll(w);
  const lines = captureLogs(t, 'info');
  w.api.balance('BTC', '1');
  for (let i = 0; i < 4; i += 1) {
    await cycle(w);
  }
  assert.ok(w.fake.sceneEvents.length > 0);
  assert.deepEqual(lines, []);
});

test('Coinbase down at every cycle: one warning, then one line at recovery', async (t) => {
  const w = await world(t);
  const lines = captureLogs(t, 'info');
  w.api.down = 503;
  for (let i = 0; i < 4; i += 1) {
    await cycle(w);
  }
  assert.deepEqual(lines.map(strip), ['[WARN] [coinbase] Coinbase answered HTTP 503']);
  w.api.down = false;
  await cycle(w);
  assert.deepEqual(lines.slice(1).map(strip), ['[INFO] [coinbase] Coinbase answers again']);
});

test('a refused key is said once, and never the key itself', async (t) => {
  const key = createKey();
  const other = { ...createKey(), name: 'f0e1d2c3-b4a5-4968-8778-695a4b3c2d1e' };
  const lines = captureLogs(t, 'debug');
  const w = await world(t, { key, config: keyConfig(other) });
  for (let i = 0; i < 3; i += 1) {
    await cycle(w);
  }
  const all = lines.map(strip).join('\n');
  assert.ok(!all.includes(other.secret) && !all.includes(key.secret));
  assert.ok(!all.includes('Bearer'));
  const warnings = lines.filter((line) => line.level === 'warn').map(strip);
  assert.deepEqual(warnings, ['[WARN] [coinbase] Coinbase refused the API key (HTTP 401)']);
});

test('a configuration problem is said at the start', async (t) => {
  const lines = captureLogs(t, 'info');
  await world(t, { config: { rates: 'BTC, 12$, NOPE-EUR-USD', api_private_key: 'abc' } });
  assert.deepEqual(lines.map(strip), [
    '[WARN] [coinbase] API key not usable: the key name is missing',
    '[WARN] [coinbase] Not a rate, ignored: 12$, NOPE-EUR-USD',
    '[INFO] [coinbase] Started: 1 rate(s), without API key, every 5 min',
  ]);
});
