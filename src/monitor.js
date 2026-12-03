// -----------------------------------------------------------------------------
// The monitor: reads the exchange rates and, with an API key, the wallets of
// the Coinbase account; publishes the devices and their states, fires the
// scene trigger and serves the widget and the actions.
//
// Cadence: one cycle every `refresh_interval` minutes, from a timer of the
// container (should_poll: false). A cycle reads the public rates of the
// valuation currency (and of the other quote currencies of the followed
// rates), then, with a key, the wallets. What the key may do is checked at
// the start, every 6 hours, and after each change of configuration: a key that
// can trade or transfer is never used. A refusal of Coinbase (429) spaces the
// next cycles out, up to one hour.
//
// Trigger balance_changed: the balance of a wallet (available + on hold)
// differs from the last reading: a deposit, a purchase, a sale, a reward. The
// balances are kept under /data, so a change made while the integration was
// stopped is still reported once; the first reading of a key is the starting
// point, without event.
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';
import { createLogger } from '@gladysassistant/integration-sdk';
import { KeyFormatError, parseCredentials } from './cdp-key.js';
import {
  AuthError,
  PermissionError,
  RefusedError,
  UnknownCurrencyError,
  fetchAccounts,
  fetchKeyPermissions,
  fetchRates,
} from './coinbase.js';
import { parsePair, quotesOf } from './config.js';
import {
  buildRateDevice,
  buildTotalDevice,
  buildWalletDevice,
  rateIds,
  totalIds,
  walletIds,
} from './device.js';
import { PHRASES, STATUS, decimalsOf, formatAmount, join, render } from './texts.js';

const logger = createLogger({ name: 'coinbase' });

export const WIDGET_KEY = 'portfolio';
export const TRIGGERS = { BALANCE: 'balance_changed' };

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

export const DEFAULT_TIMINGS = {
  heartbeatMs: 12 * HOUR,
  permissionsMs: 6 * HOUR,
  maxBackoffMs: HOUR,
  // A rate asked by a scene action is read again past this age.
  rateCacheMs: MINUTE,
  // requestWidgetRefresh is rate-limited to one call every 10 s by the core.
  widgetRefreshMs: 10000,
};

// Scene events fired by one cycle at most (the core takes 300 a minute).
export const MAX_EVENTS_PER_CYCLE = 20;

/** `value` rounded to `decimals`. */
export const round = (value, decimals) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

/** A rate kept with 6 significant digits, or 2 decimals from 1000 up. */
export const roundRate = (value) =>
  value >= 1000 ? round(value, 2) : Number(value.toPrecision(6));

