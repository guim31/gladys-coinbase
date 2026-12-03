// -----------------------------------------------------------------------------
// The scene actions `read_portfolio` (the whole account) and `read_rate` (any
// rate, followed or not), and the configuration action `check_now`. They
// answer with a sentence a scene can send by message or read aloud.
//
// Gladys shows in green what a handler returns and in red what it throws:
// every failure throws an ActionFailure carrying the four languages.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { UnknownCurrencyError } from './coinbase.js';
import { LANGUAGES, parsePair } from './config.js';
import { PHRASES, STATUS, formatAmount, formatRate, formatTime, render } from './texts.js';

const logger = createLogger({ name: 'coinbase-actions' });

export const SCENE_ACTIONS = { PORTFOLIO: 'read_portfolio', RATE: 'read_rate' };
export const CONFIG_ACTION = 'check_now';

/** An error whose message is the multi-language object (red in Gladys). */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

/** The failure of the account, as Gladys should show it; null if it works. */
function accountFailure(monitor) {
  const keyMessages = {
    none: 'noKey',
    invalid: 'keyInvalid',
    rejected: 'rejected',
    unsafe: 'unsafe',
    noView: 'noView',
  };
  if (keyMessages[monitor.keyState]) {
    return render(STATUS, keyMessages[monitor.keyState]);
  }
  if (monitor.accounts === null) {
    return render(STATUS, monitor.failing.has('coinbase') ? 'down' : 'notRead');
  }
  return null;
}

/** The account in words: total, then each wallet. */
export function describeAccount(monitor, language) {
  const phrases = PHRASES[language] ?? PHRASES.fr;
  const { valuation } = monitor.config;
  const wallets = monitor.wallets().filter((wallet) => wallet.balance > 0);
  const total = phrases.portfolio({ total: formatAmount(monitor.total(), valuation, language) });
  if (wallets.length === 0) {
    return `${total} ${phrases.noWallet}`;
  }
  const colon = language === 'fr' ? ' : ' : ': ';
  const lines = wallets.map((wallet) =>
    wallet.currency === valuation
      ? `${wallet.currency}${colon}${formatAmount(wallet.balance, valuation, language)}`
      : phrases.wallet({
          name: wallet.currency,
          balance: formatAmount(wallet.balance, wallet.currency, language),
          value: formatAmount(wallet.value, valuation, language),
        }),
  );
  return `${total} ${lines.join(language === 'fr' ? ' ; ' : '; ')}.`;
}

/** Scene action: the account. Outputs `text`, `total`, `currency`. */
export async function readPortfolio(monitor) {
  await monitor.fresh();
  const failure = accountFailure(monitor);
  if (failure) {
    throw new ActionFailure(failure);
  }
  return {
    text: describeAccount(monitor, monitor.config.language),
    total: monitor.total(),
    currency: monitor.config.valuation,
  };
}

/** Scene action: one rate. Outputs `text`, `rate`, `currency`. */
export async function readRate(monitor, fields = {}) {
  let result;
  try {
    result = await monitor.readRate(fields.pair);
  } catch (err) {
    if (err instanceof UnknownCurrencyError) {
      const pair = parsePair(fields.pair, monitor.config.valuation)?.pair;
      throw new ActionFailure(render(STATUS, 'unknownRate', { values: pair }));
    }
    throw new ActionFailure(render(STATUS, 'down'));
  }
  if (result === null) {
    throw new ActionFailure(render(STATUS, 'noRate'));
  }
  if (result.rate === null) {
    throw new ActionFailure(render(STATUS, 'unknownRate', { values: result.pair }));
  }
  const language = monitor.config.language;
  return {
    text: (PHRASES[language] ?? PHRASES.fr).rate({
      base: result.base,
      rate: formatRate(result.rate, result.quote, language),
    }),
    rate: result.rate,
    currency: result.quote,
  };
}

/** Configuration action: the key, the account and the rates now, in every language. */
export async function checkNow(monitor) {
  await monitor.fresh(true);
  logger.info('Check requested');
  if (monitor.lastSuccessAt === null || monitor.failing.has('coinbase')) {
    throw new ActionFailure(
      render(STATUS, monitor.now() < monitor.refusedUntil ? 'refused' : 'down'),
    );
  }
  const time = monitor.lastSuccessAt;
  if (monitor.keyState === 'none') {
    return Object.fromEntries(
      LANGUAGES.map((language) => [
        language,
        PHRASES[language].checkNoKey({
          count: monitor.rateList().length,
          time: formatTime(time, language),
        }),
      ]),
    );
  }
  const failure = accountFailure(monitor);
  if (failure) {
    throw new ActionFailure(failure);
  }
  return Object.fromEntries(
    LANGUAGES.map((language) => [
      language,
      PHRASES[language].check({
        count: monitor.wallets().filter((wallet) => wallet.balance > 0).length,
        total: formatAmount(monitor.total(), monitor.config.valuation, language),
        time: formatTime(time, language),
      }),
    ]),
  );
}
