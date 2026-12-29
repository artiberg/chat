// src/binson.mjs: the values of binson-values.json both ways, then what a file of values cannot say, then random objects and random damage.
import fs from 'node:fs';
import { encode, decode, Double, LIMITS } from '../src/binson.mjs';
let n = 0, wrong = 0; const ok = (c, what) => { n++; if (!c) { wrong++; console.log('NOT ' + what); } };
const hex = (b) => Buffer.from(b).toString('hex'), un = (h) => new Uint8Array(Buffer.from(h, 'hex')), D = { double: true };
const refused = (f, word) => { try { f(); return false; } catch (e) { return e.constructor === Error && e.message.startsWith('Binson: ') && e.message.includes(word || ''); } };
const V = JSON.parse(fs.readFileSync(new URL('./binson-values.json', import.meta.url), 'utf8'));
const make = (v, plain) => { const [[k, x]] = Object.entries(v); switch (k) {
  case 'int': { const i = BigInt(x); return Number.isSafeInteger(Number(i)) ? Number(i) : i; } case 'bytes': return un(x); case 'double': return new Double(BigInt('0x' + x)); case 'arr': return x.map((y) => make(y, plain));
  case 'obj': { const o = plain ? {} : Object.create(null); for (const [a, b] of [...x].reverse()) Object.defineProperty(o, a, { value: make(b, plain), enumerable: true }); return o; } default: return x; } };
const same = (a, b) => a === b || (typeof a === typeof b && a && b && typeof a === 'object' && (a instanceof Double ? b instanceof Double && a.bits === b.bits : a instanceof Uint8Array ? b instanceof Uint8Array && hex(a) === hex(b)
  : Array.isArray(a) ? Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i])) : Object.getPrototypeOf(b) === null && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => Object.hasOwn(b, k) && same(a[k], b[k]))));
for (const { about, hex: h, value } of V.good) { ok(hex(encode(make(value), D)) === h, 'written: ' + about); ok(hex(encode(make(value, true), D)) === h, 'written from a plain object: ' + about); ok(same(make(value), decode(un(h), D)), 'read: ' + about); }
for (const { about, hex: h } of [...V.bad, ...V.badUtf8]) ok(refused(() => decode(un(h), D)), 'refused: ' + about);
ok(V.good.length > 50 && V.bad.length > 50 && V.badUtf8.length > 10, 'the file is whole');

// ---------- what JavaScript has and Binson has not ----------
for (const [x, what] of [[null, 'null'], [() => 1, 'a function'], [Symbol('x'), 'a symbol'], [new Date(0), 'a Date'], [new Map(), 'a Map'], [new Uint16Array(2), 'a Uint16Array'], [new ArrayBuffer(2), 'an ArrayBuffer'], [Object.create({ a: 1 }), 'an object that inherits'],
  [1.5, 'a fraction'], [NaN, 'NaN'], [Infinity, 'infinity'], [2 ** 53, 'a number that may be another'], [2n ** 63n, 'a 64th bit'], [-(2n ** 63n) - 1n, 'a 64th bit below zero'], ['a\ud800', 'half a pair'], ['\udc00a', 'the other half'], [[1, undefined], 'undefined in an array'], [[, 1], 'a hole in an array']]) { ok(refused(() => encode({ x }, D)), 'refused to write: ' + what); ok(refused(() => encode({ a: [{ x }] }, D)), 'and further in: ' + what); }
