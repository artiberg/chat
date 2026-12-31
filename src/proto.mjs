// The formats of SPEC 2, 5 and 8: identity, card, ticket, message, paper string. Pure functions; every parser refuses what it does not know.
import * as P from './prims.mjs';
import { split, combine, other } from './shamir.mjs';
import { likeAddress } from './names.mjs';
import { callOk } from './calls.mjs';
import { ed25519 } from '@noble/curves/ed25519.js';
const { lp, unlp, H, kdf, u64, num, str, eq, b64u, unb64u, concatBytes } = P;

export const MOST = 100, DEVICES = 64, SMALL_FILE = 20 * 1024, MAX_FILE = 25 * 1024 * 1024, CHUNK = 256 * 1024, AHEAD_MS = 600_000;
/** No letter that cannot be seen: an address with one in it would stand on the screen as somebody else's. And what has an @ in it is an address, and nothing more. Small letters first, then the look at it: what comes out must be a name that is read again as itself. (A Turkish phone begins with a capital I with a dot, all by itself.) */
export const normName = (s) => { const n = String(s).normalize('NFC').trim().replace(/\u0130/g, 'i').toLowerCase().normalize('NFC'); if (!/^[^\s\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800|,]{1,80}$/u.test(n)) throw new Error('A name is 1 to 80 characters without spaces, | or comma'); if (n.includes('@') && !isEmail(n)) throw new Error('This is not an email address'); if (likeAddress(n) && !isEmail(n)) throw new Error('This is not an email address: the @ in it is another sign'); return n; };
export const nameOk = (n) => { try { return normName(n) === n; } catch { return false; } };
export function normServer(u) {
  const x = new URL(String(u).trim()); const here = ['127.0.0.1', 'localhost', '[::1]'].includes(x.hostname);
  if (x.protocol !== 'https:' && !(x.protocol === 'http:' && here)) throw new Error('A server address starts with https://');
  if (x.username || x.password || x.search || x.hash || (x.pathname !== '/' && x.pathname !== '')) throw new Error('A server address is only https://host[:port]');
  if (x.origin.length > 200) throw new Error('The server address is too long');
  return x.origin;
}
/** A card directory may live under a path, beside something else on the same address. */
export const normCards = (u) => { const x = new URL(String(u).trim()), p = x.pathname.replace(/\/$/, ''); if (!/^(\/[a-z0-9-]{1,40})?$/.test(p) || x.username || x.password || x.search || x.hash) throw new Error('A card directory is https://host[/path]'); return normServer(x.origin) + p; };
export const normServers = (l) => { const o = [...new Set(l.map(normServer))]; if (o.length < 1 || o.length > 2) throw new Error('One or two home servers'); return o; };

// ---------- identity (SPEC 2) ----------
export function identity(R, name) {
  const IK = P.sig.keygen(kdf(R, 'identity sig')), IKEM = P.kem.keygen(kdf(R, 'identity kem'));
  return { name, IK, IKEM, iid: iidOf(name, IK.publicKey), self: kdf(R, 'self'), block: kdf(R, 'block'), local: kdf(R, 'local') };
}
export const iidOf = (name, pk) => H('iid', name, pk.ed, pk.pq);
export const pkBytes = (pk) => lp(pk.ed, pk.pq);
export function pkFrom(b) { const [ed, pq] = unlp(b, 2); if (ed.length !== 32 || pq.length !== 1952) throw new Error('bad key'); return { ed, pq }; }
const sigBytes = (s) => lp(s.ed, s.pq), sigFrom = (b) => { const [ed, pq] = unlp(b, 2); return { ed, pq }; };
export const sign = (sk, label, m) => sigBytes(P.sig.sign(sk, label, m));
export const verify = (pk, label, m, s) => { try { return P.sig.verify(pk, label, m, sigFrom(s)); } catch { return false; } };
export function code(iid) {                    // the identity code: 12 groups of 5 digits
  const h = kdf(iid, 'identity code', undefined, 60), g = [];
  for (let i = 0; i < 12; i++) { let x = 0n; for (let k = 0; k < 5; k++) x = (x << 8n) | BigInt(h[i * 5 + k]); g.push(String(x % 100000n).padStart(5, '0')); }
  return g.join(' ');
}

