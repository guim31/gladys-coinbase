# Coinbase for Gladys Assistant

An external integration for [Gladys Assistant](https://gladysassistant.com) that brings your
[Coinbase](https://www.coinbase.com) account into Gladys: the balance of each wallet, its value in your
currency, the total of the account, and the exchange rates you follow. Read only, with a **view-only API
key**: it never trades, sends or withdraws anything. Not affiliated with Coinbase.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) ·
[Español](docs/es.md).

> Developed without a Coinbase account: tested against the real public rates of Coinbase and a simulation of
> its account API that follows the documentation (signed JWT checked). Feedback welcome.

## Features

- One device per non-empty wallet: balance (available plus on hold) and value in EUR, USD, GBP, CHF, CAD,
  AUD or JPY, with history.
- One device for the total of the account.
- One device per followed rate (`BTC`, `ETH-USD`, `BTC-ETH`…), from the public rates of Coinbase: works
  without any key.
- A dashboard widget (total, wallets, rates; each block can be hidden).
- A scene trigger when a wallet balance changes, two scene actions (read the account, read any rate), and a
  configuration button that tests the key.

## Requirements

- Gladys Assistant 5.1 or later, with Internet access.
- For the account: a Coinbase account and a CDP **Secret API key** with the **View** permission only (ECDSA recommended, as the Coinbase App documentation asks; Ed25519
  accepted without guarantee). A key with Trade or Transfer is refused.

## Installation

In Gladys: **Integrations** → **Install from GitHub**, address `https://github.com/guim31/gladys-coinbase`.
Then fill in the key (optional), save, and create the devices in the **Discover** tab. Step by step in the
[documentation](docs/en.md).

## How it works

- Every 1 to 60 minutes (5 by default), from a timer of the container: `GET /v2/exchange-rates` (public)
  for the valuation currency and the quote currencies of the followed rates, then, with a key,
  `GET /api/v3/brokerage/accounts` (paged). The key permissions (`GET /api/v3/brokerage/key_permissions`) are
  checked at every cycle: a key given Trade or Transfer later stops being used at once.
- Each signed request carries a fresh JWT (ES256 or EdDSA, two minutes, `uri` bound to the request), built
  with `node:crypto` like the official
  [coinbase-advanced-py](https://github.com/coinbase/coinbase-advanced-py) does. No extra dependency.
- Only the changed states are published, with a 12-hour heartbeat. The last balances are kept under `/data`
  so that the trigger reports a change made while the integration was stopped.

## Limitations

- One portfolio per key; staked amounts and assets outside the Coinbase App wallets are not counted.
- No orders, no transaction history, no price alert of its own (a scene condition on a rate device does it).
- Developed without a Coinbase account and not yet run on a real Gladys instance: feedback welcome.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests run against the SDK's fake Gladys and a fake Coinbase: the public rates recorded on 03/12/2026
(`test/fixtures/coinbase/`, reduced to a few currencies), and account answers shaped after the API reference,
with anonymized identifiers. The fake checks every JWT (algorithm, key name, `iss`, `nbf`/`exp`, `uri`,
signature, nonce): never the network.

## Credits

- Data: the [Coinbase API](https://docs.cdp.coinbase.com), under the
  [Coinbase terms](https://www.coinbase.com/legal/user_agreement).
- The Home Assistant [Coinbase integration](https://www.home-assistant.io/integrations/coinbase/) (Apache
  2.0, by the Home Assistant authors) showed what users expect (wallet balances and exchange rates); the JWT
  follows `jwt_generator.py` of [coinbase-advanced-py](https://github.com/coinbase/coinbase-advanced-py)
  (Apache 2.0, Coinbase). No code is copied from either.
- [CoinGecko](https://github.com/gboulvin/gladys-coingecko) by gboulvin covers crypto prices and price alerts
  for Gladys; this integration is first about your Coinbase account.
- Cover: the Coinbase logo from
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Coinbase.svg) (public domain, trademark of
  Coinbase).
- Built on the [Gladys integration SDK](https://github.com/GladysAssistant/integration-sdk-js) and the
  official JavaScript template.

## License

[Apache 2.0](LICENSE).