for (const x of [undefined, null, 1, 'a', [], new Uint8Array(1)]) ok(refused(() => encode(x)), 'refused as the outermost: ' + String(x)); ok(refused(() => encode({ 'a\ud800': 1 })), 'half a pair in a name');
for (const x of [undefined, null, '40', [0x40, 0x41], new ArrayBuffer(2)]) ok(refused(() => decode(x), 'no bytes'), 'refused as bytes: ' + String(x));
ok(hex(encode({ a: undefined, b: 1 })) === '40140162100141', 'a field that is undefined is not there'); ok(hex(encode({ x: -0 })) === hex(encode({ x: 0 })), '-0 is the integer 0'); ok(hex(encode({ x: 5n })) === hex(encode({ x: 5 })), 'a small BigInt is the same integer');
ok(refused(() => encode({ x: new Double(1) }), 'double'), 'no double unless asked for, written'); ok(refused(() => decode(encode({ x: new Double(1) }, D)), 'double'), 'no double unless asked for, read');
ok(new Double(1.5).value === 1.5 && Object.is(new Double(-0).value, -0) && Number.isNaN(new Double(NaN).value) && new Double(-NaN).bits === 0x7ff8000000000000n, 'the value of a Double'); ok(LIMITS.double === false && Object.isFrozen(LIMITS), 'the limits');
{ const o = decode(encode(JSON.parse('{"__proto__": {"bad": true}, "constructor": {"prototype": {"bad": true}}}'))); ok(({}).bad === undefined && Object.getPrototypeOf(o) === null && o.bad === undefined && o.__proto__.bad === true, '__proto__ is a name like any other'); }
{ const b = Buffer.from(encode({ x: un('010203'), y: 7 })), o = decode(b); b.fill(0); ok(hex(o.x) === '010203' && o.x.constructor === Uint8Array, 'bytes are a copy of their own, also from a Buffer'); }
{ const e = encode({ x: 300 }), b = new Uint8Array(e.length + 7); b.fill(0xff); b.set(e, 3); ok(decode(b.subarray(3, 3 + e.length)).x === 300, 'from the middle of a larger buffer'); ok(e.buffer.byteLength === e.length, 'nothing else comes along with what is written'); }

// ---------- the limits: the last that is allowed, and the first that is not ----------
const nest = (k, f) => { let x = f(null); for (let i = 1; i < k; i++) x = f(x); return x; }, ob = (x) => (x ? { x } : {}), ar = (x) => (x ? [x] : []);
for (const depth of [1, 2, 16, 40]) { ok(hex(encode(decode(encode(nest(depth, ob), { depth }), { depth }), { depth })) === hex(encode(nest(depth, ob), { depth })), `depth ${depth}`); ok(refused(() => encode(nest(depth + 1, ob), { depth }), 'deep'), `deeper than ${depth}, written`); ok(refused(() => decode(encode(nest(depth + 1, ob), { depth: 99 }), { depth }), 'deep'), `deeper than ${depth}, read`); }
ok(decode(encode({ x: nest(15, ar) })) && refused(() => encode({ x: nest(16, ar) }), 'deep') && refused(() => decode(encode({ x: nest(16, ar) }, { depth: 99 })), 'deep'), 'arrays count as depth');
for (const o of [{}, { x: 1 }, { x: 300 }, { x: 'a'.repeat(300) }, { x: un('00'.repeat(300)) }, { x: [true, [false], 2n ** 60n] }]) { const e = encode(o), size = e.length; ok(hex(encode(o, { size })) === hex(e) && decode(e, { size }), `size ${size}`); ok(refused(() => encode(o, { size: size - 1 }), 'large') && refused(() => decode(e, { size: size - 1 }), 'large'), `larger than ${size - 1}`); }
{ const o = { x: [1, 2, 3] }; ok(decode(encode(o, { values: 4 }), { values: 4 }) && refused(() => encode(o, { values: 3 }), 'many') && refused(() => decode(encode(o), { values: 3 }), 'many'), 'the number of values'); }
for (const [x, what] of [['42', 'arrays'], ['40140178', 'objects']]) ok(refused(() => decode(un('40140178' + x.repeat(1e6))), 'deep'), `a million ${what} begun`); { const l = []; l.push(l); ok(refused(() => encode({ l }), 'deep'), 'an array in itself'); }
{ const t = Date.now(), b = new Uint8Array(4e6).fill(0x45); b.set(un('4014017842')); b.set(un('4341'), b.length - 2); ok(refused(() => decode(b), 'many') && Date.now() - t < 2000, 'millions of values of one byte'); }

