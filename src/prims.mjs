// Primitives: thin, explicit wrappers over audited-or-self-audited noble libraries.
// Every function here is pure (randomness only where named). Used by Node tests and the browser bundle alike.
import { sha256 } from '@noble/hashes/sha2.js';
import { hmac } from '@noble/hashes/hmac.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { scrypt } from '@noble/hashes/scrypt.js';
import { randomBytes, concatBytes, utf8ToBytes, bytesToHex } from '@noble/hashes/utils.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { ed25519 } from '@noble/curves/ed25519.js';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { ml_kem768_x25519 as xwing } from '@noble/post-quantum/hybrid.js';

export { randomBytes, concatBytes, bytesToHex };
export const VERSION = 'artichat 1';
// Constant-time comparison (no early exit on the first differing byte).
export function equalBytes(a, b) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
const te = (s) => utf8ToBytes(s);

// ---------- encoding ----------
export const b64u = (u8) => {
  let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const unb64u = (s) => {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('bad base64url');
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};
// Length-prefixed concatenation: unambiguous input for hashes and KDFs (no "ab"+"c" == "a"+"bc").
export function lp(...parts) {
  const out = [];
  for (const p of parts) {
    const b = typeof p === 'string' ? te(p) : p;
    const n = new Uint8Array(4); new DataView(n.buffer).setUint32(0, b.length);
    out.push(n, b);
  }
  return concatBytes(...out);
}
export const u64 = (x) => { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(x)); return b; };

// ---------- hash / KDF ----------
export const H = (...parts) => sha256(lp(...parts));
// KDF(key, label, info) -> len bytes. HKDF-SHA-256 with the key as IKM and a labelled info string.
export const kdf = (key, label, info = new Uint8Array(0), len = 32) =>
  hkdf(sha256, key, undefined, lp(VERSION, label, info), len);

// ---------- AEAD (XChaCha20-Poly1305, random 24-byte nonce prepended) ----------
export function encrypt(key, plaintext, ad) {
  const nonce = randomBytes(24);
  return concatBytes(nonce, xchacha20poly1305(key, nonce, ad).encrypt(plaintext));
}
/** The same bytes for the same key and text, so that whoever has both can lay the same blob again. Nobody learns more than that two blobs are equal. */
export function seal(key, plaintext, ad) {
  const nonce = H('nonce', key, plaintext).slice(0, 24);
  return concatBytes(nonce, xchacha20poly1305(key, nonce, ad).encrypt(plaintext));
}
export function decrypt(key, box, ad) {
  if (box.length < 24 + 16) throw new Error('short box');
  return xchacha20poly1305(key, box.subarray(0, 24), ad).decrypt(box.subarray(24));   // throws on forgery
}

// ---------- padding to 256-byte buckets: [len u32][data][zeros] ----------
export function pad(data, bucket = 256) {
  const n = 4 + data.length, total = Math.ceil(n / bucket) * bucket;
  const out = new Uint8Array(total); new DataView(out.buffer).setUint32(0, data.length); out.set(data, 4);
  return out;
}
export function unpad(buf) {
  const len = new DataView(buf.buffer, buf.byteOffset).getUint32(0);
  if (len > buf.length - 4) throw new Error('bad padding');
  for (let i = 4 + len; i < buf.length; i++) if (buf[i] !== 0) throw new Error('bad padding');
  return buf.slice(4, 4 + len);
}

// ---------- KEM: X-Wing ----------
export const kem = {
  keygen: (seed32) => xwing.keygen(seed32),                    // {publicKey 1216, secretKey 32}
  encaps: (pk) => { const r = xwing.encapsulate(pk); return { ct: r.cipherText, ss: r.sharedSecret }; },
  decaps: (ct, sk) => xwing.decapsulate(ct, sk),
};

// A KEM public key that takes an encapsulation: X-Wing's length, and one deterministic encapsulation that does not
// throw. A key that somebody else made is checked with it where it is first read (a card, an answer when a device is added).
export const KEM_PK_LEN = 1216;
export function kemPkOk(pk) {
  if (!(pk instanceof Uint8Array) || pk.length !== KEM_PK_LEN) return false;
  try { xwing.encapsulate(pk, new Uint8Array(64)); return true; } catch { return false; }
}

// ---------- hybrid signature: Ed25519 + ML-DSA-65, both must verify ----------
// Domain separation: the label goes into ML-DSA's FIPS 204 context and into the Ed25519 message.
export const sig = {
  keygen(seed32) {
    const ed = ed25519.keygen(kdf(seed32, 'sig ed25519'));
    const pq = ml_dsa65.keygen(kdf(seed32, 'sig ml-dsa-65'));
    return { publicKey: { ed: ed.publicKey, pq: pq.publicKey }, secretKey: { ed: ed.secretKey, pq: pq.secretKey } };
  },
  sign(sk, label, msg) {
    const ctx = te(VERSION + ' ' + label);
    return { ed: ed25519.sign(lp(ctx, msg), sk.ed), pq: ml_dsa65.sign(msg, sk.pq, { context: ctx }) };
  },
  verify(pk, label, msg, s) {
    const ctx = te(VERSION + ' ' + label);
    let ok1 = false, ok2 = false;
    try { ok1 = ed25519.verify(s.ed, lp(ctx, msg), pk.ed); } catch { ok1 = false; }
    try { ok2 = ml_dsa65.verify(s.pq, msg, pk.pq, { context: ctx }); } catch { ok2 = false; }
    return ok1 && ok2;
  },
};

// ---------- storage encrypted with a passphrase ----------
export function passKey(passphrase, salt, N = 2 ** 17) {
  return scrypt(te(passphrase.normalize('NFKC')), salt, { N, r: 8, p: 1, dkLen: 32 });
}

export const mac = (key, ...parts) => hmac(sha256, key, lp(...parts));

// ---------- lp() read back: exactly n parts, nothing left over ----------
export function unlp(buf, n) {
  const out = [], dv = new DataView(buf.buffer, buf.byteOffset, buf.length); let at = 0;
  while (at < buf.length) {
    if (at + 4 > buf.length) throw new Error('bad length');
    const len = dv.getUint32(at); at += 4;
    if (at + len > buf.length) throw new Error('bad length');
    out.push(buf.slice(at, at + len)); at += len;
  }
  if (n !== undefined && out.length !== n) throw new Error('wrong number of parts');
  return out;
}
export const str = (b) => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(b);
export const num = (b) => { if (b.length !== 8) throw new Error('bad number'); const x = new DataView(b.buffer, b.byteOffset, 8).getBigUint64(0); if (x > 0x1fffffffffffffn) throw new Error('number too large'); return Number(x); };
export const eq = (a, b) => a.length === b.length && equalBytes(a, b);
export const hex = bytesToHex;
