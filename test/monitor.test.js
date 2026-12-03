// -----------------------------------------------------------------------------
// The monitor against the fake Coinbase and the SDK's fake Gladys: values,
// states, the balance_changed trigger, the key checks and the failures.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  START,
  UUIDS,
  createAll,
  createApi,
  createClock,
  createKey,
  createWorld,
  cycle,
  deviceOf,
  keyConfig,
  lastState,
} from './helpers/world.js';

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

const feature = (device, key) =>
  device.features.find((f) => f.external_id.endsWith(`:${key}`)).external_id;

test('without a key: one device per followed rate, the account untouched', async (t) => {
  const w = await world(t, { config: { rates: 'BTC, sol, ETH-USD, ZZZ, 12$' } });
  assert.deepEqual(
    w.fake.discoveredDevices.map((d) => d.name),
    ['BTC/EUR (Coinbase)', 'SOL/EUR (Coinbase)', 'ETH/USD (Coinbase)'],
  );
  assert.deepEqual(w.api.paths(), ['/v2/exchange-rates', '/v2/exchange-rates']);
  assert.deepEqual(w.fake.connectionStatus, {
    connected: true,
    message: {
      en: 'No API key: only the exchange rates are read. Unknown to Coinbase: ZZZ-EUR. Not understood in the configuration: 12$.',
      fr: "Pas de clé d'API : seuls les taux de change sont lus. Inconnu de Coinbase : ZZZ-EUR. Non compris dans la configuration : 12$.",
      de: 'Kein API-Schlüssel: nur die Wechselkurse werden gelesen. Coinbase unbekannt: ZZZ-EUR. In der Konfiguration nicht verstanden: 12$.',
      es: 'Sin clave de API: solo se leen los tipos de cambio. Desconocido para Coinbase: ZZZ-EUR. No entendido en la configuración: 12$.',
    },
  });
});

test('a rate is one unit of the base in the quote currency, the inverse of Coinbase', async (t) => {
  const w = await world(t, { config: { rates: 'BTC, USDC, BTC-USD' } });
  assert.deepEqual(
    w.monitor.rateList().map(({ pair, rate }) => [pair, rate]),
    [
      // 1 / 0.0000204849693586 EUR per BTC
      ['BTC-EUR', 48816.28],
      ['USDC-EUR', 0.924],
      ['BTC-USD', 53626.88],
    ],
  );
});

test('with a key: the total, the non-empty wallets valued, the rates', async (t) => {
  const w = await world(t, { key: createKey() });
  assert.deepEqual(w.api.jwtErrors, []);
  assert.equal(w.monitor.keyState, 'ok');
  assert.deepEqual(
    w.fake.discoveredDevices.map((d) => d.name),
    [
      'Coinbase total',
      'Coinbase ETH Wallet',
      'Coinbase BTC Wallet',
      'Coinbase EUR Wallet',
      'Coinbase USDC Wallet',
      'Coinbase ZZZ Wallet',
      'BTC/EUR (Coinbase)',
      'ETH/EUR (Coinbase)',
    ],
  );
  const values = Object.fromEntries(w.monitor.wallets().map((x) => [x.currency, x.value]));
  // ETH: 0.4 available + 0.1 on hold; ZZZ has no rate at Coinbase.
  assert.deepEqual(values, { ETH: 702.27, BTC: 602.67, EUR: 250.37, USDC: 11.55, ZZZ: null });
  assert.equal(w.monitor.total(), 1566.86);
  assert.deepEqual(w.fake.connectionStatus, { connected: true });
  const btc = deviceOf(w, UUIDS.BTC);
  assert.deepEqual(
    btc.features.map((f) => [f.name, f.unit]),
    [
      ['Solde', 'bitcoin'],
      ['Valeur', 'euro'],
    ],
  );
});

test('in dollars, the values and units follow the valuation currency', async (t) => {
  const key = createKey();
  const w = await world(t, { key, config: { ...keyConfig(key), valuation_currency: 'USD' } });
  assert.equal(w.monitor.total(), 1712.11);
  assert.equal(deviceOf(w, 'total:account').features[0].unit, 'dollar');
  assert.ok(deviceOf(w, 'rate:BTC-USD'));
});

test('states: only for created devices, all of them again on creation', async (t) => {
  const w = await world(t, { key: createKey() });
  assert.equal(w.fake.states.length, 0);
  const btc = deviceOf(w, UUIDS.BTC);
  await w.fake.deviceCreated(btc);
  assert.deepEqual(
    w.fake.states.map((s) => [s.device_feature_external_id.split(':').at(-1), s.state]),
    [
      ['balance', 0.01234567],
      ['value', 602.67],
    ],
  );
  assert.ok(w.fake.widgetRefreshes.includes('portfolio'));
  await createAll(w);
  assert.equal(lastState(w, feature(deviceOf(w, 'total:account'), 'value')).state, 1566.86);
  assert.equal(lastState(w, feature(deviceOf(w, 'rate:BTC-EUR'), 'rate')).state, 48816.28);
  // Nothing changed: the next cycle publishes nothing.
  const count = w.fake.states.length;
  await cycle(w);
  assert.equal(w.fake.states.length, count);
});

