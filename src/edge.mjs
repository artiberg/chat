// Between the app's inside and the wire. Inside, an id, a key or a blob is text (base64url): it names things in lists, and is stored as JSON. On the wire it is bytes (wire.mjs, ops.mjs).
// By the field's name: one name means one thing in all operations. What is bytes already goes as it is.
import { b64u, unb64u } from './prims.mjs'; import { HOME, CARDS } from './ops.mjs';
const BYTES = new Set(['iid', 'dev', 'devs', 'c', 'args', 'sig', 'sigs', 'isig', 'tag', 'token', 'card', 'pk', 'dpk', 'E', 'half', 'proof', 'word', 'hash', 'hashes', 'blob', 'blobs', 'rh', 'wpk', 'rcap', 'last', 'days', 'id', 'key', 'seen', 'near', 'mute', 'msg', 'answer', 'k', 'by']);
const plain = (v) => typeof v === 'object' && v !== null && !(v instanceof Uint8Array);
/** A request, as it goes on the wire. */
export const up = (v, name) => (typeof v === 'string' ? (BYTES.has(name) ? unb64u(v) : v) : Array.isArray(v) ? v.map((x) => up(x, name)) : plain(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, up(x, k)])) : v);
/** An answer, as the app has it. The days of a blob that has none ([]) are null here. */
export const down = (v, name) => (v instanceof Uint8Array ? b64u(v) : Array.isArray(v) ? (name === 'day' && !v.length ? null : v.map((x) => down(x, name === 'days' ? 'day' : ''))) : plain(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, down(x, k)])) : v);
/** ask() of wire.mjs, for the app: text in, text out, and an answer that does not fit the table is no answer. What an error brings stands on the error itself. cards: the address of the directory. */
export const edge = (ask, cards) => async (url, op, body, o = {}) => {
  const shape = (url === cards ? CARDS : HOME)[op]?.a; if (!shape) throw Object.assign(new Error('no such operation there: ' + op), { code: 'net' });          // (without a table its answer could not be looked at: somebody's card can name the directory's address as their home server)
  try { return down(await ask(url, op, up(body), { ...o, shape })); } catch (e) { const m = down(e.more || {}); for (const k of ['proof', 'left', 'word', 'pk']) if (Object.hasOwn(m, k)) e[k] = m[k]; throw e; }
};
