// Binson objects one after the other on a connection, for the local API (docs/local-api.md). Nothing goes between them: an object says itself where it ends.
import { decode } from './binson.mjs';
export const MOST = 33_000_000, FORM = { size: MOST, depth: 16, values: 20_000 };          // room for a file of 25 MB, and more
/** -> a function that takes the bytes as they come and calls got(object) for each whole one. It throws at what can be no Binson, or is too large. */
export function frames(got) {
  let have = new Uint8Array(0), n = 0, at = 0, deep = 0;          // n: bytes that are here. at: so far they have been looked through
  const add = (d) => { if (n + d.length > have.length) { const b = new Uint8Array(Math.max(n + d.length, Math.min(have.length * 2, MOST))); b.set(have.subarray(0, n)); have = b; } have.set(d, n); n += d.length; };
  /** Past one mark, or a value without parts: -> false when it has not come whole. Only where it ends is looked for; decode judges it. */
  const step = () => {
    const t = have[at]; if (t === 0x40 || t === 0x42) { if (++deep > FORM.depth) throw new Error('too deep'); at++; return true; } if (t === 0x41 || t === 0x43) { deep--; at++; return true; } if (t === 0x44 || t === 0x45) { at++; return true; }
    if (t >= 0x10 && t < 0x14) { const e = at + 1 + (1 << (t - 0x10)); if (e > n) return false; at = e; return true; }
    const w = t >= 0x14 && t < 0x17 ? t - 0x14 : t >= 0x18 && t < 0x1b ? t - 0x18 : -1; if (w < 0) throw new Error('no Binson'); const h = at + 1 + (1 << w); if (h > n) return false;
    const v = new DataView(have.buffer), k = w === 0 ? v.getInt8(at + 1) : w === 1 ? v.getInt16(at + 1, true) : v.getInt32(at + 1, true); if (k < 0 || h + k > MOST) throw new Error('too large'); if (h + k > n) return false; at = h + k; return true;
  };
  return (d) => {
    add(d); for (;;) {
      if (at === 0 && n && have[0] !== 0x40) throw new Error('no Binson object'); while (at < n && (deep || !at)) if (!step()) break;
      if (!at || deep) { if (n > MOST) throw new Error('too large'); return; }
      const o = decode(have.subarray(0, at), FORM); have = have.slice(at, n); n = have.length; at = 0; got(o);
    }
  };
}
