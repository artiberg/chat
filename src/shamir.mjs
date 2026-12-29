// Shamir secret sharing over GF(2^8) (AES field, polynomial x^8+x^4+x^3+x+1), byte by byte.
// split(secret, t, n) -> n shares {x, y}; any t of them recover the secret, fewer reveal nothing about it.
// Used for the two shares of R (SPEC 3): R = combine(device share, server share), a fresh split for each device and server (t=2, n=2).
import { randomBytes } from './prims.mjs';

// log/exp tables with generator 3
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x; LOG[x] = i;
    x ^= (x << 1) ^ ((x & 0x80) ? 0x11b : 0);   // x *= 3  (x*2 xor x), reduced
    x &= 0xff;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}
export const gmul = (a, b) => (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];
const ginv = (a) => { if (a === 0) throw new Error('inverse of 0'); return EXP[255 - LOG[a]]; };

export function split(secret, t, n) {
  if (!(t >= 2 && n >= t && n <= 255)) throw new Error('need 2 <= t <= n <= 255');
  const shares = Array.from({ length: n }, (_, i) => ({ x: i + 1, y: new Uint8Array(secret.length) }));
  for (let b = 0; b < secret.length; b++) {
    const coef = randomBytes(t - 1);                    // a_1..a_{t-1}; a_0 = secret byte
    for (const s of shares) {
      let y = 0;                                        // Horner: (((a_{t-1} x + a_{t-2}) x + ...) x + a_0
      for (let k = t - 2; k >= 0; k--) y = gmul(y ^ coef[k], s.x);
      s.y[b] = y ^ secret[b];
    }
  }
  return shares;
}

export function combine(shares) {
  if (shares.length < 2) throw new Error('need at least 2 shares');
  const xs = shares.map((s) => s.x);
  if (new Set(xs).size !== xs.length || xs.some((x) => !(x >= 1 && x <= 255))) throw new Error('bad share x');
  const len = shares[0].y.length;
  if (shares.some((s) => s.y.length !== len)) throw new Error('share lengths differ');
  const out = new Uint8Array(len);
  for (let i = 0; i < shares.length; i++) {
    let li = 1;                                        // Lagrange basis at 0: prod x_j / (x_j - x_i); in GF(2^8) minus = xor
    for (let j = 0; j < shares.length; j++) if (j !== i) li = gmul(li, gmul(xs[j], ginv(xs[j] ^ xs[i])));
    for (let b = 0; b < len; b++) out[b] ^= gmul(shares[i].y[b], li);
  }
  return out;
}

// The other share of a 2-of-2 split when one share (at x) is given: the line through (0, secret) and (x, y), at x2. For the paper device,
// whose own half comes from its string (SPEC 8).
export function other(secret, share, x2) {
  const y = new Uint8Array(secret.length);
  for (let b = 0; b < y.length; b++) y[b] = secret[b] ^ gmul(gmul(share.y[b] ^ secret[b], ginv(share.x)), x2);
  return { x: x2, y };
}