for (const o of [{ size: undefined }, { depth: undefined }, { values: undefined }, { size: NaN }, { size: Infinity }, { size: -1 }, { size: 1.5 }, { size: '9' }, { depth: null }, { double: undefined }, { double: 1 }, { dept: 3 }, { constructor: 1 }]) ok(refused(() => decode(un('4041'), o), 'option') && refused(() => encode({}, o), 'option'), 'an option that is not right: ' + Object.keys(o)[0] + ' ' + String(Object.values(o)[0]));
{ let e; try { decode(un('40' + '1407' + 'e280aec29b410a' + '45' + '1407' + 'e280aec29b410a' + '45' + '41')); } catch (x) { e = x.message; } ok(/^[ -~]+$/.test(e) && e.includes('\\u202e\\u009bA\\n'), 'a name in an error is plain ASCII: ' + e); }

// ---------- random: any object comes back the same; damaged bytes are refused, or are the one form of what they say ----------
// (test_binson.mjs HOW-MANY SEED: another run; the seed is printed.)
const R = Number(process.argv[2]) || 20000, seed = Number(process.argv[3]) || Date.now() % 1e9; let r = seed; const rnd = (k) => { r = (Math.imul(r ^ (r >>> 15), 2246822507) + 0x9e3779b9) >>> 0; let z = r; z = Math.imul(z ^ (z >>> 13), 3266489909) >>> 0; return ((z ^ (z >>> 16)) >>> 0) % k; };
const chars = ['a', 'B', 'z', '0', '_', 'å', '\u07ff', '\uff5e', '\u{1f600}', '\u{10ffff}', '\0'], word = () => Array.from({ length: rnd(5) }, () => chars[rnd(chars.length)]).join('');
const value = (d) => { switch (rnd(d > 0 ? 9 : 7)) { case 0: return rnd(2) === 0; case 1: return rnd(400) - 200; case 2: { const x = BigInt.asIntN(64, (BigInt(rnd(2 ** 32)) << 32n | BigInt(rnd(2 ** 32))) >> BigInt(rnd(64))); return Number.isSafeInteger(Number(x)) ? Number(x) : x; }
  case 3: return word(); case 4: return new Uint8Array(rnd(300)).fill(rnd(256)); case 5: return new Double(BigInt(rnd(2 ** 32)) << 32n | BigInt(rnd(2 ** 32))); case 6: return 'x'.repeat(rnd(300)); case 7: return Array.from({ length: rnd(5) }, () => value(d - 1)); default: return object(d - 1); } };
const object = (d) => { const o = Object.create(null); for (let i = rnd(6); i > 0; i--) o[word()] = value(d); return o; };
let taken = 0, lost = 0, other = 0, thrown = 0;
for (let i = 0; i < R; i++) {
  const o = object(3), e = encode(o, D); if (!same(o, decode(e, D))) lost++;
  const b = Uint8Array.from(e); for (let k = 1 + rnd(3); k > 0; k--) b[rnd(b.length)] = rnd(3) ? [0x10, 0x11, 0x13, 0x14, 0x15, 0x18, 0x40, 0x41, 0x42, 0x43, 0x46, 0, 1, 0xff][rnd(14)] : rnd(256); const c = rnd(4) ? b : b.slice(0, rnd(b.length + 1));
  let p; try { p = decode(c, D); } catch (x) { if (!(x.constructor === Error && x.message.startsWith('Binson: '))) thrown++; continue; } taken++; if (hex(encode(p, D)) !== hex(c)) other++;
}
ok(lost === 0, `${lost} of ${R} random objects did not come back the same`); ok(other === 0, `${other} damaged ones were taken in a second form`); ok(thrown === 0, `${thrown} ended in another error than Binson's own`); ok(taken > R / 100, 'some damaged ones are still right: ' + taken);
console.log(`binson: ${n - wrong} of ${n} ok (seed ${seed}; ${taken} of ${R} damaged ones were right objects)`); process.exit(wrong ? 1 : 0);
