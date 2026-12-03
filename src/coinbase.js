// -----------------------------------------------------------------------------
// The Coinbase API, read only:
//   - GET /v2/exchange-rates?currency=EUR          public, no key: how much of
//     every currency one unit of EUR buys (strings, ~660 currencies);
//   - GET /api/v3/brokerage/key_permissions        signed: what the key may do;
//   - GET /api/v3/brokerage/accounts?limit=250     signed: the wallets of the
//     key's portfolio, paged by `cursor` / `has_next`.
// Nothing else is ever called: no order, no transfer, no write of any kind.
//
// Limits (docs.cdp.coinbase.com): 10,000 public requests an hour per IP for
// the v2 API, 30 private requests a second per key for Advanced Trade. A
// cycle of the integration makes a handful at most.
// -----------------------------------------------------------------------------

import { buildJwt } from './cdp-key.js';

export const API_HOST = 'api.coinbase.com';
const API_URL = `https://${API_HOST}`;
const TIMEOUT_MS = 15000;
// 250 wallets a page; 10 pages is far beyond any real account.
const PAGE_SIZE = 250;
const MAX_PAGES = 10;

/** Coinbase could not be reached, or answered something unexpected. */
export class CoinbaseError extends Error {
  constructor(message, status = null) {
    super(message);
    this.name = 'CoinbaseError';
    this.status = status;
  }
}
/** 401: the key is unknown, revoked, or the signature is refused. */
export class AuthError extends CoinbaseError {}
/** 403: the key may not read this. */
export class PermissionError extends CoinbaseError {}
/** 429: too many requests. */
export class RefusedError extends CoinbaseError {}
/** The base currency of a rate request does not exist at Coinbase. */
export class UnknownCurrencyError extends CoinbaseError {}

async function request(fetchImpl, path, { credentials, now } = {}) {
  const headers = { Accept: 'application/json', 'User-Agent': 'gladys-coinbase' };
  if (credentials) {
    const uri = `GET ${API_HOST}${path.split('?')[0]}`;
    headers.Authorization = `Bearer ${buildJwt(credentials, uri, now())}`;
  }
  let response;
  try {
    response = await fetchImpl(`${API_URL}${path}`, {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const code = err?.cause?.code ?? err?.name ?? 'error';
    throw new CoinbaseError(`Coinbase unreachable (${code})`);
  }
  const text = await response.text().catch(() => '');
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    // 401 answers are plain text ("Unauthorized").
  }
  const { status } = response;
  if (status === 200 && body && typeof body === 'object') {
    return body;
  }
  const detail = typeof body?.message === 'string' ? `: ${body.message.slice(0, 120)}` : '';
  if (status === 401) {
    throw new AuthError(`Coinbase refused the API key (HTTP 401)${detail}`, status);
  }
  if (status === 403) {
    throw new PermissionError(`Coinbase denied access (HTTP 403)${detail}`, status);
  }
  if (status === 429) {
    throw new RefusedError('Coinbase refused too many requests (HTTP 429)', status);
  }
  if (status === 400 && /currency not recognized/i.test(body?.message ?? '')) {
    throw new UnknownCurrencyError('Unknown currency', status);
  }
  throw new CoinbaseError(
    status === 200 ? 'Coinbase answered an unreadable page' : `Coinbase answered HTTP ${status}`,
    status,
  );
}

const number = (value) => {
  const parsed = typeof value === 'string' || typeof value === 'number' ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * The exchange rates of a currency: `rates[X]` units of X for one unit of `currency`.
 * @returns {Promise<{ currency: string, rates: Record<string, number> }>}
 */
export async function fetchRates(fetchImpl, currency) {
  const body = await request(
    fetchImpl,
    `/v2/exchange-rates?currency=${encodeURIComponent(currency)}`,
  );
  const raw = body?.data?.rates;
  if (!raw || typeof raw !== 'object') {
    throw new CoinbaseError('Coinbase answered an unreadable page');
  }
  const rates = {};
  for (const [code, value] of Object.entries(raw)) {
    const parsed = number(value);
    if (parsed !== null && parsed > 0) {
      rates[code] = parsed;
    }
  }
  return { currency: body.data.currency ?? currency, rates };
}

/** What the key may do. */
export async function fetchKeyPermissions(fetchImpl, credentials, now) {
  const body = await request(fetchImpl, '/api/v3/brokerage/key_permissions', {
    credentials,
    now,
  });
  return {
    canView: body.can_view === true,
    canTrade: body.can_trade === true,
    canTransfer: body.can_transfer === true,
    portfolioType: typeof body.portfolio_type === 'string' ? body.portfolio_type : null,
  };
}

/** One wallet of the answer, numbers parsed; null if unusable. */
export function parseAccount(raw) {
  if (!raw || typeof raw.uuid !== 'string' || typeof raw.currency !== 'string') {
    return null;
  }
  const available = number(raw.available_balance?.value) ?? 0;
  const hold = number(raw.hold?.value) ?? 0;
  return {
    uuid: raw.uuid,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : raw.currency,
    currency: raw.currency,
    available,
    hold,
    // Held funds (open orders) are still the user's: the balance counts them.
    balance: Number((available + hold).toFixed(12)),
    type: typeof raw.type === 'string' ? raw.type : null,
  };
}

/** Every wallet of the key's portfolio. */
export async function fetchAccounts(fetchImpl, credentials, now) {
  const accounts = [];
  let cursor = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const query = new URLSearchParams({ limit: String(PAGE_SIZE) });
    if (cursor) {
      query.set('cursor', cursor);
    }
    const body = await request(fetchImpl, `/api/v3/brokerage/accounts?${query}`, {
      credentials,
      now,
    });
    if (!Array.isArray(body.accounts)) {
      throw new CoinbaseError('Coinbase answered an unreadable page');
    }
    for (const raw of body.accounts) {
      const account = parseAccount(raw);
      if (account && raw.active !== false && !accounts.some((a) => a.uuid === account.uuid)) {
        accounts.push(account);
      }
    }
    if (body.has_next !== true || !body.cursor) {
      return accounts;
    }
    cursor = body.cursor;
  }
  return accounts;
}