// ---------- card ----------
export function makeCard(me, version, display, servers) {
  const body = lp('artichat card 1', u64(version), me.name, display, pkBytes(me.IK.publicKey), me.IKEM.publicKey, lp(...servers));
  return lp(body, sign(me.IK.secretKey, 'card', body));
}
// A card is checked once: the same bytes give the same (never changed) object.
const cards = new Map();
export function readCard(b) {
  if (b.length > 12000) throw new Error('The card is too large');
  const h = P.hex(H('card bytes', b)), had = cards.get(h); if (had) return had;
  const c = Object.freeze(checkCard(b.slice())); if (cards.size > 2000) cards.delete(cards.keys().next().value); cards.set(h, c); return c;
}
function checkCard(b) {
  const [body, s] = unlp(b, 2), [tag, v, name, display, pk, kem, srv] = unlp(body, 7);
  if (str(tag) !== 'artichat card 1') throw new Error('Not a contact card');
  const c = { version: num(v), name: str(name), display: str(display), pk: pkFrom(pk), kem, servers: unlp(srv).map(str), bytes: b };
  if (!nameOk(c.name) || c.version < 1 || [...c.display].length > 64) throw new Error('bad card');
  if (JSON.stringify(normServers(c.servers)) !== JSON.stringify(c.servers) || !P.kemPkOk(kem)) throw new Error('bad card');
  if (!verify(c.pk, 'card', body, s)) throw new Error('The card is not signed by its owner');
  c.iid = iidOf(c.name, c.pk); return c;
}
export const cardText = (b) => 'artichat-card:' + b64u(b);
export function cardFromText(t) { const m = /artichat-card:([A-Za-z0-9_-]+)/.exec(String(t).replace(/\s+/g, '')); if (!m) throw new Error('This is not a contact card'); return readCard(unb64u(m[1])); }

// ---------- the two shares of R (SPEC 3); in names and requests: half ----------
export const halves = (R) => { const [a, b] = split(R, 2, 2); return { d: a.y, h: b.y }; };
export const halfFor = (R, d) => other(R, { x: 1, y: d }, 2).y;
export const join = (d, h) => combine([{ x: 1, y: d }, { x: 2, y: h }]);
export const devId = (pk) => H('device', pk.ed, pk.pq);
export const proof = (me, dev) => P.mac(me.block, 'blocked', dev);
/** What a CLOSED device can check: it has no R, but the iid is made of the identity's keys. Over the device's id, which is nobody's to know who has only a masked record: a server gives it to that device alone (SPEC 3.1). */
export const blockWord = (me, dev) => sign(me.IK.secretKey, 'blocked', lp(me.iid, dev));
export const wordOk = (iid, name, pkb, dev, w) => { try { const pk = pkFrom(P.unb64u(pkb)); return eq(iidOf(name, pk), iid) && verify(pk, 'blocked', lp(iid, dev), P.unb64u(w)); } catch { return false; } };

// ---------- encrypted to a KEM public key ----------
export function encryptTo(pk, label, m) { const { ct, ss } = P.kem.encaps(pk); return lp(ct, P.encrypt(kdf(ss, label, H(ct, pk)), m, new Uint8Array(0))); }
export function decryptWith(kp, label, b) { const [ct, box] = unlp(b, 2); return P.decrypt(kdf(P.kem.decaps(ct, kp.secretKey), label, H(ct, kp.publicKey)), box, new Uint8Array(0)); }

