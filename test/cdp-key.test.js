// -----------------------------------------------------------------------------
// CDP keys as users paste them, and the JWT built from them, verified like the
// fake Coinbase (and Coinbase) does.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { KeyFormatError, buildJwt, parseCredentials } from '../src/cdp-key.js';
import { START, createApi, createKey } from './helpers/world.js';

const URI = 'GET api.coinbase.com/api/v3/brokerage/accounts';

const decode = (part) => JSON.parse(Buffer.from(part, 'base64url').toString());

test('an Ed25519 key (64 bytes in base64) signs an EdDSA JWT of the documented shape', () => {
  const key = createKey('ed25519');
  const credentials = parseCredentials(key.name, key.secret);
  assert.equal(credentials.alg, 'EdDSA');
  const jwt = buildJwt(credentials, URI, START, 'abc123');
  const [h, p, s] = jwt.split('.');
  assert.deepEqual(decode(h), { alg: 'EdDSA', kid: key.name, nonce: 'abc123', typ: 'JWT' });
  const nbf = Math.floor(START / 1000);
  assert.deepEqual(decode(p), { sub: key.name, iss: 'cdp', nbf, exp: nbf + 120, uri: URI });
  assert.ok(verify(null, Buffer.from(`${h}.${p}`), key.publicKey, Buffer.from(s, 'base64url')));
});

test('an ECDSA key (EC PEM block) signs an ES256 JWT with a raw 64-byte signature', () => {
  const key = createKey('ec');
  const credentials = parseCredentials(key.name, key.secret);
  assert.equal(credentials.alg, 'ES256');
  const [h, p, s] = buildJwt(credentials, URI, START).split('.');
  const signature = Buffer.from(s, 'base64url');
  assert.equal(signature.length, 64);
  assert.ok(
    verify(
      'sha256',
      Buffer.from(`${h}.${p}`),
      { key: key.publicKey, dsaEncoding: 'ieee-p1363' },
      signature,
    ),
  );
  assert.notEqual(decode(h).nonce, decode(buildJwt(credentials, URI, START).split('.')[0]).nonce);
});

test('a PEM block survives the paste: line breaks lost, or written as \\n', () => {
  const key = createKey('ec');
  const api = createApi({ key });
  for (const pasted of [
    key.secret,
    key.secret.replace(/\n/g, ''),
    key.secret.replace(/\n/g, ' '),
    key.secret.replace(/\n/g, '\\n'),
    `  ${key.secret.replace(/\n/g, '\r\n')}  `,
  ]) {
    const credentials = parseCredentials(key.name, pasted);
    const jwt = buildJwt(credentials, URI, START);
    assert.equal(api.checkJwt(`Bearer ${jwt}`, 'GET', '/api/v3/brokerage/accounts'), null);
  }
});

test('the JSON file of the CDP portal can be pasted as private key, both kinds', () => {
  const ec = createKey('ec');
  const fromEc = parseCredentials('', JSON.stringify({ name: ec.name, privateKey: ec.secret }));
  assert.equal(fromEc.name, ec.name);
  assert.equal(fromEc.alg, 'ES256');
  const ed = createKey('ed25519');
  const fromEd = parseCredentials('', JSON.stringify({ id: ed.name, privateKey: ed.secret }));
  assert.equal(fromEd.name, ed.name);
  assert.equal(fromEd.alg, 'EdDSA');
  // A name typed in its field wins over the file.
  assert.equal(
    parseCredentials('typed', JSON.stringify({ id: ed.name, privateKey: ed.secret })).name,
    'typed',
  );
});

test('a 32-byte Ed25519 seed and a PKCS#8 PEM key are accepted too', () => {
  const key = createKey('ed25519');
  const seed = Buffer.from(key.secret, 'base64').subarray(0, 32).toString('base64');
  assert.equal(parseCredentials(key.name, seed).alg, 'EdDSA');
  const { privateKey } = generateKeyPairSync('ed25519');
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  assert.equal(parseCredentials(key.name, pem).alg, 'EdDSA');
});

test('an unusable key says why, never with the secret in the message', () => {
  const key = createKey('ed25519');
  const { privateKey: rsa } = generateKeyPairSync('rsa', { modulusLength: 1024 });
  const cases = [
    [key.name, '', 'the private key is missing'],
    ['', key.secret, 'the key name is missing'],
    [key.name, 'not a key!', 'neither a PEM block nor base64'],
    [key.name, Buffer.alloc(16).toString('base64'), 'an Ed25519 key has 32 or 64 bytes, not 16'],
    [key.name, '-----BEGIN EC PRIVATE KEY-----AAAA', 'incomplete PEM block'],
    [
      key.name,
      '-----BEGIN EC PRIVATE KEY-----AAAA-----END EC PRIVATE KEY-----',
      'the PEM block cannot be read',
    ],
    [
      key.name,
      rsa.export({ type: 'pkcs8', format: 'pem' }),
      'only ECDSA P-256 and Ed25519 keys are supported',
    ],
    [key.name, '{"privateKey": ', 'the pasted JSON file cannot be read'],
  ];
  for (const [name, secret, reason] of cases) {
    assert.throws(
      () => parseCredentials(name, secret),
      (err) => {
        assert.ok(err instanceof KeyFormatError);
        assert.equal(err.reason, reason);
        assert.ok(!secret || !err.message.includes(secret));
        return true;
      },
    );
  }
});
