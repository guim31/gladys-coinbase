// -----------------------------------------------------------------------------
// Coinbase Developer Platform (CDP) API keys, and the JWT that signs each
// request to the Coinbase App / Advanced Trade API.
//
// Two kinds of keys exist, both accepted:
//   - ECDSA (P-256): name `organizations/{org}/apiKeys/{id}`, private key a
//     PEM `-----BEGIN EC PRIVATE KEY-----` block, signed with ES256;
//   - Ed25519: name a UUID, private key 64 bytes in base64 (seed + public
//     key), signed with EdDSA.
// The whole JSON file downloaded from the CDP portal can also be pasted in
// the private key field: its `name` (or `id`) and `privateKey` are used.
//
// A password field of a browser drops the line breaks of a pasted PEM block,
// and some copies turn them into a literal `\n`: the block is rebuilt.
//
// The JWT follows the official SDK (coinbase-advanced-py, jwt_generator.py):
// header { alg, kid: name, nonce, typ }, payload { sub: name, iss: "cdp",
// nbf, exp: nbf + 120, uri: "GET api.coinbase.com/api/v3/..." } (the path
// without its query string). A new JWT for every request.
//
// Nothing here ever logs or returns the private key: errors only say what is
// wrong with its shape.
// -----------------------------------------------------------------------------

import { createPrivateKey, randomBytes, sign } from 'node:crypto';

export class KeyFormatError extends Error {
  constructor(reason) {
    super(`API key not usable: ${reason}`);
    this.name = 'KeyFormatError';
    this.reason = reason;
  }
}

// PKCS#8 prefix of a raw Ed25519 seed (RFC 8410).
const ED25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');

const PEM = /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/;

/** The PEM block of a pasted text, rebuilt with its line breaks. */
function rebuildPem(text) {
  const match = PEM.exec(text);
  if (!match) {
    throw new KeyFormatError('incomplete PEM block');
  }
  const body = match[2].replace(/\\n|\s/g, '');
  const lines = body.match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${match[1]}-----\n${lines.join('\n')}\n-----END ${match[1]}-----\n`;
}

function loadPrivateKey(secret) {
  if (secret.includes('-----BEGIN')) {
    let key;
    try {
      key = createPrivateKey(rebuildPem(secret));
    } catch (err) {
      if (err instanceof KeyFormatError) {
        throw err;
      }
      throw new KeyFormatError('the PEM block cannot be read');
    }
    if (key.asymmetricKeyType === 'ec' && key.asymmetricKeyDetails?.namedCurve === 'prime256v1') {
      return { key, alg: 'ES256' };
    }
    if (key.asymmetricKeyType === 'ed25519') {
      return { key, alg: 'EdDSA' };
    }
    throw new KeyFormatError('only ECDSA P-256 and Ed25519 keys are supported');
  }
  const compact = secret.replace(/\\n|\s/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) {
    throw new KeyFormatError('neither a PEM block nor base64');
  }
  const raw = Buffer.from(compact, 'base64');
  if (raw.length !== 32 && raw.length !== 64) {
    throw new KeyFormatError(`an Ed25519 key has 32 or 64 bytes, not ${raw.length}`);
  }
  const key = createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, raw.subarray(0, 32)]),
    format: 'der',
    type: 'pkcs8',
  });
  return { key, alg: 'EdDSA' };
}

/**
 * The credentials of a key name and a private key as typed in the
 * configuration (or of the CDP JSON file pasted as private key).
 * @returns {{ name: string, key: import('node:crypto').KeyObject, alg: string }}
 */
export function parseCredentials(name, secret) {
  let keyName = String(name ?? '').trim();
  let privateKey = String(secret ?? '').trim();
  if (privateKey.startsWith('{')) {
    let file;
    try {
      file = JSON.parse(privateKey);
    } catch {
      throw new KeyFormatError('the pasted JSON file cannot be read');
    }
    privateKey = String(file?.privateKey ?? '').trim();
    keyName = keyName || String(file?.name ?? file?.id ?? '').trim();
  }
  if (privateKey === '') {
    throw new KeyFormatError('the private key is missing');
  }
  if (keyName === '') {
    throw new KeyFormatError('the key name is missing');
  }
  return { name: keyName, ...loadPrivateKey(privateKey) };
}

const base64url = (data) => Buffer.from(data).toString('base64url');

/**
 * A JWT for one request.
 * @param {object} credentials from parseCredentials
 * @param {string} uri `GET api.coinbase.com/api/v3/brokerage/accounts`
 * @param {number} nowMs clock
 */
export function buildJwt(credentials, uri, nowMs, nonce = randomBytes(16).toString('hex')) {
  const nbf = Math.floor(nowMs / 1000);
  const header = { alg: credentials.alg, kid: credentials.name, nonce, typ: 'JWT' };
  const payload = { sub: credentials.name, iss: 'cdp', nbf, exp: nbf + 120, uri };
  const data = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
  const signature =
    credentials.alg === 'ES256'
      ? sign('sha256', Buffer.from(data), { key: credentials.key, dsaEncoding: 'ieee-p1363' })
      : sign(null, Buffer.from(data), credentials.key);
  return `${data}.${base64url(signature)}`;
}
