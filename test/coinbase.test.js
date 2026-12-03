// -----------------------------------------------------------------------------
// The Coinbase client against the fake Coinbase: the recorded public rates,
// the signed endpoints, the pages of wallets, and every failure mapped to its
// error class.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCredentials } from '../src/cdp-key.js';
import {
  AuthError,
  CoinbaseError,
  PermissionError,
  RefusedError,
  UnknownCurrencyError,
  fetchAccounts,
  fetchKeyPermissions,
  fetchRates,
  parseAccount,
} from '../src/coinbase.js';
import { START, createApi, createKey } from './helpers/world.js';

const now = () => START;

test('rates: parsed as numbers, recorded values', async () => {
  const api = createApi();
  const { currency, rates } = await fetchRates(api.fetch, 'EUR');
  assert.equal(currency, 'EUR');
  assert.equal(rates.EUR, 1);
  assert.equal(rates.BTC, 0.0000204849693586);
  assert.equal(api.requests[0].url.href, 'https://api.coinbase.com/v2/exchange-rates?currency=EUR');
  // Public: no key sent.
  assert.equal(api.requests[0].headers.Authorization, undefined);
});

test('rates: an unknown currency is its own error (the real answer of Coinbase)', async () => {
  await assert.rejects(fetchRates(createApi().fetch, 'NOPE'), UnknownCurrencyError);
});

test('accounts: every page read with a fresh JWT, numbers parsed, hold counted', async () => {
  const key = createKey();
  const api = createApi({ key });
  const accounts = await fetchAccounts(api.fetch, parseCredentials(key.name, key.secret), now);
  assert.deepEqual(api.jwtErrors, []);
  assert.deepEqual(
    api.requests.map(({ url }) => url.search),
    ['?limit=250', '?limit=250&cursor=789100'],
  );
  assert.deepEqual(
    accounts.map((a) => [a.currency, a.balance]),
    [
      ['BTC', 0.01234567],
      ['ETH', 0.5],
      ['SOL', 0],
      ['EUR', 250.37],
      ['USDC', 12.5],
      ['ZZZ', 3],
    ],
  );
  assert.deepEqual(
    { available: accounts[1].available, hold: accounts[1].hold, name: accounts[1].name },
    { available: 0.4, hold: 0.1, name: 'ETH Wallet' },
  );
});

test('key permissions: read as booleans', async () => {
  const key = createKey('ec');
  const api = createApi({ key });
  const permissions = await fetchKeyPermissions(
    api.fetch,
    parseCredentials(key.name, key.secret),
    now,
  );
  assert.deepEqual(permissions, {
    canView: true,
    canTrade: false,
    canTransfer: false,
    portfolioType: 'DEFAULT',
  });
});

test('failures: wrong key 401, missing scope 403, 429, 503, network, garbage', async () => {
  const key = createKey();
  const other = { ...createKey(), name: 'f0e1d2c3-b4a5-4968-8778-695a4b3c2d1e' };
  const api = createApi({ key });
  const wrong = parseCredentials(other.name, other.secret);
  await assert.rejects(fetchAccounts(api.fetch, wrong, now), AuthError);
  // Right name, wrong private key: the signature is refused.
  const forged = parseCredentials(key.name, other.secret);
  await assert.rejects(fetchAccounts(api.fetch, forged, now), AuthError);
  assert.deepEqual(api.jwtErrors, ['kid/sub', 'signature']);
  // An expired JWT (clock of the container two hours late).
  await assert.rejects(
    fetchAccounts(api.fetch, parseCredentials(key.name, key.secret), () => START - 2 * 3600e3),
    AuthError,
  );
  api.permissions.can_view = false;
  await assert.rejects(
    fetchAccounts(api.fetch, parseCredentials(key.name, key.secret), now),
    PermissionError,
  );
  api.down = 429;
  await assert.rejects(fetchRates(api.fetch, 'EUR'), RefusedError);
  api.down = 503;
  await assert.rejects(fetchRates(api.fetch, 'EUR'), {
    message: 'Coinbase answered HTTP 503',
  });
  api.down = 'network';
  await assert.rejects(fetchRates(api.fetch, 'EUR'), {
    name: 'CoinbaseError',
    message: 'Coinbase unreachable (ECONNREFUSED)',
  });
  const garbage = async () => ({ status: 200, text: async () => '<html>' });
  await assert.rejects(fetchRates(garbage, 'EUR'), CoinbaseError);
});

test('a wallet without uuid or currency is skipped, missing amounts read as 0', () => {
  assert.equal(parseAccount({ name: 'x' }), null);
  assert.deepEqual(parseAccount({ uuid: 'u', currency: 'BTC' }), {
    uuid: 'u',
    name: 'BTC',
    currency: 'BTC',
    available: 0,
    hold: 0,
    balance: 0,
    type: null,
  });
});