test('an emptied wallet, once created, goes on showing 0', async (t) => {
  const w = await world(t, { key: createKey() });
  await createAll(w);
  w.api.balance('BTC', '0');
  await cycle(w);
  assert.ok(deviceOf(w, UUIDS.BTC));
  assert.equal(lastState(w, feature(deviceOf(w, UUIDS.BTC), 'balance')).state, 0);
  // The SOL wallet, empty and never created, is still not offered.
  assert.equal(deviceOf(w, UUIDS.SOL), undefined);
});

test('balance_changed: a purchase, a sale, a new wallet; an order on hold is no change', async (t) => {
  const w = await world(t, { key: createKey() });
  assert.deepEqual(w.fake.sceneEvents, []);
  w.api.balance('BTC', '0.02234567');
  w.api.balance('EUR', '200.37');
  w.api.balance('ETH', '0.3', '0.2');
  await cycle(w);
  assert.deepEqual(
    w.fake.sceneEvents.map((e) => [e.data.currency, e.data.direction, e.data.change]),
    [
      ['BTC', 'increase', 0.01],
      ['EUR', 'decrease', -50],
    ],
  );
  assert.deepEqual(w.fake.sceneEvents[0].data, {
    direction: 'increase',
    currency: 'BTC',
    name: 'BTC Wallet',
    change: 0.01,
    balance: 0.02234567,
    change_value: 488.16,
    value: 1090.83,
    valuation_currency: 'EUR',
    text: 'Coinbase : BTC Wallet en hausse de 0,01 BTC, solde 0,02234567 BTC.',
  });
  w.api.balance('SOL', '1.5');
  await cycle(w);
  assert.deepEqual(w.fake.sceneEvents.at(-1).data.change, 1.5);
  assert.equal(w.fake.sceneEvents.length, 3);
  await cycle(w);
  assert.equal(w.fake.sceneEvents.length, 3);
});

test('balance_changed: a change made while stopped is reported once at the restart', async (t) => {
  const key = createKey();
  const first = await createWorld({ key });
  await first.app.stop();
  const saved = JSON.parse(await readFile(join(first.dataDir, 'coinbase.json'), 'utf8'));
  // The key is recognized by a hash: neither its name nor its secret is kept.
  assert.ok(!JSON.stringify(saved).includes(key.name));
  assert.equal(saved.balances[UUIDS.BTC], 0.01234567);
  first.api.balance('BTC', '0.1');
  const second = await world(t, { key, api: first.api, dataDir: first.dataDir });
  assert.deepEqual(
    second.fake.sceneEvents.map((e) => [e.data.currency, e.data.change]),
    [['BTC', 0.08765433]],
  );
});

test('balance_changed: another key is a new starting point, without events', async (t) => {
  const key = createKey();
  const first = await createWorld({ key });
  await first.app.stop();
  const other = { ...createKey(), name: 'f0e1d2c3-b4a5-4968-8778-695a4b3c2d1e' };
  const clock = createClock();
  const api = createApi({ key: other, now: clock.now });
  api.balance('BTC', '7');
  const second = await world(t, { key: other, api, clock, dataDir: first.dataDir });
  assert.equal(second.monitor.keyState, 'ok');
  assert.deepEqual(second.fake.sceneEvents, []);
});

test('a key that can trade or transfer is never used to read the account', async (t) => {
  for (const permission of ['can_trade', 'can_transfer']) {
    const key = createKey();
    const clock = createClock();
    const api = createApi({ key, now: clock.now });
    api.permissions[permission] = true;
    const w = await world(t, { key, api, clock });
    assert.equal(w.monitor.keyState, 'unsafe');
    assert.ok(!w.api.paths().includes('/api/v3/brokerage/accounts'));
    assert.deepEqual(
      w.fake.discoveredDevices.map((d) => d.name),
      ['BTC/EUR (Coinbase)', 'ETH/EUR (Coinbase)'],
    );
    assert.equal(w.fake.connectionStatus.connected, false);
    assert.match(w.fake.connectionStatus.message.fr, /lecture seule/);
  }
});

test('a refused key, then a key fixed in the configuration', async (t) => {
  const key = createKey();
  const other = { ...createKey(), name: 'f0e1d2c3-b4a5-4968-8778-695a4b3c2d1e' };
  const w = await world(t, { key, config: keyConfig(other) });
  assert.equal(w.monitor.keyState, 'rejected');
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.en, /refuses the API key/);
  // Rates still read.
  assert.equal(w.monitor.rateList().length, 2);
  await w.fake.configUpdated(keyConfig(key));
  assert.equal(w.monitor.keyState, 'ok');
  assert.deepEqual(w.fake.connectionStatus, { connected: true });
});