// ---------- conversation (SPEC 5) ----------
/** 32 bytes for a text: the name of a line that the app has made itself, for the local API. */
export const lineId = (s) => H('line', s);
export const cidOf = (creator, r) => H('cid', creator, r);
// A box's address commits to who may read it (rcap) and to the key that signs what is put in it: a server learns rcap and the public key, never the right to append elsewhere.
export const boxAddr = (rh, wpk) => H('box', rh, wpk), readHash = (rcap) => H('box read', rcap);
function boxOf(rcap, wsk) { const wpk = ed25519.getPublicKey(wsk), rh = readHash(rcap); return { rcap, rh, wsk, wpk, addr: boxAddr(rh, wpk) }; }
export function box(G, cid, g) { const i = lp(cid, u64(g)); return { ...boxOf(kdf(G, 'box read', i), kdf(G, 'box write', i)), key: kdf(G, 'msg', i) }; }
export const slip = (addr, blob) => lp('artichat append', addr, H('blob', blob));
export const signBlob = (b, blob) => ed25519.sign(slip(b.addr, blob), b.wsk);
/** How long a server keeps it (SPEC 4.2): so many days from now, by the server's own clock; keep = 1 for what says who is in the conversation. Signed, so that one server cannot shorten or lengthen it at another. */
export const slipDays = (addr, blob, left, keep) => lp('artichat days', addr, H('blob', blob), u64(left), u64(keep));
export const signDays = (b, blob, left, keep) => ed25519.sign(slipDays(b.addr, blob, left, keep), b.wsk);
export const LIVES = 10, KEPT = 60, AWAY = 50, ASK = 35;
export function makeTicket(me, myCard, { r, g, G, title, servers }, to) {
  const cid = cidOf(me.iid, r), body = lp('ticket 1', cid, r, u64(g), G, myCard, to.iid, title, lp(...servers));
  return encryptTo(to.kem, 'ticket', lp(body, sign(me.IK.secretKey, 'ticket', body)));
}
export function readTicket(me, blob) {
  const inner = decryptWith(me.IKEM, 'ticket', blob), [body, s] = unlp(inner, 2), [tag, cid, r, g, G, card, to, title, srv] = unlp(body, 9);
  if (str(tag) !== 'ticket 1' || G.length !== 32 || r.length !== 16) throw new Error('bad ticket');
  const c = readCard(card);
  if (!eq(to, me.iid)) throw new Error('a ticket for somebody else');
  if (!eq(cid, cidOf(c.iid, r))) throw new Error('not the creator of this conversation');
  if (!verify(c.pk, 'ticket', body, s)) throw new Error('a ticket with a bad signature');
  if (str(title).length > 200) throw new Error('a title that is too long');          // as for a head (bodyOk): it is written into my own store, and what no server takes would stand there for good
  return { cid, r, g: num(g), G, card: c, title: str(title), servers: normServers(unlp(srv).map(str)) };
}
// kind and body are strings (body: JSON for all kinds but text). What is bytes by nature travels as bytes, in a place of its own (data), and the app has it in the body, as text:
//   card: the card.   file: `data`, the content of a small one.   head: `by`, the creator's card.   next: `keys`, one after the other (lp).
const none = new Uint8Array(0), object = (body) => { let o; try { o = JSON.parse(body); } catch { o = null; } return o && typeof o === 'object' && !Array.isArray(o) ? o : null; };
function apart(kind, body) {
  if (kind === 'card') return ['', unb64u(body)]; const o = ['file', 'head', 'next'].includes(kind) && object(body); if (!o) return [body, none];
  const { [kind === 'file' ? 'data' : kind === 'head' ? 'by' : 'keys']: x, ...rest } = o; return x === undefined ? [body, none] : [JSON.stringify(rest), kind === 'next' ? lp(...x.map(unb64u)) : unb64u(x)];
}
/** The other way. Of a kind that is not known here nothing is asked. A file that lies apart (key), and a "next" that is said once more, have no bytes here, nor a field for them; what has them where none belong is no message. */
export function whole(kind, body, data) {
  if (!KINDS.includes(kind)) return body; if (kind === 'card') { if (body) throw new Error('bad message'); return b64u(data); } const o = object(body), no = () => { if (data.length) throw new Error('bad message'); return body; }, put = (k, x) => { if (Object.hasOwn(o, k)) throw new Error('bad message'); return JSON.stringify({ ...o, [k]: x }); }; if (kind === 'leave') { no(); return ''; } if (!o) return no();          // (a leave says nothing more: what somebody writes in it is not kept)
  if (kind === 'file') return o.key === undefined || Object.hasOwn(o, 'data') ? put('data', b64u(data)) : no(); if (kind === 'head') return put('by', b64u(data)); if (kind === 'next') return o.again === 1 ? no() : put('keys', unlp(data).map(b64u)); return no();
}
/** The largest blob that a home server takes. */
export const BLOB_MOST = 300_000;
/** The box's address is in what is signed, so that nobody who can read a message can move it to another box. And each message that it names (after) with the time that its writer stated (times; 0 for the kinds that are kept):
 *  so a reader can tell one that is missing from one that is only old and has been deleted. */
