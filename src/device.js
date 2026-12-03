// -----------------------------------------------------------------------------
// The Gladys devices (features checked against the Gladys front, see
// test/gladys-rules.test.js):
//
//   - wallet (one per non-empty wallet of the account, platform id: the
//     Coinbase account uuid, stable), named after the wallet ("BTC Wallet"):
//       balance  currency/decimal, unit bitcoin, ethereum, litecoin,
//                dogecoin, euro, dollar or pound-sterling when the currency is
//                one of those (no unit otherwise: the name says which);
//       value    currency/decimal, the balance in the valuation currency;
//   - total (one, when a key is set): value  currency/decimal, the sum of the
//     wallets' values;
//   - rate (one per followed pair, platform id: the pair "BTC-EUR"):
//       rate     currency/decimal, one unit of the base in the quote currency.
//
// All read only, published with should_poll: false: the readings run in the
// container (src/monitor.js).
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as CATEGORIES,
  DEVICE_FEATURE_TYPES as TYPES,
  DEVICE_FEATURE_UNITS as UNITS,
} from '@gladysassistant/integration-sdk';
import { NAMES } from './texts.js';

export const DEVICE_TYPES = { WALLET: 'wallet', TOTAL: 'total', RATE: 'rate' };

// Display bounds only (the core never applies them): wide enough for a
// balance of a meme coin or a value in yen.
const MAX_AMOUNT = 1e15;

const CURRENCY_UNITS = {
  BTC: UNITS.BITCOIN,
  ETH: UNITS.ETHEREUM,
  LTC: UNITS.LITECOIN,
  DOGE: UNITS.DOGECOIN,
  EUR: UNITS.EURO,
  USD: UNITS.DOLLAR,
  GBP: UNITS.POUND_STERLING,
};

/** The Gladys unit of an amount in this currency, or undefined. */
export const unitOf = (code) => CURRENCY_UNITS[code];

/** A platform id holds letters, digits and dashes only (a uuid, a pair). */
const platformId = (text) => String(text).replace(/[^A-Za-z0-9-]/g, '_');

export function walletIds(gladys, uuid) {
  const ids = gladys.externalIds(DEVICE_TYPES.WALLET, platformId(uuid));
  return { device: ids.device, balance: ids.feature('balance'), value: ids.feature('value') };
}

export function totalIds(gladys) {
  const ids = gladys.externalIds(DEVICE_TYPES.TOTAL, 'account');
  return { device: ids.device, value: ids.feature('value') };
}

export function rateIds(gladys, pair) {
  const ids = gladys.externalIds(DEVICE_TYPES.RATE, platformId(pair));
  return { device: ids.device, rate: ids.feature('rate') };
}

const amount = (name, externalId, unit) => ({
  name,
  external_id: externalId,
  category: CATEGORIES.CURRENCY,
  type: TYPES.CURRENCY.DECIMAL,
  read_only: true,
  has_feedback: false,
  keep_history: true,
  min: 0,
  max: MAX_AMOUNT,
  ...(unit ? { unit } : {}),
});

const names = (language) => NAMES[language] ?? NAMES.fr;

/** The device of a wallet `{ uuid, name, currency }`. */
export function buildWalletDevice(gladys, wallet, valuation, language = 'fr') {
  const ids = walletIds(gladys, wallet.uuid);
  const n = names(language);
  return {
    name: `Coinbase ${wallet.name}`,
    external_id: ids.device,
    model: `Coinbase ${wallet.currency}`,
    should_poll: false,
    params: [],
    features: [
      amount(n.balance, ids.balance, unitOf(wallet.currency)),
      amount(n.value, ids.value, unitOf(valuation)),
    ],
  };
}

/** The device of the whole account. */
export function buildTotalDevice(gladys, valuation, language = 'fr') {
  const ids = totalIds(gladys);
  const n = names(language);
  return {
    name: n.totalDevice,
    external_id: ids.device,
    model: 'Coinbase',
    should_poll: false,
    params: [],
    features: [amount(n.total, ids.value, unitOf(valuation))],
  };
}

/** The device of a followed rate `{ base, quote, pair }`. */
export function buildRateDevice(gladys, { base, quote, pair }, language = 'fr') {
  const ids = rateIds(gladys, pair);
  return {
    name: `${base}/${quote} (Coinbase)`,
    external_id: ids.device,
    model: 'Coinbase exchange rate',
    should_poll: false,
    params: [],
    features: [amount(names(language).rate, ids.rate, unitOf(quote))],
  };
}
