// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
//
// The API key itself is parsed in src/cdp-key.js: here it is only trimmed.
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

// Currencies the balances are valued in (fiat currencies Coinbase quotes).
export const VALUATION_CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'CAD', 'AUD', 'JPY'];

// Minutes between two readings. One cycle costs one public request per quote
// currency, and one or a few signed requests: far below the Coinbase limits.
export const REFRESH_INTERVALS = ['1', '5', '10', '15', '30', '60'];

// One device per followed rate.
export const MAX_RATES = 20;
// One public request per distinct quote currency at every cycle.
export const MAX_QUOTE_CURRENCIES = 4;

export const DEFAULT_CONFIG = {
  api_key_name: '',
  api_private_key: '',
  valuation_currency: 'EUR',
  rates: 'BTC, ETH',
  refresh_interval: '5',
  language: 'fr',
};

// A currency code as Coinbase lists them: BTC, USDC, 1INCH, SHIB...
const CODE = /^[A-Z0-9]{1,12}$/;

/** A currency code typed by the user, uppercased; null if it cannot be one. */
export function parseCurrency(text) {
  const code = String(text ?? '')
    .trim()
    .toUpperCase();
  return CODE.test(code) ? code : null;
}

/**
 * A rate typed by the user: `BTC` (in the valuation currency), `BTC-USD` or
 * `BTC/USD`. Returns `{ base, quote, pair }` or null.
 */
export function parsePair(text, valuation) {
  const parts = String(text ?? '')
    .trim()
    .toUpperCase()
    .split(/[-/]/);
  if (parts.length > 2) {
    return null;
  }
  const base = parseCurrency(parts[0]);
  const quote = parts.length === 2 ? parseCurrency(parts[1]) : valuation;
  if (base === null || quote === null || base === quote) {
    return null;
  }
  return { base, quote, pair: `${base}-${quote}` };
}

/** The followed rates of a free text; `invalid` lists the rest, `dropped` the excess. */
export function parsePairs(text, valuation) {
  const pairs = [];
  const invalid = [];
  let dropped = 0;
  const tokens = String(text ?? '')
    .split(/[\s,;]+/)
    .map((token) => token.trim())
    .filter(Boolean);
  for (const token of tokens) {
    const parsed = parsePair(token, valuation);
    if (parsed === null) {
      invalid.push(token);
    } else if (pairs.some((pair) => pair.pair === parsed.pair)) {
      continue;
    } else if (
      pairs.length >= MAX_RATES ||
      (!quotesOf(pairs, valuation).includes(parsed.quote) &&
        quotesOf(pairs, valuation).length >= MAX_QUOTE_CURRENCIES)
    ) {
      dropped += 1;
    } else {
      pairs.push(parsed);
    }
  }
  return { pairs, invalid, dropped };
}

/** The distinct quote currencies to read: the valuation currency first. */
export function quotesOf(pairs, valuation) {
  return [...new Set([valuation, ...pairs.map((pair) => pair.quote)])];
}

const pick = (value, allowed, fallback) =>
  allowed.includes(String(value)) ? String(value) : fallback;

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const valuation = pick(
    source.valuation_currency,
    VALUATION_CURRENCIES,
    DEFAULT_CONFIG.valuation_currency,
  );
  // An unset field keeps the default list; a field emptied by the user follows nothing.
  const rates = parsePairs(source.rates ?? DEFAULT_CONFIG.rates, valuation);
  const keyName = typeof source.api_key_name === 'string' ? source.api_key_name.trim() : '';
  const privateKey =
    typeof source.api_private_key === 'string' ? source.api_private_key.trim() : '';
  return {
    keyName,
    privateKey,
    hasKey: keyName !== '' || privateKey !== '',
    valuation,
    pairs: rates.pairs,
    invalidPairs: rates.invalid,
    droppedPairs: rates.dropped,
    refreshMinutes: Number(
      pick(source.refresh_interval, REFRESH_INTERVALS, DEFAULT_CONFIG.refresh_interval),
    ),
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}
