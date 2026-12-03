// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, a fake Coinbase faithful to
// its documentation (the public rates recorded on 03/12/2026, the signed
// endpoints answering only to a valid JWT: algorithm, key name, `iss`, `nbf`,
// `exp`, `uri` and the ES256 or Ed25519 signature checked against the public
// key, nonces never reused), a manual clock, a temporary /data, and the
// integration wired on top through registerHandlers. Nothing touches the network.
// -----------------------------------------------------------------------------

import { generateKeyPairSync, verify } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { Store } from '../../src/store.js';

process.env.LOG_LEVEL ??= 'silent';
process.env.TZ = 'Europe/Paris';

export const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

// The rates were recorded on 03/12/2026 around 09:50 UTC.
export const START = Date.parse('2026-12-03T10:00:00Z');

export const UUIDS = {
  BTC: '8bfc20d7-f7c6-4422-bf07-8243ca4169fe',
  ETH: '2f6bd7a1-3c51-4f0e-9d0e-5b6f1c2a7e31',
  SOL: 'c1d5e8a4-0b7f-4a2e-8f3d-6e9a1b2c3d4e',
  EUR: '5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d',
  USDC: '9e8d7c6b-5a4f-4e3d-a2c1-b0a9f8e7d6c5',
  ZZZ: '0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e',
};

/** A new CDP key: `{ name, secret, publicKey, alg }`, as the CDP portal gives them. */
export function createKey(kind = 'ed25519') {
  if (kind === 'ec') {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    return {
      alg: 'ES256',
      name: 'organizations/00000000-1111-2222-3333-444444444444/apiKeys/55555555-6666-7777-8888-999999999999',
      secret: privateKey.export({ type: 'sec1', format: 'pem' }),
      publicKey,
    };
  }
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const seed = privateKey.export({ type: 'pkcs8', format: 'der' }).subarray(-32);
  const raw = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32);
  return {
    alg: 'EdDSA',
    name: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
    secret: Buffer.concat([seed, raw]).toString('base64'),
    publicKey,
  };
}

const json = (status, body) => ({ status, text: async () => JSON.stringify(body) });
const unauthorized = () => ({ status: 401, text: async () => 'Unauthorized\n' });

/**
 * Fake Coinbase. `api.down`: 'network' (connection refused), a status (429,
 * 503) or false. `api.key`: the key it accepts (from createKey), null: none.
 */
export function createApi({ key = null, now = () => START } = {}) {
  const pages = [fixture('coinbase/accounts-page1.json'), fixture('coinbase/accounts-page2.json')];
  const nonces = new Set();
  const api = {
    key,
    now,
    down: false,
    permissions: fixture('coinbase/key-permissions-view.json'),
    requests: [],
    jwtErrors: [],

    /** Set the available balance of a wallet (and its hold). */
    balance(currency, available, hold = '0') {
      for (const page of pages) {
        for (const account of page.accounts) {
          if (account.currency === currency) {
            account.available_balance.value = String(available);
            account.hold.value = String(hold);
          }
        }
      }
    },

    /** The reason a JWT is refused, null if valid. */
    checkJwt(header, method, path) {
      const match = /^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(header ?? '');
      if (!match || !api.key) {
        return 'no bearer JWT';
      }
      const [, h, p, s] = match;
      const head = JSON.parse(Buffer.from(h, 'base64url').toString());
      const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
      const nowS = Math.floor(api.now() / 1000);
      if (head.alg !== api.key.alg) return `alg ${head.alg}`;
      if (head.kid !== api.key.name || claims.sub !== api.key.name) return 'kid/sub';
      if (head.typ !== 'JWT') return 'typ';
      if (typeof head.nonce !== 'string' || nonces.has(head.nonce)) return 'nonce';
      if (claims.iss !== 'cdp') return 'iss';
      if (!(claims.nbf <= nowS && nowS < claims.exp && claims.exp - claims.nbf <= 120)) {
        return 'nbf/exp';
      }
      if (claims.uri !== `${method} api.coinbase.com${path}`) return `uri ${claims.uri}`;
      const data = Buffer.from(`${h}.${p}`);
      const signature = Buffer.from(s, 'base64url');
      const valid =
        api.key.alg === 'ES256'
          ? verify('sha256', data, { key: api.key.publicKey, dsaEncoding: 'ieee-p1363' }, signature)
          : verify(null, data, api.key.publicKey, signature);
      if (!valid) return 'signature';
      nonces.add(head.nonce);
      return null;
    },

    async fetch(input, init = {}) {
      const url = new URL(input);
      api.requests.push({ url, headers: init.headers ?? {} });
      if (api.down === 'network') {
        throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
      }
      if (api.down) {
        return { status: api.down, text: async () => 'Service Unavailable' };
      }
      if (url.host !== 'api.coinbase.com') {
        return json(404, { message: 'not found' });
      }
      if (url.pathname === '/v2/exchange-rates') {
        const currency = url.searchParams.get('currency');
        if (currency === 'EUR' || currency === 'USD') {
          return json(200, fixture(`coinbase/rates-${currency}.json`));
        }
        return json(400, fixture('coinbase/rates-unknown.json'));
      }
      if (url.pathname.startsWith('/api/v3/brokerage/')) {
        const reason = api.checkJwt(init.headers?.Authorization, 'GET', url.pathname);
        if (reason) {
          api.jwtErrors.push(reason);
          return unauthorized();
        }
        if (url.pathname === '/api/v3/brokerage/key_permissions') {
          return json(200, api.permissions);
        }
        if (url.pathname === '/api/v3/brokerage/accounts') {
          if (!api.permissions.can_view) {
            return json(403, { error: 'PERMISSION_DENIED', message: 'Missing required scopes' });
          }
          const cursor = url.searchParams.get('cursor');
          if (url.searchParams.get('limit') !== '250') {
            return json(400, { error: 'INVALID_ARGUMENT', message: 'unexpected limit' });
          }
          return json(200, cursor === '789100' ? pages[1] : pages[0]);
        }
      }
      return json(404, { error: 'NOT_FOUND', message: 'Not found' });
    },

    /** Paths requested so far, in order. */
    paths() {
      return api.requests.map(({ url }) => url.pathname);
    },
  };
  return api;
}

