// -----------------------------------------------------------------------------
// The configuration action and the scene actions: green (returned) on a real
// success, red (thrown, in the four languages) on every failure.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createApi,
  createClock,
  createKey,
  createWorld,
  keyConfig,
  plain,
} from './helpers/world.js';

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

const LANGS = ['en', 'fr', 'de', 'es'];
const failure = (ack) => {
  assert.equal(ack.success, false);
  assert.deepEqual(Object.keys(ack.error), LANGS);
  return ack.error;
};

test('check_now: the account in four languages with a view-only key', async (t) => {
  const w = await world(t, { key: createKey() });
  const ack = await w.fake.action('check_now', {});
  assert.equal(ack.success, true);
  assert.equal(
    plain(ack.data.message.fr),
    'Clé en lecture seule : 5 portefeuille(s), total 1 566,86 €, lu à 11:00.',
  );
  assert.deepEqual(Object.keys(ack.data.message), LANGS);
});

test('check_now: the rates only, without a key', async (t) => {
  const w = await world(t);
  const ack = await w.fake.action('check_now', {});
  assert.equal(ack.success, true);
  assert.equal(ack.data.message.en, 'No API key: 2 rate(s) read at 11:00.');
});

test('check_now fails in red: refused key, trading key, Coinbase down', async (t) => {
  const key = createKey();
  const other = { ...createKey(), name: 'f0e1d2c3-b4a5-4968-8778-695a4b3c2d1e' };
  const refused = await world(t, { key, config: keyConfig(other) });
  assert.match(failure(await refused.fake.action('check_now', {})).fr, /refuse la clé/);

  const clock = createClock();
  const api = createApi({ key, now: clock.now });
  api.permissions.can_trade = true;
  const trading = await world(t, { key, api, clock });
  assert.match(failure(await trading.fake.action('check_now', {})).fr, /lecture seule/);

  const down = await world(t);
  down.api.down = 'network';
  assert.match(failure(await down.fake.action('check_now', {})).fr, /ne répond pas/);
});

test('read_portfolio: the total and every wallet in one sentence', async (t) => {
  const key = createKey();
  const w = await world(t, { key, config: { ...keyConfig(key), language: 'en' } });
  const ack = await w.fake.sceneAction('read_portfolio', {});
  assert.equal(ack.success, true);
  assert.deepEqual(plain(ack.data.outputs), {
    text: 'Your Coinbase account is worth €1,566.86. ETH: 0.5 ETH (€702.27); BTC: 0.01234567 BTC (€602.67); EUR: €250.37; USDC: 12.5 USDC (€11.55); ZZZ: 3 ZZZ (–).',
    total: 1566.86,
    currency: 'EUR',
  });
});

test('read_portfolio fails in red without a key', async (t) => {
  const w = await world(t);
  assert.match(failure(await w.fake.sceneAction('read_portfolio', {})).fr, /Pas de clé/);
});

test('read_rate: any rate, followed or not, in the valuation currency or another', async (t) => {
  const w = await world(t, { config: { rates: '' } });
  const sol = await w.fake.sceneAction('read_rate', { pair: 'sol' });
  assert.equal(sol.success, true);
  assert.deepEqual(plain(sol.data.outputs), {
    text: '1 SOL vaut 59,91 € sur Coinbase.',
    rate: 59.91,
    currency: 'EUR',
  });
  const usd = await w.fake.sceneAction('read_rate', { pair: 'BTC/USD' });
  assert.equal(usd.data.outputs.rate, 53626.88);
  assert.equal(usd.data.outputs.currency, 'USD');
});

test('read_rate fails in red: not a rate, unknown currency, unknown quote, Coinbase down', async (t) => {
  const w = await world(t);
  assert.match(
    failure(await w.fake.sceneAction('read_rate', { pair: 'B T C' })).fr,
    /Pas un cours/,
  );
  assert.match(failure(await w.fake.sceneAction('read_rate', { pair: 'ZZZ' })).fr, /ZZZ-EUR/);
  assert.match(failure(await w.fake.sceneAction('read_rate', { pair: 'btc-xyz' })).fr, /BTC-XYZ/);
  w.api.down = 503;
  w.clock.advance(120000);
  assert.match(failure(await w.fake.sceneAction('read_rate', { pair: 'BTC' })).fr, /ne répond pas/);
});
