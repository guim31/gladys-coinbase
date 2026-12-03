// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `portfolio`.
//
// Three blocks, each one can be hidden in the widget settings (`blocks`):
//   - total    a value tile: the account in the valuation currency;
//   - wallets  a card-list (8 rows at most, the core's cap), largest first:
//              the wallet as title, its balance as subtitle, its value as
//              badge; tapping a row shows available, on hold and the rate;
//   - rates    a status block (10 rows at most): the followed rates.
// A caption cites the source and the time of the reading, or says what is
// missing (no key, Coinbase silent). Budget: 1 tile, 1 card-list, 1 status,
// 2 texts at most.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { walletIds } from './device.js';
import { WIDGET_KEY, roundRate } from './monitor.js';
import { STATUS, formatAmount, formatDate, formatRate } from './texts.js';

export const MAX_WALLETS = 8;
export const MAX_RATES = 10;
export const TTL_SECONDS = 300;
export const BLOCKS = ['total', 'wallets', 'rates'];

export const TEXT = {
  total: { en: 'Total', fr: 'Total', de: 'Gesamt', es: 'Total' },
  waiting: {
    en: 'Waiting for Coinbase…',
    fr: 'En attente de Coinbase…',
    de: 'Warte auf Coinbase…',
    es: 'Esperando a Coinbase…',
  },
  available: { en: 'Available', fr: 'Disponible', de: 'Verfügbar', es: 'Disponible' },
  hold: { en: 'On hold', fr: 'Bloqué', de: 'Gesperrt', es: 'Retenido' },
  rate: { en: 'Rate', fr: 'Cours', de: 'Kurs', es: 'Cotización' },
  noRate: { en: 'No rate', fr: 'Pas de cours', de: 'Kein Kurs', es: 'Sin cotización' },
  shown: { en: 'shown', fr: 'affichés', de: 'angezeigt', es: 'mostrados' },
};

const t = (text, language) => text[language] ?? text.en;
const clip = (text, max) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

/** The blocks to show, from the `blocks` setting (every block when unset). */
export function blocksOf(settings = {}) {
  const chosen = Array.isArray(settings?.blocks) ? settings.blocks : BLOCKS;
  return BLOCKS.filter((block) => chosen.includes(block));
}

/** One row of the wallet list, and its detail panel. */
export function walletItem(wallet, monitor, language) {
  const { valuation } = monitor.config;
  const colon = language === 'fr' ? ' : ' : ': ';
  const rate = monitor.rateOf(wallet.currency, valuation);
  const description = [
    `${t(TEXT.available, language)}${colon}${formatAmount(wallet.available, wallet.currency, language)}`,
    wallet.hold > 0
      ? `${t(TEXT.hold, language)}${colon}${formatAmount(wallet.hold, wallet.currency, language)}`
      : null,
    wallet.currency === valuation
      ? null
      : `${t(TEXT.rate, language)}${colon}${rate === null ? t(TEXT.noRate, language) : `1 ${wallet.currency} = ${formatRate(roundRate(rate), valuation, language)}`}`,
  ]
    .filter(Boolean)
    .join('\n');
  return {
    // The name given in Gladys once the wallet is created, the Coinbase one before.
    title: clip(
      monitor.deviceName(walletIds(monitor.gladys, wallet.uuid).device) ?? wallet.name,
      60,
    ),
    subtitle: clip(formatAmount(wallet.balance, wallet.currency, language), 60),
    badge: {
      text: clip(wallet.value === null ? '–' : formatAmount(wallet.value, valuation, language), 16),
      color: WIDGET_COLORS.NEUTRAL,
    },
    description,
  };
}

/** The caption: the source and the time, or what is missing. */
function caption(monitor, language) {
  const problem = monitor.problems();
  const updated = monitor.lastSuccessAt;
  if (updated === null) {
    return clip(problem?.[language] ?? t(TEXT.waiting, language), 80);
  }
  const base = `Coinbase · ${formatDate(updated, language)}`;
  if (monitor.failing.has('coinbase')) {
    return clip(`${base} · ${STATUS[language].down}`, 80);
  }
  if (monitor.keyState !== 'none' && monitor.keyState !== 'ok' && problem) {
    return clip(problem[language], 80);
  }
  return base;
}

export const WIDGETS = {
  [WIDGET_KEY]: {
    async get(monitor, { language = 'en', settings } = {}) {
      const lang = STATUS[language] ? language : 'en';
      const blocks = blocksOf(settings);
      const components = [];
      const { valuation } = monitor.config;
      const total = monitor.total();
      if (blocks.includes('total') && total !== null) {
        components.push({
          type: 'value',
          value: total,
          unit: valuation,
          label: t(TEXT.total, lang),
          icon: 'dollar-sign',
        });
      }
      const wallets = monitor.wallets();
      let extra = '';
      if (blocks.includes('wallets') && wallets.length > 0) {
        components.push({
          type: 'card-list',
          display: 'list',
          items: wallets.slice(0, MAX_WALLETS).map((wallet) => walletItem(wallet, monitor, lang)),
        });
        if (wallets.length > MAX_WALLETS) {
          extra = ` · ${MAX_WALLETS}/${wallets.length} ${t(TEXT.shown, lang)}`;
        }
      }
      const rates = monitor.rateList();
      if (blocks.includes('rates') && rates.length > 0) {
        components.push({
          type: 'status',
          items: rates.slice(0, MAX_RATES).map((pair) => ({
            label: `${pair.base}/${pair.quote}`,
            value: clip(formatRate(pair.rate, pair.quote, lang), 40),
            color: WIDGET_COLORS.INFO,
          })),
        });
      }
      components.push({
        type: 'text',
        variant: 'caption',
        text: clip(`${caption(monitor, lang)}${extra}`, 80),
      });
      return { ttl_seconds: TTL_SECONDS, components };
    },
  },
};
