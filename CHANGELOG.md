# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-03

### Added

- The wallets of a Coinbase account in Gladys, read with a view-only CDP API
  key (ECDSA, or Ed25519): one device per non-empty wallet with its balance and
  its value in the chosen currency (EUR, USD, GBP, CHF, CAD, AUD or JPY), and a
  device for the total of the account. A key that can trade or transfer is
  refused.
- Exchange rates of Coinbase, without any key: one device per followed rate
  (`BTC`, `ETH-USD`…).
- A dashboard widget: the total, the wallets with their value and the followed
  rates, each block can be hidden.
- A scene trigger when the balance of a wallet changes (deposit, purchase,
  sale, reward), even while Gladys was stopped.
- Scene actions to read the account as a sentence, and to read any rate.
- A configuration button that tests the key and reads the account.
- Documentation in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-coinbase/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-coinbase/releases/tag/v1.0.0