/** A manual clock. */
export function createClock(start = START) {
  const clock = {
    time: start,
    now: () => clock.time,
    advance(ms) {
      clock.time += ms;
    },
  };
  return clock;
}

/** The configuration of a key. */
export const keyConfig = (key) => ({ api_key_name: key.name, api_private_key: key.secret });

/**
 * @param {object} [options]
 * @param {object} [options.config] raw integration config
 * @param {object|null} [options.key] the key of the account (createKey), set in the config
 * @param {Array} [options.devices] devices already created in Gladys
 */
export async function createWorld({
  key = null,
  config = key ? keyConfig(key) : {},
  devices = [],
  clock = createClock(),
  api = createApi({ key, now: clock.now }),
  connect = true,
  dataDir = mkdtempSync(join(tmpdir(), 'gladys-coinbase-')),
} = {}) {
  const gladys = createFakeGladys({ config, devices });
  const store = new Store(dataDir);
  const app = registerHandlers(gladys, { store, fetch: api.fetch, timers: false, now: clock.now });
  if (connect) {
    await gladys.connect();
    await app.ready;
    await app.monitor.running;
  }
  return { gladys, fake: gladys.fake, app, monitor: app.monitor, api, clock, store, dataDir, key };
}

/** Create every discovered device in Gladys, as the user would. */
export async function createAll(world) {
  for (const device of world.fake.discoveredDevices) {
    await world.fake.deviceCreated(device);
  }
  return world.fake.discoveredDevices;
}

/** The discovered device whose external id ends with `suffix`. */
export const deviceOf = (world, suffix) =>
  world.fake.discoveredDevices.find((device) => device.external_id.endsWith(suffix));

/** The last state published on a feature. */
export const lastState = (world, featureId) =>
  world.fake.states.filter((s) => s.device_feature_external_id === featureId).at(-1);

/** Run one refresh cycle, `minutes` later. */
export async function cycle(world, minutes = 5) {
  world.clock.advance(minutes * 60 * 1000);
  await world.monitor.runCycle();
}

/**
 * Capture the integration's log lines at `level` and above (LOG_LEVEL is read
 * at every call). Returns the lines as `{ level, text }`.
 */
export function captureLogs(t, level = 'info') {
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  const lines = [];
  const record = (...args) => {
    const text = args.map((arg) => (arg instanceof Error ? arg.message : String(arg))).join(' ');
    const match = /^\[[^\]]+\] \[(\w+)\]/.exec(text);
    lines.push({ level: match ? match[1].toLowerCase() : 'raw', text });
  };
  t.mock.method(console, 'log', record);
  t.mock.method(console, 'error', record);
  t.after(() => {
    process.env.LOG_LEVEL = previous;
  });
  return lines;
}

/** A value with the narrow and no-break spaces of Intl turned into plain spaces. */
export const plain = (value) => JSON.parse(JSON.stringify(value).replace(/[\u202f\u00a0]/g, ' '));
