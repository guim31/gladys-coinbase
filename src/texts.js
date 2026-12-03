// -----------------------------------------------------------------------------
// Texts produced by the container, in the four languages of Gladys (the
// language of the configuration for the device names and the scene texts, the
// language of the dashboard for the widget), and the number formats.
// -----------------------------------------------------------------------------

export const LOCALES = { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' };
export const LANGS = Object.keys(LOCALES);

// Feature and device names, frozen at creation in Gladys.
export const NAMES = {
  en: {
    balance: 'Balance',
    value: 'Value',
    total: 'Total value',
    rate: 'Rate',
    totalDevice: 'Coinbase total',
  },
  fr: {
    balance: 'Solde',
    value: 'Valeur',
    total: 'Valeur totale',
    rate: 'Cours',
    totalDevice: 'Coinbase total',
  },
  de: {
    balance: 'Guthaben',
    value: 'Wert',
    total: 'Gesamtwert',
    rate: 'Kurs',
    totalDevice: 'Coinbase gesamt',
  },
  es: {
    balance: 'Saldo',
    value: 'Valor',
    total: 'Valor total',
    rate: 'Cotización',
    totalDevice: 'Coinbase total',
  },
};

// Sentences of the actions and of the scene trigger. Functions take `p`.
export const PHRASES = {
  en: {
    portfolio: (p) => `Your Coinbase account is worth ${p.total}.`,
    wallet: (p) => `${p.name}: ${p.balance} (${p.value})`,
    noWallet: 'No wallet holds anything.',
    rate: (p) => `1 ${p.base} is worth ${p.rate} on Coinbase.`,
    increase: (p) => `Coinbase: ${p.name} up by ${p.change}, balance ${p.balance}.`,
    decrease: (p) => `Coinbase: ${p.name} down by ${p.change}, balance ${p.balance}.`,
    check: (p) => `View-only key: ${p.count} wallet(s), total ${p.total}, read at ${p.time}.`,
    checkNoKey: (p) => `No API key: ${p.count} rate(s) read at ${p.time}.`,
  },
  fr: {
    portfolio: (p) => `Votre compte Coinbase vaut ${p.total}.`,
    wallet: (p) => `${p.name} : ${p.balance} (${p.value})`,
    noWallet: 'Aucun portefeuille ne contient quoi que ce soit.',
    rate: (p) => `1 ${p.base} vaut ${p.rate} sur Coinbase.`,
    increase: (p) => `Coinbase : ${p.name} en hausse de ${p.change}, solde ${p.balance}.`,
    decrease: (p) => `Coinbase : ${p.name} en baisse de ${p.change}, solde ${p.balance}.`,
    check: (p) =>
      `Clé en lecture seule : ${p.count} portefeuille(s), total ${p.total}, lu à ${p.time}.`,
    checkNoKey: (p) => `Pas de clé d'API : ${p.count} cours lu(s) à ${p.time}.`,
  },
  de: {
    portfolio: (p) => `Dein Coinbase-Konto ist ${p.total} wert.`,
    wallet: (p) => `${p.name}: ${p.balance} (${p.value})`,
    noWallet: 'Keine Wallet enthält etwas.',
    rate: (p) => `1 ${p.base} ist auf Coinbase ${p.rate} wert.`,
    increase: (p) => `Coinbase: ${p.name} um ${p.change} gestiegen, Guthaben ${p.balance}.`,
    decrease: (p) => `Coinbase: ${p.name} um ${p.change} gesunken, Guthaben ${p.balance}.`,
    check: (p) =>
      `Schlüssel nur zum Lesen: ${p.count} Wallet(s), gesamt ${p.total}, gelesen um ${p.time}.`,
    checkNoKey: (p) => `Kein API-Schlüssel: ${p.count} Kurs(e) gelesen um ${p.time}.`,
  },
  es: {
    portfolio: (p) => `Su cuenta de Coinbase vale ${p.total}.`,
    wallet: (p) => `${p.name}: ${p.balance} (${p.value})`,
    noWallet: 'Ninguna cartera contiene nada.',
    rate: (p) => `1 ${p.base} vale ${p.rate} en Coinbase.`,
    increase: (p) => `Coinbase: ${p.name} sube ${p.change}, saldo ${p.balance}.`,
    decrease: (p) => `Coinbase: ${p.name} baja ${p.change}, saldo ${p.balance}.`,
    check: (p) =>
      `Clave de solo lectura: ${p.count} cartera(s), total ${p.total}, leído a las ${p.time}.`,
    checkNoKey: (p) => `Sin clave de API: ${p.count} cotización(es) leída(s) a las ${p.time}.`,
  },
};

// Connection status and action failure messages, keyed by message.
export const STATUS = {
  en: {
    initFailed: 'The integration could not start: see its logs.',
    down: 'Coinbase does not answer: the last values are kept.',
    refused: 'Coinbase refuses the requests for now: readings are spaced out.',
    noKey: 'No API key: only the exchange rates are read.',
    keyInvalid: 'The API key cannot be read: paste its name and its whole private key again.',
    rejected: 'Coinbase refuses the API key: check its name, and that it is not deleted.',
    unsafe:
      'This API key can trade or transfer funds, so it is not used: create a view-only key instead.',
    noView: 'This API key cannot view the account: create a key with the View permission.',
    notRead: 'The account could not be read yet.',
    unknownRate: (p) => `Unknown to Coinbase: ${p.values}.`,
    invalid: (p) => `Not understood in the configuration: ${p.values}.`,
    dropped: (p) => `${p.count} rate(s) beyond the limit ignored.`,
    noRate: 'Not a rate: give a currency code, such as BTC or BTC-USD.',
  },
  fr: {
    initFailed: "L'intégration n'a pas pu démarrer : voir ses journaux.",
    down: 'Coinbase ne répond pas : les dernières valeurs sont gardées.',
    refused: 'Coinbase refuse les requêtes pour le moment : lectures espacées.',
    noKey: "Pas de clé d'API : seuls les taux de change sont lus.",
    keyInvalid: "La clé d'API est illisible : collez à nouveau son nom et toute sa clé privée.",
    rejected: "Coinbase refuse la clé d'API : vérifiez son nom, et qu'elle n'est pas supprimée.",
    unsafe:
      "Cette clé d'API peut passer des ordres ou transférer des fonds, elle n'est donc pas utilisée : créez une clé en lecture seule.",
    noView:
      "Cette clé d'API ne peut pas consulter le compte : créez une clé avec la permission « View ».",
    notRead: "Le compte n'a pas encore pu être lu.",
    unknownRate: (p) => `Inconnu de Coinbase : ${p.values}.`,
    invalid: (p) => `Non compris dans la configuration : ${p.values}.`,
    dropped: (p) => `${p.count} cours au-delà de la limite ignoré(s).`,
    noRate: 'Pas un cours : indiquez un code de devise, comme BTC ou BTC-USD.',
  },
  de: {
    initFailed: 'Die Integration konnte nicht starten: siehe ihre Protokolle.',
    down: 'Coinbase antwortet nicht: die letzten Werte bleiben erhalten.',
    refused: 'Coinbase lehnt die Anfragen derzeit ab: Abfragen werden seltener.',
    noKey: 'Kein API-Schlüssel: nur die Wechselkurse werden gelesen.',
    keyInvalid:
      'Der API-Schlüssel ist nicht lesbar: füge seinen Namen und den ganzen privaten Schlüssel erneut ein.',
    rejected:
      'Coinbase lehnt den API-Schlüssel ab: prüfe seinen Namen und dass er nicht gelöscht ist.',
    unsafe:
      'Dieser API-Schlüssel kann handeln oder Geld übertragen und wird daher nicht verwendet: erstelle einen Schlüssel nur zum Lesen.',
    noView:
      'Dieser API-Schlüssel kann das Konto nicht einsehen: erstelle einen Schlüssel mit der Berechtigung „View“.',
    notRead: 'Das Konto konnte noch nicht gelesen werden.',
    unknownRate: (p) => `Coinbase unbekannt: ${p.values}.`,
    invalid: (p) => `In der Konfiguration nicht verstanden: ${p.values}.`,
    dropped: (p) => `${p.count} Kurs(e) über dem Limit ignoriert.`,
    noRate: 'Kein Kurs: gib einen Währungscode an, etwa BTC oder BTC-USD.',
  },
  es: {
    initFailed: 'La integración no pudo iniciarse: consulte sus registros.',
    down: 'Coinbase no responde: se conservan los últimos valores.',
    refused: 'Coinbase rechaza las solicitudes por ahora: lecturas espaciadas.',
    noKey: 'Sin clave de API: solo se leen los tipos de cambio.',
    keyInvalid:
      'La clave de API no se puede leer: pegue de nuevo su nombre y toda su clave privada.',
    rejected: 'Coinbase rechaza la clave de API: compruebe su nombre y que no esté eliminada.',
    unsafe:
      'Esta clave de API puede operar o transferir fondos, por eso no se usa: cree una clave de solo lectura.',
    noView: 'Esta clave de API no puede consultar la cuenta: cree una clave con el permiso «View».',
    notRead: 'Todavía no se ha podido leer la cuenta.',
    unknownRate: (p) => `Desconocido para Coinbase: ${p.values}.`,
    invalid: (p) => `No entendido en la configuración: ${p.values}.`,
    dropped: (p) => `${p.count} cotización(es) por encima del límite ignorada(s).`,
    noRate: 'No es una cotización: indique un código de divisa, como BTC o BTC-USD.',
  },
};

/** A STATUS (or PHRASES) entry as a multi-language object. */
export function render(table, key, params = {}) {
  return Object.fromEntries(
    LANGS.map((language) => {
      const entry = table[language][key];
      return [language, typeof entry === 'function' ? entry(params) : entry];
    }),
  );
}

/** Joins several multi-language messages, sentence after sentence. */
export function join(...messages) {
  return Object.fromEntries(
    LANGS.map((language) => [language, messages.map((message) => message[language]).join(' ')]),
  );
}

const locale = (language) => LOCALES[language] ?? LOCALES.en;

const FIAT = new Set(Intl.supportedValuesOf('currency'));

/** Whether a code is a currency Intl knows (fiat), rather than a crypto asset. */
export const isFiat = (code) => FIAT.has(code);

/** The decimals of an amount of a fiat currency (2, 0 for the yen); 8 for crypto. */
export function decimalsOf(code) {
  if (!isFiat(code)) {
    return 8;
  }
  return new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions()
    .maximumFractionDigits;
}

/** An amount with its currency: "1 234,56 €", "0,01234567 BTC". */
export function formatAmount(value, code, language) {
  if (value === null || value === undefined) {
    return '–';
  }
  if (isFiat(code)) {
    return new Intl.NumberFormat(locale(language), {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
    }).format(value);
  }
  const number = new Intl.NumberFormat(locale(language), { maximumFractionDigits: 8 }).format(
    value,
  );
  return `${number} ${code}`;
}

/** A rate in its quote currency: 2 decimals above 1, 4 significant digits below. */
export function formatRate(value, code, language) {
  if (value === null || value === undefined) {
    return '–';
  }
  const digits =
    Math.abs(value) >= 1
      ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
      : { maximumSignificantDigits: 4 };
  if (isFiat(code)) {
    return new Intl.NumberFormat(locale(language), {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
      ...digits,
    }).format(value);
  }
  return `${new Intl.NumberFormat(locale(language), digits).format(value)} ${code}`;
}

/** Time only, in the time zone of Gladys (TZ): "17:38". */
export function formatTime(ms, language) {
  return new Intl.DateTimeFormat(locale(language), {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

/** Date and time in the time zone of Gladys: "15/10 17:38". */
export function formatDate(ms, language) {
  return new Intl.DateTimeFormat(locale(language), {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}
