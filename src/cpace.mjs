// CPace, group ristretto255, hash SHA-512, initiator/responder: draft-irtf-cfrg-cpace-21, sections 7, 8.3 and 10.4. test/test_cpace.mjs has the draft's vectors.
import { sha512 } from '@noble/hashes/sha2.js';
import { ristretto255, ristretto255_hasher } from '@noble/curves/ed25519.js';
import { concatBytes, utf8ToBytes, randomBytes } from '@noble/hashes/utils.js';
const te = utf8ToBytes, DSI = te('CPaceRistretto255'), L = ristretto255.Point.Fn.ORDER, Point = ristretto255.Point;
const len = (n) => { const o = []; for (;;) { if (n < 128) { o.push(n); return Uint8Array.from(o); } o.push((n & 127) | 128); n >>>= 7; } };       // LEB128
const lv = (...p) => concatBytes(...p.flatMap((x) => [len(x.length), x]));
const le = (b) => b.reduceRight((a, x) => (a << 8n) | BigInt(x), 0n);
export function generator(PRS, CI, sid) {
  const zpad = new Uint8Array(Math.max(0, 128 - 1 - lv(PRS).length - lv(DSI).length));
  return ristretto255_hasher.deriveToCurve(sha512(lv(DSI, PRS, zpad, CI, sid)));
}
export const scalar = () => le(randomBytes(64)) % (L - 1n) + 1n;       // (bias below 2^-250)
export const share = (g, y) => g.multiply(y).toBytes();
// K = y * their point; refused when it does not decode or is the neutral element
export function secret(y, theirs) {
  const K = Point.fromBytes(theirs).multiplyUnsafe(y);
  if (K.is0()) throw new Error('CPace: neutral element');
  return K.toBytes();
}
export const isk = (sid, K, Ya, ADa, Yb, ADb) => sha512(concatBytes(lv(concatBytes(DSI, te('_ISK')), sid, K), lv(Ya, ADa), lv(Yb, ADb)));
export const scalarBytes = (y) => { const b = new Uint8Array(32); for (let i = 0; i < 32; i++) { b[i] = Number(y & 255n); y >>= 8n; } return b; };
export const scalarFrom = (b) => { const y = le(b); if (y < 1n || y >= L) throw new Error('CPace: bad scalar'); return y; };
