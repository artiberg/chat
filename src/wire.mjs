// What goes between the app and the servers: POST /v2/NAME, one Binson object there and one back. Used by the page, ac, the servers and the tests.
//   200: the answer.   4xx, 5xx: { error: WORD, message: TEXT for people, and what else belongs to that error }.
// The version is the number in the path. A server that does not speak it says { error: 'version', low, high, message }: this answer has the same form in all versions.
import { encode, decode } from './binson.mjs';
export const TYPE = 'application/x-binson', VERSION = 2, DEPTH = 8, MOST = 8_000_000, VALUES = 100_000;          // MOST, VALUES: of an answer, whatever a server sends

const utf = new TextEncoder();
/** The bytes of a fetch answer or null: they are more than `most`. Counted while they come; came() is called for each part. */
async function whole(r, most, came, signal) {
  if (Number(r.headers.get('content-length')) > most) { r.body?.cancel().catch(() => {}); return null; } if (!r.body) return new Uint8Array(0);
  const g = r.body.getReader(), l = []; signal.addEventListener('abort', () => { g.cancel().catch(() => {}); }, { once: true }); let n = 0; for (;;) { const { done, value } = await g.read(); if (signal.aborted) throw new Error('given up'); if (done) break; came(); n += value.length; if (n > most) { g.cancel().catch(() => {}); return null; } l.push(value); }
  const b = new Uint8Array(n); n = 0; for (const x of l) { b.set(x, n); n += x.length; } return b;
}
/** How long a request may wait, in milliseconds. first: until the answer begins, so what is sent is in it: `base`, and more for blobs. Then quiet: until the next part of it comes; and all: until it is here.
 *  Good for a phone with 10 kB/s: a home server answers with 1 MB and up to one blob more (SPEC 4), and both servers may do it at once, that is almost five minutes. A server that gives a byte now and then is let go
 *  after that. So long only where an answer can be so large: some work asks one server after the other, and would wait for each. */
export const limits = (op, { blobs, blob = '' }, base = 30_000) => ({ first: op === 'poll' || op === 'slotwait' ? 40_000 : base + (blobs || [blob]).reduce((n, x) => n + x.length, 0) / 13, quiet: 20_000, all: op === 'poll' || op === 'get' ? 300_000 : 30_000 });          // (13 letters of base64 are 10 bytes)
/** One request. -> the answer, or an Error with .code: the server's word, or 'net' when nothing that can be read, or that fits the shape, has come (late: it was given up here, see limits; none given: no end). The fields of the server's error are in .more. */
export async function ask(url, op, body, { signal, limits: { first, quiet, all } = {}, most = MOST, fetch: f = fetch, shape: fits = null } = {}) {
  const sent = encode(body, { depth: DEPTH }), ab = new AbortController(), stop = () => ab.abort(), slow = () => { late = true; stop(); }, within = (ms) => { clearTimeout(t); if (ms) t = setTimeout(slow, ms); }, net = (why) => Object.assign(new Error('no answer from ' + url), { code: 'net', why, late }); let r, o, t, end, late = false;
  if (signal?.aborted) stop(); signal?.addEventListener('abort', stop, { once: true }); within(first); try {
    r = await f(`${url}/v${VERSION}/${op}`, { method: 'POST', headers: { 'content-type': TYPE }, body: sent, signal: ab.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error' });
    if ((r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() !== TYPE) throw new Error('not Binson');          // a proxy's page, a sign-in of a hotel
    if (all) end = setTimeout(slow, all); within(quiet); const b = await whole(r, most, () => within(quiet), ab.signal); if (!b) throw new Error('too large'); o = decode(b, { depth: DEPTH, size: most, values: VALUES });          // the signal here too: the fetch of Node 22 forgets it when memory is cleaned while the answer comes
  } catch (e) { stop(); throw net(e); } finally { clearTimeout(t); clearTimeout(end); signal?.removeEventListener('abort', stop); }
  if (r.ok) { const w = fits?.(o); if (w) throw net(new Error('the answer' + w)); return o; } const { error, message, ...more } = o, w = ERROR(o); if (w) throw net(new Error('the error' + w));
  throw Object.assign(new Error(message), { code: error, more });
}

// ---------- shapes: which fields, of which type. A type is a function that says what is wrong, or nothing; `kind` says which it is, for who walks through a shape (kinds) ----------
const is = (kind, f, more) => Object.assign(f, { kind, ...more });
const size = (n, min, max) => (n < min || n > max ? `has the length ${n}` : null);
export const bytes = (min, max = min) => is('bytes', (x) => (x instanceof Uint8Array ? size(x.length, min, max) : 'is not bytes'));
/** max: in bytes of UTF-8, which is the same in every language. */
export const text = (max, form) => is('text', (x) => (typeof x !== 'string' ? 'is not a string' : size(x.length > max ? x.length : utf.encode(x).length, 0, max) || (form && !form.test(x) ? 'has not the right form' : null)));
export const int = (min = 0, max = Number.MAX_SAFE_INTEGER) => is('int', (x) => (typeof x !== 'number' ? 'is not an integer up to 2^53' : x < min || x > max ? `is ${x}` : null));
export const bool = is('bool', (x) => (typeof x === 'boolean' ? null : 'is not true or false'));
export const list = (type, max) => is('list', (x) => { if (!Array.isArray(x)) return 'is not a list'; const e = size(x.length, 0, max); if (e) return e; for (let i = 0; i < x.length; i++) { const w = type(x[i]); if (w) return `[${i}] ${w}`; } return null; }, { of: [type] });
export const maybe = (type) => Object.assign((x) => type(x), type, { maybe: true });
/** A type of another making: `check` says what is wrong; it is made of these types. */
export const own = (check, ...of) => is('own', check, { of });
/** more: fields that the shape does not name are passed over (an answer of a newer server); without it they are wrong (a request that this server would not do whole). */
export const shape = (fields, { more = false } = {}) => is('shape', (o) => {
  if (typeof o !== 'object' || o === null || Array.isArray(o) || o instanceof Uint8Array || Object.getPrototypeOf(o) !== null) return 'is not an object';
  for (const k of Object.keys(fields)) { if (!Object.hasOwn(o, k)) { if (!fields[k].maybe) return `.${k} is missing`; continue; } const w = fields[k](o[k]); if (w) return `.${k}${w[0] === '[' || w[0] === '.' ? '' : ' '}${w}`; }
  if (!more) for (const k of Object.keys(o)) if (!Object.hasOwn(fields, k)) return `.${/^\w{1,40}$/.test(k) ? k : '?'} is not known here`; return null;
}, { fields });
/** Every field in a shape, however deep: f(name, kind). What is in a list goes by the name of the list. */
export function kinds(type, f, name = '') { if (type.fields) for (const [k, t] of Object.entries(type.fields)) kinds(t, f, k); else if (type.of) for (const t of type.of) kinds(t, f, name); else f(name, type.kind); }
/** An answer that says no: a word for the program and a sentence for people; and what some of the words bring. blocked: proof, word, pk (SPEC 3.5). wait: left, milliseconds. version: low, high. */
export const ERROR = shape({ error: text(20, /^[a-z0-9]+$/), message: text(300), proof: maybe(bytes(32)), word: maybe(bytes(64, 5000)), pk: maybe(bytes(32, 3000)), left: maybe(int()), low: maybe(int()), high: maybe(int()) }, { more: true });
