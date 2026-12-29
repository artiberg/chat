// Binson (BINSON-SPEC-1.1, binson.org), the strict and small one: what goes between the app and the servers. No dependency; for Node and browsers.
//   encode(object, options) -> Uint8Array        decode(bytes, options) -> object        options: { size, depth, values, double }, see LIMITS
// Both throw an Error on anything that is not right; nothing is guessed or mended.
// An object has exactly one form in bytes, and decode takes no other: shortest lengths and numbers, fields in order, none twice, nothing after the end.
//
//   Binson     here
//   object     an object without a prototype, so that no field name (__proto__, constructor) can touch what every object has: each is a
//              name like any other. encode also takes a plain {}
//   array      Array
//   integer    a number up to 2^53 - 1 either way, and beyond that a BigInt: all 64 bits are kept. encode takes both for the same integer
//   double     Double: 1.0 is another value than 1 in Binson, and here they would be the same number. It keeps its 64 bits, also those of a NaN.
//              Refused both ways unless the option double is true
//   string     string. Only valid UTF-8 is taken, and no half of a surrogate pair is written: it would come out as something else
//   bytes      Uint8Array (a copy of its own)
//   boolean    true, false
// There is no null in Binson: encode refuses it. A field that is undefined is a field that is not there.
// The order of the fields is that of the UTF-8 bytes of their names. JavaScript's own sort() has another one, by UTF-16.