export const kept = (kind) => ['head', 'next', 'leave', 'card'].includes(kind), stated = (kind, t) => (kept(kind) ? 0 : t);
export function makeMsg(me, b, { cid, g, t, after, times = [], kind, body }) {
  const m = lp('msg 3', cid, u64(g), b.addr, me.iid, u64(t), lp(...after.map((x, i) => concatBytes(x, u64(times[i] || 0)))), kind, ...apart(kind, body));
  return { mid: H(m), blob: P.encrypt(b.key, P.pad(lp(m, sign(me.IK.secretKey, 'msg', m))), b.addr) };
}
export function openMsg(b, blob) {
  const [m, s] = unlp(P.unpad(P.decrypt(b.key, blob, b.addr)), 2), [tag, cid, g, addr, from, t, after, kind, body, data] = unlp(m, 10); if (str(tag) !== 'msg 3') throw new Error('bad message');
  if (!eq(addr, b.addr)) throw new Error('a message of another box');
  const a = unlp(after); if (a.length > 8 || a.some((x) => x.length !== 40)) throw new Error('bad message');
  return { mid: H(m), cid, g: num(g), from, t: num(t), after: a.map((x) => x.slice(0, 32)), times: a.map((x) => num(x.slice(32))), kind: str(kind), body: whole(str(kind), str(body), data), data, m, s };
}