export class Monitor {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK fake)
   * @param {object} options.store see src/store.js
   * @param {Function} [options.fetch] fetch
   * @param {boolean} [options.timers] false: no background timer (tests drive the cycles)
   * @param {Function} [options.now] clock in ms
   * @param {object} [options.timings] overrides of DEFAULT_TIMINGS
   */
  constructor({ gladys, store, fetch: fetchImpl, timers = true, now, timings }) {
    this.gladys = gladys;
    this.store = store;
    this.fetch = fetchImpl ?? ((...args) => fetch(...args));
    this.timers = timers;
    this.now = now ?? (() => Date.now());
    this.timings = { ...DEFAULT_TIMINGS, ...timings };
    this.config = null;
    this.data = emptyData();
    this.credentials = null;
    // none | invalid | unchecked | ok | rejected | unsafe | noView
    this.keyState = 'none';
    this.permissionsAt = -Infinity;
    // quote currency -> { rates, readAt }
    this.rates = new Map();
    this.unknownQuotes = new Set();
    // The wallets of the last reading (null: never read with this key).
    this.accounts = null;
    this.lastSuccessAt = null;
    this.lastCycleAt = -Infinity;
    this.refusals = 0;
    this.refusedUntil = -Infinity;
    this.discovered = null;
    this.statusMessage = undefined;
    this.cycleTimer = null;
    this.running = null;
    this.lastRefreshAt = -Infinity;
    this.refreshTimer = null;
    this.signature = null;
    this.stopped = false;
    // Keys of the failures already logged, so a repeated one is not logged again.
    this.failing = new Set();
  }

  /** Log a failure once (warn or error), then at debug until `recovered(key)`. */
  failed(key, level, message, err) {
    const details = err ? [message, err] : [message];
    if (this.failing.has(key)) {
      logger.debug(...details);
      return;
    }
    this.failing.add(key);
    logger[level](...details);
  }

  /** One line when a failure logged by `failed(key)` is over. */
  recovered(key, message) {
    if (this.failing.delete(key)) {
      logger.info(message);
    }
  }

  // --- Lifecycle -------------------------------------------------------------

  async start(config) {
    const saved = await this.store.load();
    if (saved?.version === 1 && saved.balances && typeof saved.balances === 'object') {
      this.data = { ...emptyData(), key: saved.key ?? null, balances: saved.balances };
    }
    this.applyConfig(config);
    logger.info(
      `Started: ${config.pairs.length} rate(s), ${this.credentials ? 'with' : 'without'} API key, every ${config.refreshMinutes} min`,
    );
    this.schedule();
    this.runCycle();
  }

  /** Reconnection: Gladys may have restarted, publish everything again. */
  async resync(config) {
    this.config = config;
    this.discovered = null;
    await this.publishDiscovered();
    this.statusMessage = undefined;
    await this.updateConnectionStatus();
    this.gladys.forgetPublishedStates?.();
    await this.publishStates();
    this.requestRefresh();
  }

  async reconfigure(config) {
    await this.running;
    this.applyConfig(config);
    logger.info('Configuration saved');
    // The language may have changed: the names of the next devices with it.
    this.discovered = null;
    this.schedule();
    await this.runCycle();
    this.requestRefresh();
  }

  applyConfig(config) {
    const previousKey = this.credentials?.name ?? null;
    this.config = config;
    this.credentials = null;
    this.permissionsAt = -Infinity;
    this.failing.delete('key');
    if (!config.hasKey) {
      this.keyState = 'none';
    } else {
      try {
        this.credentials = parseCredentials(config.keyName, config.privateKey);
        this.keyState = 'unchecked';
      } catch (err) {
        if (!(err instanceof KeyFormatError)) {
          throw err;
        }
        this.keyState = 'invalid';
        this.failed('key', 'warn', err.message);
      }
    }
    if ((this.credentials?.name ?? null) !== previousKey) {
      this.accounts = null;
    }
    this.unknownQuotes.clear();
    for (const quote of this.rates.keys()) {
      if (!quotesOf(config.pairs, config.valuation).includes(quote)) {
        this.rates.delete(quote);
      }
    }
    if (config.invalidPairs.length > 0) {
      logger.warn(`Not a rate, ignored: ${config.invalidPairs.join(', ')}`);
    }
    if (config.droppedPairs > 0) {
      logger.warn(`${config.droppedPairs} rate(s) beyond the limit ignored`);
    }
  }

  async stop() {
    this.stopped = true;
    clearInterval(this.cycleTimer);
    clearTimeout(this.refreshTimer);
    this.cycleTimer = null;
    await this.running?.catch(() => {});
    await this.store.flush();
  }

  schedule() {
    if (!this.timers || this.stopped) {
      return;
    }
    clearInterval(this.cycleTimer);
    this.cycleTimer = setInterval(() => this.runCycle(), this.config.refreshMinutes * MINUTE);
    this.cycleTimer.unref?.();
  }

  // --- Values ------------------------------------------------------------------

  /** One unit of `base` in `quote`, from the rates read; null if unknown. */
  rateOf(base, quote) {
    if (base === quote) {
      return 1;
    }
    const perQuote = this.rates.get(quote)?.rates[base];
    return perQuote ? 1 / perQuote : null;
  }

  /** An amount of `currency` in the valuation currency, rounded; null if no rate. */
  valueOf(currency, amount) {
    const rate = this.rateOf(currency, this.config.valuation);
    return rate === null ? null : round(amount * rate, decimalsOf(this.config.valuation));
  }

  /** The followed rates read so far: `{ base, quote, pair, rate }`. */
  rateList() {
    return this.config.pairs
      .map((pair) => {
        const rate = this.rateOf(pair.base, pair.quote);
        return rate === null ? null : { ...pair, rate: roundRate(rate) };
      })
      .filter(Boolean);
  }

  /** The followed pairs Coinbase does not know. */
  unknownPairs() {
    return this.config.pairs
      .filter(
        ({ base, quote }) =>
          this.unknownQuotes.has(quote) ||
          (this.rates.has(quote) && this.rateOf(base, quote) === null),
      )
      .map(({ pair }) => pair);
  }

  /** The name of a device in Gladys, null if not created. */
  deviceName(externalId) {
    const device = (this.gladys.devices ?? []).find((d) => d.external_id === externalId);
    return typeof device?.name === 'string' && device.name ? device.name : null;
  }

  isCreated(externalId) {
    return (this.gladys.devices ?? []).some((device) => device.external_id === externalId);
  }

  /**
   * The wallets shown: the non-empty ones, and the empty ones already created
   * in Gladys (they go on showing 0); with their value, largest first.
   */
  wallets() {
    if (this.accounts === null) {
      return [];
    }
    return this.accounts
      .filter(
        (account) =>
          account.balance > 0 || this.isCreated(walletIds(this.gladys, account.uuid).device),
      )
      .map((account) => ({ ...account, value: this.valueOf(account.currency, account.balance) }))
      .sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  }

  /** The value of the whole account, null without a reading. */
  total() {
    if (this.accounts === null) {
      return null;
    }
    const sum = this.accounts.reduce(
      (total, account) => total + (this.valueOf(account.currency, account.balance) ?? 0),
      0,
    );
    return round(sum, decimalsOf(this.config.valuation));
  }

  // --- Cycles ------------------------------------------------------------------

  runCycle() {
    if (this.running || this.stopped) {
      return this.running;
    }
    this.running = this.cycle()
      .catch((err) => this.failed('cycle', 'error', 'Refresh cycle failed', err))
      .finally(() => {
        this.running = null;
      });
    return this.running;
  }

  async cycle() {
    const now = this.now();
    this.lastCycleAt = now;
    if (now < this.refusedUntil) {
      logger.debug('Coinbase refused the last requests: this cycle is skipped');
      return;
    }
    const events = [];
    try {
      await this.readRates();
      if (this.credentials) {
        await this.readAccount(events);
      }
      this.refusals = 0;
      this.lastSuccessAt = this.now();
      this.recovered('coinbase', 'Coinbase answers again');
    } catch (err) {
      if (err instanceof RefusedError) {
        this.refusals += 1;
        const wait = Math.min(
          this.timings.maxBackoffMs,
          this.config.refreshMinutes * MINUTE * 2 ** this.refusals,
        );
        this.refusedUntil = now + wait;
        this.failed('coinbase', 'warn', `${err.message}: next try in ${wait / MINUTE} min`);
      } else {
        this.failed('coinbase', 'warn', err.message);
      }
    }
    logger.debug(`Refresh cycle: ${events.length} scene event(s)`);
    this.recovered('cycle', 'Refresh cycles work again');
    await this.publishDiscovered();
    await this.publishStates();
    await this.fireAll(events);
    await this.updateConnectionStatus();
    const signature = JSON.stringify([this.total(), this.wallets(), this.rateList()]);
    if (signature !== this.signature) {
      this.signature = signature;
      this.requestRefresh();
    }
  }

  /** The public rates of every quote currency needed. */
  async readRates() {
    for (const quote of quotesOf(this.config.pairs, this.config.valuation)) {
      try {
        const { rates } = await fetchRates(this.fetch, quote);
        this.rates.set(quote, { rates, readAt: this.now() });
        this.unknownQuotes.delete(quote);
      } catch (err) {
        if (!(err instanceof UnknownCurrencyError)) {
          throw err;
        }
        this.rates.delete(quote);
        if (!this.unknownQuotes.has(quote)) {
          this.unknownQuotes.add(quote);
          logger.warn(`Coinbase does not know the currency ${quote}`);
        }
      }
    }
  }

  /** The key's permissions when due, then the wallets. */
  async readAccount(events) {
    const now = this.now();
    try {
      if (now - this.permissionsAt >= this.timings.permissionsMs) {
        const permissions = await fetchKeyPermissions(this.fetch, this.credentials, this.now);
        this.permissionsAt = now;
        if (permissions.canTrade || permissions.canTransfer) {
          this.keyState = 'unsafe';
        } else if (!permissions.canView) {
          this.keyState = 'noView';
        } else {
          this.keyState = 'ok';
        }
      }
      if (this.keyState === 'unsafe') {
        // Never used, and what was read with it is forgotten.
        this.accounts = null;
        this.failed('key', 'warn', 'The API key can trade or transfer: it is not used');
        return;
      }
      if (this.keyState === 'noView') {
        this.failed('key', 'warn', 'The API key cannot view the account');
        return;
      }
      const accounts = await fetchAccounts(this.fetch, this.credentials, this.now);
      this.keyState = 'ok';
      this.recovered('key', 'The API key works');
      this.checkBalances(accounts, events);
      this.accounts = accounts;
    } catch (err) {
      if (err instanceof AuthError) {
        this.keyState = 'rejected';
        this.permissionsAt = -Infinity;
        this.failed('key', 'warn', err.message);
        return;
      }
      if (err instanceof PermissionError) {
        this.keyState = 'noView';
        this.permissionsAt = -Infinity;
        this.failed('key', 'warn', err.message);
        return;
      }
      throw err;
    }
  }

  /** Compares the new balances with the kept ones; the changes as events. */
  checkBalances(accounts, events) {
    // The key is recognized by a hash of its name: its name is not kept.
    const key = createHash('sha256').update(this.credentials.name).digest('hex').slice(0, 16);
    const known = this.data.key === key;
    const previous = known ? this.data.balances : {};
    const balances = {};
    for (const account of accounts) {
      balances[account.uuid] = account.balance;
      if (!known) {
        continue;
      }
      const before = previous[account.uuid] ?? 0;
      const change = round(account.balance - before, decimalsOf(account.currency));
      if (change !== 0) {
        events.push({ account, change });
      }
    }
    this.data = { ...emptyData(), key, balances };
    this.store.save(this.data);
  }

  // --- Scene events ------------------------------------------------------------

  async fireAll(events) {
    for (const [index, event] of events.entries()) {
      if (index >= MAX_EVENTS_PER_CYCLE) {
        logger.debug(`${events.length - index} more scene event(s) not sent`);
        break;
      }
      await this.fire(event);
    }
  }

  async fire({ account, change }) {
    const data = this.eventData(account, change);
    logger.debug(`Balance changed: ${account.currency} ${change > 0 ? '+' : ''}${change}`);
    try {
      await this.gladys.publishSceneEvent(TRIGGERS.BALANCE, data);
      this.recovered('scene', 'Scene triggers work again');
    } catch (err) {
      this.failed('scene', 'warn', `Firing the scene trigger failed: ${err.message}`);
    }
  }

  /** The flat data of a scene event (fields, then variables of the manifest). */
  eventData(account, change) {
    const language = this.config.language;
    const { valuation } = this.config;
    const direction = change > 0 ? 'increase' : 'decrease';
    const params = {
      name: account.name,
      change: formatAmount(Math.abs(change), account.currency, language),
      balance: formatAmount(account.balance, account.currency, language),
    };
    return {
      direction,
      currency: account.currency,
      name: account.name,
      change,
      balance: account.balance,
      change_value: this.valueOf(account.currency, change) ?? 0,
      value: this.valueOf(account.currency, account.balance) ?? 0,
      valuation_currency: valuation,
      text: (PHRASES[language] ?? PHRASES.fr)[direction](params),
    };
  }

  // --- Devices and states --------------------------------------------------------

  devices() {
    const { valuation, language } = this.config;
    const devices = this.rateList().map((pair) => buildRateDevice(this.gladys, pair, language));
    if (this.accounts !== null) {
      devices.unshift(
        buildTotalDevice(this.gladys, valuation, language),
        ...this.wallets().map((wallet) =>
          buildWalletDevice(this.gladys, wallet, valuation, language),
        ),
      );
    }
    return devices;
  }

  async publishDiscovered() {
    if (!this.config) {
      return;
    }
    const devices = this.devices();
    const signature = JSON.stringify(devices);
    if (signature === this.discovered) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.discovered = signature;
      this.recovered('discovery', 'Publishing the devices works again');
    } catch (err) {
      this.failed('discovery', 'warn', `Publishing the devices failed: ${err.message}`);
    }
  }

  states() {
    const states = [];
    const push = (deviceId, featureId, value) => {
      if (value !== null && value !== undefined && this.isCreated(deviceId)) {
        states.push({ device_feature_external_id: featureId, state: value });
      }
    };
    for (const wallet of this.wallets()) {
      const ids = walletIds(this.gladys, wallet.uuid);
      push(ids.device, ids.balance, wallet.balance);
      push(ids.device, ids.value, wallet.value);
    }
    const total = totalIds(this.gladys);
    push(total.device, total.value, this.total());
    for (const pair of this.rateList()) {
      const ids = rateIds(this.gladys, pair.pair);
      push(ids.device, ids.rate, pair.rate);
    }
    return states;
  }

  async publishStates() {
    const states = this.states();
    if (states.length === 0) {
      return;
    }
    try {
      await this.gladys.publishChangedStates(states, { heartbeat: this.timings.heartbeatMs });
      this.recovered('publish', 'Publishing the states works again');
    } catch (err) {
      // Sent again at the next cycle (the SDK forgets what Gladys refused).
      this.failed('publish', 'warn', `Publishing the states failed: ${err.message}`);
    }
  }

  /** The problems of the moment, as one multi-language message (or undefined). */
  problems() {
    const parts = [];
    if (this.failing.has('coinbase')) {
      parts.push(render(STATUS, this.now() < this.refusedUntil ? 'refused' : 'down'));
    }
    const keyMessages = {
      none: 'noKey',
      invalid: 'keyInvalid',
      rejected: 'rejected',
      unsafe: 'unsafe',
      noView: 'noView',
    };
    if (keyMessages[this.keyState]) {
      parts.push(render(STATUS, keyMessages[this.keyState]));
    }
    const unknown = this.unknownPairs();
    if (unknown.length > 0) {
      parts.push(render(STATUS, 'unknownRate', { values: unknown.join(', ') }));
    }
    if (this.config.invalidPairs.length > 0) {
      parts.push(render(STATUS, 'invalid', { values: this.config.invalidPairs.join(', ') }));
    }
    if (this.config.droppedPairs > 0) {
      parts.push(render(STATUS, 'dropped', { count: this.config.droppedPairs }));
    }
    return parts.length > 0 ? join(...parts) : undefined;
  }

  /** Whether Coinbase answers and the key (if any) works. */
  healthy() {
    return (
      !this.failing.has('coinbase') &&
      this.lastSuccessAt !== null &&
      ['none', 'ok', 'unchecked'].includes(this.keyState)
    );
  }

  async updateConnectionStatus() {
    const message = this.problems();
    const connected = this.healthy();
    const key = JSON.stringify([connected, message]);
    if (key === this.statusMessage) {
      return;
    }
    this.statusMessage = key;
    await this.gladys.setConnectionStatus(connected, message).catch(() => {});
  }

  // --- Gladys events -----------------------------------------------------------

  /** Whether an external id is one of the devices this monitor publishes. */
  owns(externalId) {
    return this.devices().some((device) => device.external_id === externalId);
  }

  async onDeviceCreated(device) {
    if (!this.owns(device?.external_id)) {
      return;
    }
    // The SDK forgot the states of the device: everything is published again.
    await this.publishStates();
    this.requestRefresh();
  }

  /** onPoll fallback: should_poll is false, but a Gladys polling anyway gets an answer. */
  async poll(device) {
    if (!this.owns(device?.external_id)) {
      return;
    }
    if (this.now() - this.lastCycleAt >= (this.config.refreshMinutes * MINUTE) / 2) {
      await this.runCycle();
    } else {
      await this.publishStates();
    }
  }

  /** A fresh reading: a new cycle if `force` or the last one is older than one interval. */
  async fresh(force = false) {
    await this.running;
    if (force) {
      this.refusedUntil = Math.min(this.refusedUntil, this.now());
      this.permissionsAt = -Infinity;
    }
    if (force || this.now() - this.lastCycleAt >= this.config.refreshMinutes * MINUTE) {
      await this.runCycle();
    }
  }

  /** A rate typed in a scene action (`BTC`, `ETH-USD`), read now if not recent. */
  async readRate(text) {
    const pair = parsePair(text, this.config.valuation);
    if (pair === null) {
      return null;
    }
    const cached = this.rates.get(pair.quote);
    if (!cached || this.now() - cached.readAt >= this.timings.rateCacheMs) {
      const { rates } = await fetchRates(this.fetch, pair.quote);
      this.rates.set(pair.quote, { rates, readAt: this.now() });
    }
    const rate = this.rateOf(pair.base, pair.quote);
    return { ...pair, rate: rate === null ? null : roundRate(rate) };
  }

  // --- Widget -------------------------------------------------------------------

  requestRefresh() {
    if (this.stopped) {
      return;
    }
    const now = this.now();
    const wait = this.lastRefreshAt + this.timings.widgetRefreshMs - now;
    if (wait <= 0) {
      this.lastRefreshAt = now;
      this.gladys.requestWidgetRefresh(WIDGET_KEY);
    } else if (this.timers && !this.refreshTimer) {
      this.refreshTimer = setTimeout(() => {
        this.refreshTimer = null;
        this.requestRefresh();
      }, wait);
      this.refreshTimer.unref?.();
    }
  }
}

function emptyData() {
  return { version: 1, key: null, balances: {} };
}