export const LIMITS = Object.freeze({ size: 40e6, depth: 16, values: 100_000, double: false });          // bytes in all; objects and arrays inside each other; values in all: an empty object is two bytes, and about a hundred in memory
const INT = 0x10, STR = 0x14, BYT = 0x18, B63 = 1n << 63n;
const utf = new TextEncoder(), text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }), bad = (w) => { throw new Error('Binson: ' + w); };
/** A limit that is not a number would be no limit: a setting that is missing, or written wrong, is an error and never "without end". */
const limitsOf = (l) => { for (const [k, x] of Object.entries(l)) if (!Object.hasOwn(LIMITS, k) || (k === 'double' ? typeof x !== 'boolean' : !Number.isSafeInteger(x) || x < 0)) bad(`the option ${short(k)} is not right`); return { ...LIMITS, ...l }; };
/** A name for an error message, in plain ASCII: it may come to a terminal or a log. */
const short = (k) => JSON.stringify(k.slice(0, 60)).replace(/[^ -~]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
/** Which of two names in bytes comes first: below zero, zero, above zero. */
const order = (a, b) => { const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; };

export class Double {
  /** x: a number, or its 64 bits as a BigInt. */
  constructor(x) { const v = new DataView(new ArrayBuffer(8)); if (typeof x === 'bigint') this.bits = BigInt.asUintN(64, x); else { v.setFloat64(0, x); this.bits = Number.isNaN(x) ? 0x7ff8000000000000n : v.getBigUint64(0); } Object.freeze(this); }
  get value() { const v = new DataView(new ArrayBuffer(8)); v.setBigUint64(0, this.bits); return v.getFloat64(0); }
}

export function encode(o, options = {}) {
  const max = limitsOf(options); let b = new Uint8Array(256), v = new DataView(b.buffer), n = 0, left = max.values;
  const room = (k) => {
    if (n + k > max.size) bad('too large'); if (n + k <= b.length) return;
    const c = new Uint8Array(Math.max(n + k, b.length * 2)); c.set(b.subarray(0, n)); b = c; v = new DataView(b.buffer);
  };
  const byte = (x) => { room(1); b[n++] = x; };
  /** The type for the shortest form, and the number itself. */
  const int = (type, x) => {
    const w = x >= -128 && x < 128 ? 0 : x >= -32768 && x < 32768 ? 1 : x >= -2147483648 && x < 2147483648 ? 2 : 3; room(1 + (1 << w)); b[n++] = type + w;
    if (w === 0) v.setInt8(n, Number(x)); else if (w === 1) v.setInt16(n, Number(x), true); else if (w === 2) v.setInt32(n, Number(x), true); else v.setBigInt64(n, BigInt(x), true);
    n += 1 << w;
  };
  const raw = (type, x) => { int(type, x.length); room(x.length); b.set(x, n); n += x.length; };
  const toUtf = (s) => { if (/\p{Surrogate}/u.test(s)) bad('half of a surrogate pair in a string'); return utf.encode(s); };
  const value = (x, deep) => {
    if (--left < 0) bad('too many values');
    if (x === true) byte(0x44); else if (x === false) byte(0x45); else if (typeof x === 'string') raw(STR, toUtf(x));
    else if (typeof x === 'number') { if (!Number.isSafeInteger(x)) bad(`the number ${x} is no safe integer (a double: new Double(x))`); int(INT, x); }
    else if (typeof x === 'bigint') { if (x < -B63 || x >= B63) bad('an integer of more than 64 bits'); int(INT, x); }
    else if (x instanceof Uint8Array) raw(BYT, x);
    else if (x instanceof Double) { if (!max.double) bad('a double, and none is allowed here'); room(9); b[n] = 0x46; v.setBigUint64(n + 1, x.bits, true); n += 9; }
    else if (Array.isArray(x)) { if (deep >= max.depth) bad('too deep'); byte(0x42); for (let i = 0; i < x.length; i++) value(x[i], deep + 1); byte(0x43); }
    else object(x, deep);
  };
  const object = (x, deep) => {
    const p = typeof x === 'object' && x !== null ? Object.getPrototypeOf(x) : 0; if (p !== null && (p === 0 || Object.getPrototypeOf(p) !== null)) bad(`${x === null ? 'null' : typeof x === 'object' ? x.constructor?.name || 'this object' : typeof x} has no form in Binson`);
    if (deep >= max.depth) bad('too deep'); byte(0x40);
    const l = Object.keys(x).filter((k) => x[k] !== undefined).map((k) => [toUtf(k), x[k]]).sort((p, q) => order(p[0], q[0]));
    for (const [k, y] of l) { raw(STR, k); value(y, deep + 1); }
    byte(0x41);
  };
  object(o, 0); return b.slice(0, n);
}

export function decode(b, options = {}) {
  const max = limitsOf(options); if (!(b instanceof Uint8Array)) bad('no bytes'); if (b.length > max.size) bad('too large');
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let n = 0, left = max.values;
  const need = (k) => { if (k > b.length - n) bad('it ends too early'); };
  const byte = () => { need(1); return b[n++]; };
  /** The integer after its type byte: w = 0 to 3 for 1, 2, 4 and 8 bytes. One that would have had room in fewer is refused. */
  const int = (w) => {
    need(1 << w); let x;
    if (w === 0) x = v.getInt8(n); else if (w === 1) x = v.getInt16(n, true); else if (w === 2) x = v.getInt32(n, true); else x = v.getBigInt64(n, true);
    n += 1 << w; if (w && x >= -(2 ** (4 * 2 ** w - 1)) && x < 2 ** (4 * 2 ** w - 1)) bad('a number longer than it has to be');
    return x >= Number.MIN_SAFE_INTEGER && x <= Number.MAX_SAFE_INTEGER ? Number(x) : x;
  };
  const raw = (w) => { const k = int(w); if (k < 0) bad('a length below zero'); need(k); n += k; return b.subarray(n - k, n); };
  const string = (r) => { try { return text.decode(r); } catch { return bad('a string that is not valid UTF-8'); } };
  const value = (t, deep) => {
    if (--left < 0) bad('too many values');
    if (t >= INT && t < INT + 4) return int(t - INT); if (t >= STR && t < STR + 3) return string(raw(t - STR)); if (t >= BYT && t < BYT + 3) return new Uint8Array(raw(t - BYT));
    if (t === 0x44) return true; if (t === 0x45) return false; if (t === 0x46) { if (!max.double) bad('a double, and none is allowed here'); need(8); n += 8; return new Double(v.getBigUint64(n - 8, true)); }
    if (t === 0x42) { if (deep >= max.depth) bad('too deep'); const l = []; for (let u; (u = byte()) !== 0x43;) l.push(value(u, deep + 1)); return l; }
    return t === 0x40 ? object(deep) : bad(`an unknown type, 0x${t.toString(16).padStart(2, '0')}`);
  };
  const object = (deep) => {
    if (deep >= max.depth) bad('too deep'); const o = Object.create(null); let last = null;
    for (let t; (t = byte()) !== 0x41;) {
      if (t < STR || t >= STR + 3) bad('no name where a field should begin'); const r = raw(t - STR), k = string(r), c = last ? order(last, r) : -1;
      if (c >= 0) bad(c === 0 ? `the field ${short(k)} twice` : `the field ${short(k)} is not in its place`); last = r; o[k] = value(byte(), deep + 1);
    }
    return o;
  };
  if (byte() !== 0x40) bad('it does not begin as an object'); const o = object(0); if (n !== b.length) bad('something comes after the end'); return o;
}