/** Never a "-" first: it goes to a mail command. */
/** Vowel signs belong to addresses in Hindi, Thai and more; a loose accent on a Latin letter does not (an i with one more dot looks like an i). */
export const isEmail = (n) => n.length <= 80 && !/[\u0300-\u036f]/.test(n) && /^[\p{L}\p{N}._%+~=&'*/!#$?^`{}][\p{L}\p{M}\p{N}._%+~=&'*/!#$?^`{}-]*@[\p{L}\p{N}][\p{L}\p{M}\p{N}-]*(\.[\p{L}\p{N}][\p{L}\p{M}\p{N}-]*)+$/u.test(n);
/** The kinds that this version knows. Another one is of a newer version: it is passed over, and is not missing. */
export const KINDS = ['text', 'file', 'head', 'next', 'leave', 'card', 'check1', 'check2', 'check3', 'call'];
/** Is the body of a message what its kind says? What does not fit is thrown away when it is read, so nothing later has to ask. */
export function bodyOk(kind, body) {
  if (kind === 'text') return body.length > 0 && body.length <= 20_000; if (kind === 'leave') return true;
  if (kind === 'card') { try { readCard(unb64u(body)); return true; } catch { return false; } }
  let b; try { b = JSON.parse(body); } catch { return false; } if (!b || typeof b !== 'object' || Array.isArray(b)) return false; const s = (x, n) => typeof x === 'string' && x.length <= n, k32 = (x) => { try { return s(x, 50) && unb64u(x).length === 32; } catch { return false; } };
  if (kind === 'head') return s(b.box, 50) && s(b.title, 200) && k32(b.kc) && s(b.by, 20_000) && Array.isArray(b.list) && b.list.length <= MOST && b.list.every((x) => Array.isArray(x) && x.length === 3 && x.every(k32)) && new Set(b.list.map((x) => x[0])).size === b.list.length;
  if (kind === 'next') return Number.isSafeInteger(b.g) && Array.isArray(b.out) && b.out.length <= MOST && b.out.every(k32) && (b.again === 1 ? b.keys === undefined : (Array.isArray(b.keys) && b.keys.length <= MOST && b.keys.every((x) => s(x, 3000))));
  if (kind === 'file') { if (!s(b.name, 120) || !s(b.type, 80) || !Number.isSafeInteger(b.size) || b.size < 0 || b.size > MAX_FILE) return false; if (b.data !== undefined) { try { return s(b.data, 40_000) && unb64u(b.data).length === b.size; } catch { return false; } } return b.size > 0 && k32(b.key) && k32(b.sum) && s(b.at, 200); }
  if (kind === 'check1') return s(b.run, 30) && k32(b.Ya); if (kind === 'check2') return s(b.run, 30) && k32(b.Yb) && k32(b.B); if (kind === 'check3') return s(b.run, 30) && k32(b.A); if (kind === 'call') return callOk(b);
  return false;
}

// ---------- the list of who is there (SPEC 5.5) ----------
/** The box of a conversation's cards. */
export const cardCaps = (kc) => boxOf(kdf(kc, 'cards read'), kdf(kc, 'cards write'));
export const cardBlob = (k, card) => P.seal(kdf(k, 'card'), P.pad(card), new Uint8Array(0));
export const openCard = (k, blob) => readCard(P.unpad(P.decrypt(kdf(k, 'card'), blob, new Uint8Array(0))));
/** The way to a new generation for one who stays: read in the box of the old one, and good only there. The title and the servers are in it, for who is taken out can read the rest. */
export const makeKey = (addr, { g, G, title, servers }, to) => encryptTo(to.kem, 'next key', lp(addr, u64(g), G, title, lp(...servers)));
export function openKey(me, addr, g, blob) { const [a, n, G, title, srv] = unlp(decryptWith(me.IKEM, 'next key', blob), 5); if (!eq(a, addr) || num(n) !== g || G.length !== 32 || str(title).length > 200) throw new Error('a key for something else'); return { G, title: str(title), servers: normServers(unlp(srv).map(str)) }; }
/** "I have been away. Am I still in, and what is the way?" to the creator. q: 16 random bytes, that the answer must carry. */
export function makeAsk(me, myCard, cid, q, to) { const body = lp('ask 1', cid, q, myCard, to.iid); return encryptTo(to.kem, 'ask', lp(body, sign(me.IK.secretKey, 'ask', body))); }
export function readAsk(me, blob) {
  const [body, s] = unlp(decryptWith(me.IKEM, 'ask', blob), 2), [tag, cid, q, card, to] = unlp(body, 5), c = readCard(card); if (str(tag) !== 'ask 1' || cid.length !== 32 || q.length !== 16 || !eq(to, me.iid) || !verify(c.pk, 'ask', body, s)) throw new Error('bad question'); return { cid, q, card: c };
}
/** The answer to a member: a ticket for the newest generation, bound to the question, so that nobody can give an old ticket for an answer. */
export function makeAnswer(me, cid, q, ticket, to) { const body = lp('answer 1', cid, q, ticket, to.iid); return encryptTo(to.kem, 'answer', lp(body, sign(me.IK.secretKey, 'answer', body))); }
export function readAnswer(me, blob) { const [body, s] = unlp(decryptWith(me.IKEM, 'answer', blob), 2), [tag, cid, q, ticket, to] = unlp(body, 5); if (str(tag) !== 'answer 1' || !eq(to, me.iid)) throw new Error('bad answer'); return { cid, q, ticket, good: (creator) => verify(creator.pk, 'answer', body, s) }; }

// ---------- files (SPEC 5.4) ----------
export const fileCaps = (key) => boxOf(kdf(key, 'file read'), kdf(key, 'file write'));
export const encryptChunk = (key, i, n, b) => P.encrypt(kdf(key, 'file'), b, lp(u64(i), u64(n)));
export const decryptChunk = (key, i, n, b) => P.decrypt(kdf(key, 'file'), b, lp(u64(i), u64(n)));

// ---------- paper device (SPEC 8) ----------
const check = (s) => P.hex(H('paper', s)).slice(0, 4);
export const paperText = (name, S, servers) => { const s = ['artichat1', name, P.hex(S), servers.join(',')].join('|'); return s + '|' + check(s); };
export function paperRead(text) {
  const t = String(text).replace(/\s+/g, ''), p = t.split('|');
  if (p[0] !== 'artichat1') throw new Error('This is not the line of a paper device: that starts with artichat1'); if (p.length !== 5 || p[4].length < 4) throw new Error('The line is not whole. It starts with artichat1 and ends with four characters after the last |.');
  if (check(p.slice(0, 4).join('|')) !== p[4].toLowerCase()) throw new Error('A character is wrong or missing in the paper device');
  if (!/^[0-9a-f]{32}$/i.test(p[2])) throw new Error('This is not a paper device');
  return { name: normName(p[1]), S: Uint8Array.from(p[2].match(/../g), (x) => parseInt(x, 16)), servers: normServers(p[3].split(',')) };
}
export function paperKeys(name, S, N) {
  const k = P.passKey(P.hex(S), new TextEncoder().encode('artichat paper ' + name), N);
  return { ds: kdf(k, 'paper sig'), d: (server) => kdf(k, 'paper half', new TextEncoder().encode(server)) };
}