test('a key that cannot be parsed is said, without any request with it', async (t) => {
  const w = await world(t, { config: { api_key_name: 'x', api_private_key: 'not a key' } });
  assert.equal(w.monitor.keyState, 'invalid');
  assert.ok(w.api.paths().every((path) => path === '/v2/exchange-rates'));
  assert.match(w.fake.connectionStatus.message.fr, /illisible/);
});

test('a key without the View permission is said', async (t) => {
  const key = createKey();
  const clock = createClock();
  const api = createApi({ key, now: clock.now });
  api.permissions.can_view = false;
  const w = await world(t, { key, api, clock });
  assert.equal(w.monitor.keyState, 'noView');
  assert.match(w.fake.connectionStatus.message.en, /View permission/);
});

test('Coinbase down: the last values kept, said, then back', async (t) => {
  const w = await world(t, { key: createKey() });
  await createAll(w);
  w.api.down = 503;
  await cycle(w);
  assert.equal(w.monitor.total(), 1566.86);
  assert.deepEqual(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.fr, /ne répond pas/);
  w.api.down = false;
  await cycle(w);
  assert.deepEqual(w.fake.connectionStatus, { connected: true });
});

test('Coinbase refusing (429): the next cycles are spaced out', async (t) => {
  const w = await world(t);
  w.api.down = 429;
  await cycle(w);
  const count = w.api.requests.length;
  // 5 min × 2: the next cycle, 5 minutes later, is skipped.
  await cycle(w);
  assert.equal(w.api.requests.length, count);
  assert.match(w.fake.connectionStatus.message.en, /refuses the requests/);
  w.api.down = false;
  await cycle(w, 10);
  assert.ok(w.api.requests.length > count);
});

test('a key given Trade later is no longer used from the next cycle', async (t) => {
  const w = await world(t, { key: createKey() });
  await createAll(w);
  assert.equal(w.monitor.keyState, 'ok');
  w.api.permissions.can_trade = true;
  const before = w.api.paths().filter((p) => p.endsWith('/accounts')).length;
  await cycle(w);
  assert.equal(w.monitor.keyState, 'unsafe');
  assert.equal(w.api.paths().filter((p) => p.endsWith('/accounts')).length, before);
  assert.equal(w.fake.connectionStatus.connected, false);
});

test('a wallet missing from one reading is no change when it comes back', async (t) => {
  const w = await world(t, { key: createKey() });
  const original = w.api.fetch;
  w.api.fetch = async (input, init) => {
    const response = await original(input, init);
    if (!new URL(input).pathname.endsWith('/accounts')) {
      return response;
    }
    const body = JSON.parse(await response.text());
    body.accounts = body.accounts.filter((a) => a.currency !== 'ETH');
    return { status: response.status, text: async () => JSON.stringify(body) };
  };
  w.monitor.fetch = w.api.fetch;
  await cycle(w);
  w.monitor.fetch = original;
  await cycle(w);
  assert.deepEqual(w.fake.sceneEvents, []);
});

test('available plus on hold is summed without float noise', async (t) => {
  const key = createKey();
  const clock = createClock();
  const api = createApi({ key, now: clock.now });
  api.balance('ETH', '0.1', '0.2');
  const w = await world(t, { key, api, clock });
  assert.equal(w.monitor.accounts.find((a) => a.currency === 'ETH').balance, 0.3);
});

test('the container reads by itself, on its own timer (no poll from Gladys needed)', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const clock = createClock(START);
  const api = createApi({ now: clock.now });
  const { createFakeGladys } = await import('@gladysassistant/integration-sdk/testing');
  const { registerHandlers } = await import('../src/app.js');
  const { Store } = await import('../src/store.js');
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const gladys = createFakeGladys({ config: { refresh_interval: '10' } });
  const app = registerHandlers(gladys, {
    store: new Store(mkdtempSync(join(tmpdir(), 'gladys-coinbase-'))),
    fetch: api.fetch,
    timers: true,
    now: clock.now,
  });
  t.after(() => app.stop());
  await gladys.connect();
  await app.ready;
  await app.monitor.running;
  const count = api.requests.length;
  clock.advance(10 * 60 * 1000);
  t.mock.timers.tick(10 * 60 * 1000);
  await app.monitor.running;
  assert.equal(api.requests.length, count + 1);
});

test('a reconnection publishes everything again', async (t) => {
  const w = await world(t, { key: createKey() });
  await createAll(w);
  const count = w.fake.states.length;
  await w.gladys.disconnect?.();
  await w.gladys.connect();
  await w.app.monitor.running;
  assert.ok(w.fake.states.length > count);
});
