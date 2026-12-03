// -----------------------------------------------------------------------------
// The dashboard widget: valid for the core, within its budget, each block
// hidden on demand, the names given in Gladys.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { UUIDS, createKey, createWorld, deviceOf, plain } from './helpers/world.js';

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

async function content(w, settings = {}, language = 'fr') {
  const ack = await w.fake.widgetGet('portfolio', { language, settings });
  assert.equal(ack.success, true);
  const value = plain(ack.data.content);
  assert.deepEqual(validateWidgetContent(ack.data.content), []);
  const texts = value.components.filter((c) => c.type === 'text');
  assert.ok(value.components.length <= 8 && texts.length <= 2);
  return value;
}

test('the total, the wallets largest first, the rates, the source', async (t) => {
  const w = await world(t, { key: createKey() });
  const { components } = await content(w);
  assert.deepEqual(
    components.map((c) => c.type),
    ['value', 'card-list', 'status', 'text'],
  );
  assert.equal(components[0].value, 1566.86);
  assert.deepEqual(
    components[1].items.map((i) => [i.title, i.subtitle, i.badge.text]),
    [
      ['ETH Wallet', '0,5 ETH', '702,27 €'],
      ['BTC Wallet', '0,01234567 BTC', '602,67 €'],
      ['EUR Wallet', '250,37 €', '250,37 €'],
      ['USDC Wallet', '12,5 USDC', '11,55 €'],
      ['ZZZ Wallet', '3 ZZZ', '–'],
    ],
  );
  assert.equal(
    components[1].items[0].description,
    'Disponible : 0,4 ETH\nBloqué : 0,1 ETH\nCours : 1 ETH = 1 404,54 €',
  );
  assert.deepEqual(
    components[2].items.map((i) => [i.label, i.value]),
    [
      ['BTC/EUR', '48 816,28 €'],
      ['ETH/EUR', '1 404,54 €'],
    ],
  );
  assert.equal(components[3].text, 'Coinbase · 03/12 11:00');
});

test('each block can be hidden (the amounts on a shared screen)', async (t) => {
  const w = await world(t, { key: createKey() });
  const ratesOnly = await content(w, { blocks: ['rates'] });
  assert.deepEqual(
    ratesOnly.components.map((c) => c.type),
    ['status', 'text'],
  );
  const noRates = await content(w, { blocks: ['total', 'wallets'] }, 'de');
  assert.deepEqual(
    noRates.components.map((c) => c.type),
    ['value', 'card-list', 'text'],
  );
});

test('a created wallet shows the name given in Gladys', async (t) => {
  const w = await world(t, { key: createKey() });
  const btc = deviceOf(w, UUIDS.BTC);
  await w.fake.deviceCreated({ ...btc, name: 'Mon bitcoin' });
  const { components } = await content(w);
  assert.equal(components[1].items[1].title, 'Mon bitcoin');
});

test('without a key: the rates, and the caption says why the rest is missing', async (t) => {
  const w = await world(t);
  const { components } = await content(w, {}, 'en');
  assert.deepEqual(
    components.map((c) => c.type),
    ['status', 'text'],
  );
  assert.equal(components[1].text, 'Coinbase · 03/12, 11:00');
});

test('with a refused key, the caption says it', async (t) => {
  const key = createKey();
  const w = await world(t, {
    key,
    config: { api_key_name: 'f0e1d2c3-b4a5-4968-8778-695a4b3c2d1e', api_private_key: key.secret },
  });
  const { components } = await content(w, {}, 'en');
  assert.match(components.at(-1).text, /refuses the API key/);
});
