# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes. In
particular:

- the Coinbase API key: the private key is a `secret` field of Gladys, used in
  memory only to sign each request (JWT valid two minutes), never logged nor
  written to `/data`. A key that can trade or transfer is refused;
- `/data/coinbase.json`: a hash of the key name and the last balance of each
  wallet (to report the changes made while stopped), nothing else;
- the network: HTTPS requests to `api.coinbase.com` only (public exchange
  rates, key permissions and wallets, all `GET`); no port is opened.

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
and Coinbase itself (see its
[bug bounty](https://hackerone.com/coinbase)).
