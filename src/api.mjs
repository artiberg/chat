// The local API: a program on the same machine is a member of the chat with the identity that `artichat serve` holds (docs/local-api.md). Over the socket in the identity's folder go Binson objects, both ways:
//   {id, op, ...} -> {id, ...} or {id, error, message}; and events {event, kind, ...}, numbered, for a program that has said `events`.
// This table is the API, as ops.mjs is the protocol: what an operation takes (q) and gives (a). What does not fit is refused before anything is done.
import { saysPlace } from './place.mjs'; import { bytes, text, int, bool, list, maybe, shape } from './wire.mjs'; import { b64u, unb64u } from './prims.mjs'; import * as M from './proto.mjs'; import { encode } from './binson.mjs'; import { FORM } from './frames.mjs'; import { full, small, relayOf, callOk } from './calls.mjs';
const more = { more: true }, conv = bytes(1, 64), mid = bytes(1, 64), iid = bytes(32), address = text(400), body = text(80_000), title = text(400), about = text(800), name = text(100), callId = text(22, /^[\w-]{22}$/), nothing = {};
/** Somebody. known is the chat's own word: digits, code, directory, card, no; or me. address and name are what they say of themselves. */
const person = shape({ iid, address: maybe(text(400)), name: maybe(text(400)), known: text(20) }, more);
const file = shape({ name: text(600), type: text(400), size: int() }, more);
const message = shape({ mid, from: person, time: int(), kind: text(20), text: maybe(body), title: maybe(title), file: maybe(file), who: maybe(list(person, 100)), sent: maybe(int(0, 2)), unsent: maybe(bool), late: maybe(bool), old: maybe(bool) }, more);
const op = (about, q = nothing, a = nothing) => ({ about, q: shape({ id: int(), op: text(20), ...q }), a: shape({ id: int(), ...a }, more) });
/** Which conversation: its number, or somebody's address (then a new one begins if there is none). */
const to = { conv: maybe(conv), to: maybe(address) };
export const API = {
  me: op('who I am here', nothing, { me: person, code: text(100) }),
  status: op('is the address confirmed (yes, no, other: it leads to another identity, none, silent), and which servers answer', nothing, { address: text(20), servers: list(shape({ url: text(300), up: bool }), 2) }),
  conversations: op('all, the newest first. request: they wait for accept or decline. more: there are more: ask again with after, the last one that came', { after: maybe(conv) }, { more: maybe(bool), conversations: list(shape({ conv, title: maybe(title), about: maybe(about), group: bool, creator: person, members: list(person, 100), request: bool, open: bool, out: bool, last: int(), unread: int() }, more), 100_000) }),
  messages: op('of one conversation, the newest `count` (50) before the message `before`, in order', { conv, before: maybe(mid), count: maybe(int(1, 500)) }, { messages: list(message, 500) }),
  contacts: op('and which of them are blocked', nothing, { contacts: list(person, 100_000), blocked: list(person, 100_000) }),
  about: op('somebody: does the card directory lead their address to them? yes, no (it does not know the address), other (it leads to somebody else), twin (you have a contact with this address and another key: ask them first, by another channel), silent (no answer now)', { iid }, { person, confirmed: text(20) }),
  devices: op('mine', nothing, { devices: list(shape({ dev: text(100), label: text(400), mine: bool, blocked: bool }, more), 1000) }),
  send: op('a text. It is answered when it is safe on the disk; the event `sent` says when all servers have it. once: a number or name of your own: the same again sends nothing and gives the same answer. answers: the number of the event, `text` or `file`, that this answers: if somebody has come into the conversation who could not read that, nothing is sent (`more`)', { ...to, text: body, once: maybe(name), answers: maybe(int()) }, { conv, mid }),
  file: op('a file, at most 25 MB. It goes as it is, with all that a camera wrote in it. A picture or a film that says where it was taken is refused (`place`), unless place is true', { ...to, name: text(600), data: bytes(0, M.MAX_FILE), once: maybe(name), place: maybe(bool), answers: maybe(int()) }, { conv, mid }),
  get: op("a file's bytes. name and type are the sender's words", { conv, mid }, { name: text(600), type: text(400), data: bytes(0, M.MAX_FILE) }),
  read: op('all in this conversation is read, on all my devices', { conv }),
  add: op('looks an address up in the card directory and makes it a contact. newkey: also when a contact has that address with another key. Ask them first, by another channel. If they wait for an answer from you, this says yes to them; so it is `off` then, as `accept` is, unless the service was started with `--accept`', { address, newkey: maybe(bool) }, { person }),
  accept: op('yes to their request: only if the service was started with `--accept`, else `off`. open false without members: said, but their list has not come yet; it opens by itself. open false with members: they asked as one person, but it is a group, of these; accept once more to open it, and say in members whom you have seen, by iid. Is there somebody else by now, or is it a group and nothing is said, it is refused (`more`). Does the directory not confirm their address (`confirmed` in `about` is no, other or silent), it is refused too (`unconfirmed`), unless the service was started with `--strangers`', { conv, newkey: maybe(bool), members: maybe(list(iid, 100)) }, { open: bool, members: maybe(list(person, 100)) }),
  decline: op('their request; they are not told', { conv }),
  shut: op('block a person, who is not told. Nothing more is seen of what you two have alone, or of what they begin; in the groups of others they are still told of, as in the page', { iid }), open: op('let a blocked person in again', { iid }),
  group: op('a new group', { title, members: list(address, 100) }, { conv }),
  change: op('a group that I started: add, take out, name, say what it is for', { conv, add: maybe(list(address, 100)), out: maybe(list(iid, 100)), title: maybe(title), about: maybe(about) }),
  leave: op('a group', { conv }),
  check: op('begins a check. Tell them the four digits by ANOTHER channel, never in this chat', { conv }, { digits: text(4, /^\d{4}$/) }),
  digits: op('answers their check with the digits that they have told you by ANOTHER channel. The event `checked` or `mismatch` says how it went', { conv, digits: text(4, /^\d{4}$/) }),
  callanswer: op('answers a call that rings (the event `call`), with what a browser made of its `sdp`: the description of the answer, with at least one place at the relay in it (without: `field`). `none`: it is over, or another device has answered', { conv, call: callId, sdp: text(100_000) }),
  callend: op('no to a call that rings, or the end of one that is on. One that is over already is no error. lost: nobody has ended it, the line broke: then the one who called may call again; to stop that, say callend to the new call. When two of your devices have answered, lost ends nothing: the other one may have the call', { conv, call: callId, lost: maybe(bool) }),
  events: op('begins the events for a program of this name: all since what it last said `taken` to. A new name begins now, and hears of the requests that still wait; or with all that is kept, if all is true', { name, all: maybe(bool) }, { event: int() }),
  taken: op('all events up to this one are done with, for the name that this connection gave', { event: int() }),
};
/** The objects that stand in many places. */
export const SHAPES = { person, file, message };
/** The fields that are bytes, wherever they stand: in JSON they are base64url. */
export const BYTES = new Set(['conv', 'mid', 'before', 'after', 'iid', 'data', 'out']);
export const toJson = (o) => JSON.stringify(o, (k, x) => (x instanceof Uint8Array ? b64u(x) : typeof x === 'bigint' ? String(x) : x));
export const fromJson = (s) => { const f = (x, k) => (typeof x === 'string' && BYTES.has(k) ? unb64u(x) : Array.isArray(x) ? x.map((y) => f(y, k)) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([n, y]) => [n, f(y, n)])) : x); const o = f(JSON.parse(s)); if (o?.op === 'accept' && Array.isArray(o.members)) o.members = o.members.map((x) => (typeof x === 'string' ? unb64u(x) : x)); return o; };          // (whom one has seen; in `group` they are addresses)

const DAY = 86400_000, KEEP = 10 * DAY, RATE = 60, EACH = 40, no = (error, message, extra) => { throw Object.assign(new Error(message), { api: error, ...extra }); };
const HOW = { digits: 'digits', code: 'code', lookup: 'directory', card: 'card', group: 'no' }, parse = (s) => { try { return JSON.parse(s) || {}; } catch { return {}; } }, cut = (s, n) => String(s ?? '').slice(0, n).toWellFormed(), well = (x) => (typeof x === 'string' ? x.toWellFormed() : Array.isArray(x) ? x.map(well) : x && typeof x === 'object' && !(x instanceof Uint8Array) ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, well(y)])) : x), bare = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== false && v !== null));
export class Api {
  /** c: the client. load() -> what save(string) stored last, or null; save returns when it is on the disk. picType(bytes): the type of a picture, or ''. */
  /** lets: may a program let people in at all? Not unless whoever starts the service has said so. strangers: also those whose address the directory does not confirm. */
  constructor(c, { load, save, picType, now = Date.now, log = () => {}, lets = false, strangers = false }) {
    this.lets = lets || strangers; this.strangers = strangers; c.diskFirst = true; this.tries = new Map();
    Object.assign(this, { c, store: save, picType, now, log, live: new Map(), times: [], later: [], lines: new Map() }); const e = parse(load('events') || 'null'), p = parse(load('programs') || 'null'), o = parse(load('once') || 'null');
    this.e = { ...(e.v === 1 ? e : { v: 1, n: 0, low: 0, log: [] }), names: p, once: o }; this.saved = this.e.n; this.keys = new Map(e.v === 1 ? e.keys : []); this.first = e.v !== 1;
  }
  person(i) { const c = this.c, k = c.cardOf(i), how = this.how(i); return { iid: unb64u(i), ...(k ? { address: k.name, name: k.display || k.name } : {}), known: how }; }
  how(i) { return i === this.c.outer.iid ? 'me' : HOW[this.c.S.self['contact/' + i]?.v.how] || 'no'; }
  conv(b) { const cid = b64u(b), x = this.c.list().find((y) => y.cid === cid); return x || no('none', 'no such conversation'); }
  message(x, m) {
    const f = m.kind === 'file' ? parse(m.body) : null, mine = m.from === this.c.outer.iid;
    return { mid: this.idOf(m.mid), from: this.person(m.from), time: Math.round(m.shown), kind: { in: 'in', next: 'members', named: 'title', leave: 'left' }[m.kind] || m.kind, ...(m.kind === 'text' ? { text: m.body } : {}), ...(m.kind === 'named' ? { title: m.body } : {}), ...(m.kind === 'in' ? { who: JSON.parse(m.body).map((i) => this.person(i)) } : {}),
      ...(f ? { file: { name: cut(f.name, 120), type: cut(f.type, 80), size: Number.isSafeInteger(f.size) && f.size >= 0 ? f.size : 0 } } : {}), ...(mine && (m.kind === 'text' || m.kind === 'file') ? { sent: m.unsent ? 0 : this.c.sent(x.cid, m) } : {}), ...bare({ unsent: !!m.unsent, late: !!m.late, old: !!m.old }) };
  }
  /** A line that the app made itself has a name of its own, and no bytes: its hash stands for it. */
  idOf(m) { return /^[\w-]{43}$/.test(m) ? unb64u(m) : M.lineId(m); }

  // ---------- events ----------
  /** dir: only what the directory says, also when a contact has that address with another key. */
  async confirmed(i, dir = false) { if (this.c.asked?.get(i) !== 'yes') this.c.asked?.delete(i); const k = this.c.cardOf(i); if (k && !dir && this.c.contacts().some((y) => y.iid !== i && y.name === k.name)) return 'twin'; if (this.how(i) === 'me') return 'yes'; let t; try { return (await Promise.race([this.c.askAbout(i), new Promise((ok) => { t = setTimeout(ok, 5000); })])) || 'silent'; } catch { return 'silent'; } finally { clearTimeout(t); } }
  /** What has happened that is not in the log yet. The log has only names: a text lies in the chat's own store, and goes from there after ten days. */
  *news() {
    const c = this.c, me = c.outer.iid; for (const x of this.e.log) if (x[2] === 'call' && !this.keys.has('callend/' + x[4]) && !c.canCall(x[3])) yield ['callend/' + x[4], 'callend', x[3], x[4]];          // (blocked: then the conversation is not in the list, and the program must close its line all the same)
    for (const x of c.list().reverse()) {
      if (x.request) { yield [x.wider ? 'wider/' + x.cid : 'request/' + x.cid, 'request', x.cid, '']; continue; }
      for (const m of x.msgs) if (m.kind === 'about' || this.now() - m.shown > KEEP + 2 * DAY) continue; else if (m.from !== me) yield ['m/' + m.mid, 'message', x.cid, m.mid]; else if (m.kind === 'text' || m.kind === 'file') { if (m.was) yield ['moved/' + m.mid, 'moved', x.cid, m.mid]; if (m.unsent) yield ['u/' + m.mid, 'unsent', x.cid, m.mid]; else if (c.sent(x.cid, m) === 2) yield ['s/' + m.mid, 'sent', x.cid, m.mid]; }
      const r = x.group ? null : c.callIn(x.cid); if (!x.group) for (const k of c.view(c.S.convs[x.cid]).calls.values()) if (this.keys.has('call/' + k.id)) { yield ['call/' + k.id, 'call', x.cid, k.id]; if (k.over || (r && r.id !== k.id)) yield ['callend/' + k.id, 'callend', x.cid, k.id]; } if (r && !r.mine && !r.on && c.callRelay(r)) yield ['call/' + r.id, 'call', x.cid, r.id];
      const w = !x.group && x.ready && !x.out ? c.checkWaiting(x.cid) : null; if (w) yield ['asked/' + w.run, 'check', x.cid, w.m.from]; for (const [id, by] of c.missing(x.cid)) yield ['lost/' + id, 'missing', x.cid, by];
    }
    for (const [run, how, who] of c.checked()) yield [`check/${run}`, how === 'yes' ? 'checked' : 'mismatch', '', who]; for (const a of c.alarms) yield [`alarm/${Math.floor(a.at / DAY)}/${a.text}`, 'alarm', '', a.text];          // (the same alarm once a day: after a start it comes again)
  }
  /** Looks, stores, tells: one at a time. What is told is on the disk before. */
  look() { this.again = true; return this.busy ||= (async () => { try { while (this.again) { this.again = false; await this.look1(); } } finally { this.busy = null; } })(); }
  async look1() {
    if (!this.c.me || this.c.gone) return; const from = performance.now(), e = this.e, seen = new Set(), l = []; for (const [key, ...x] of this.news()) { seen.add(key); if (!this.keys.has(key)) l.push([key, x]); }
    const t = this.now(), sd = this.c.srvDay(), sure = sd === null ? 0 : Math.min(t, (sd + 1) * DAY), k0 = e.log.findIndex((x) => sure - x[1] <= KEEP), old = k0 < 0 ? e.log.length : k0; this.asked(); l.push(...this.later.splice(0)); if (!l.length && !old && !this.first && !this.unsaved) return void (this.took = performance.now() - from);          // (by the servers' day too: a clock that runs ahead for a moment must not empty the log; and only from its front: one that ran behind has left a stamp in the middle)
    await Promise.all(l.filter(([, x]) => x[0] === 'request' && !x[2]).map(async ([, x], i) => { const y = this.c.S.convs[x[1]]; x[2] = i < 20 && y ? await this.confirmed(y.creator) : 'silent'; if (x[2] === 'silent') { this.asks1 = 2500; this.askNext = 0; } }));
    if (l.length) await this.c.save();          // the message first, then its number: else a number could stand for nothing after a crash
    this.unsaved = true; const day = Math.floor(t / DAY); for (const [key, x] of l) { if (!this.first || x[0] === 'request') e.log.push([++e.n, t, ...x]); } if (old) e.low = e.log.splice(0, old).at(-1)[0];
    for (const k of seen) this.keys.set(k, day); for (const [k, d] of this.keys) if (sure / DAY - d > 13) this.keys.delete(k);          // not seen for so long: deleted here and at the servers. (Sooner would be wrong: somebody who is blocked and let in again is not news.)
    this.first = false; for (const [k, v] of Object.entries(e.once)) if (sure - v.t > KEEP) delete e.once[k]; const n = e.n; await this.save(); this.unsaved = false; this.saved = n; this.took = performance.now() - from; for (const s of this.live.values()) this.tell(s);
  }
  /** The directory was silent when a program said yes: the request is told once more when it answers. Each time later than the last: a program that says yes to whatever comes must not go round and round. */
  retell(cid, how = 'silent') { if (this.e.log.findLast((x) => x[2] === 'request' && x[3] === cid)?.[4] === how) return; const n = this.tries.get(cid) || 0; this.tries.set(cid, n + 1); this.later.push(['', ['request', cid, how]]); this.asks1 = Math.min(300_000, 2500 * 2 ** n); this.askNext = performance.now() + this.asks1; clearTimeout(this.askT); this.askT = setTimeout(() => this.soon(0), this.asks1 + 50); this.soon(0); }
  /** Who asked while the directory was silent (or in a crowd) is told once more when it answers: a program that lets in those who are confirmed would else pass them by for ever. */
  asked() {          // (beside the look, which waits for nobody here)
    const last = new Map(), c = this.c, t = performance.now(); if (this.asking || t < (this.askNext ||= 0)) return; for (const x of this.e.log) if (x[2] === 'request') last.set(x[3], x[4]); const l = [...last].filter(([, how]) => how === 'silent').map(([cid]) => cid); if (!l.length) return;
    this.asks1 ||= 2500; const at = new Map(c.list().map((x) => [x.cid, x])), wait = l.filter((cid) => at.get(cid)?.request).sort(() => Math.random() - 0.5).slice(0, 20); if (!wait.length) { this.askNext = t + 5000; return; } this.asking = Promise.all(wait.map(async (cid) => { const how = await this.confirmed(at.get(cid).creator); if (how === 'silent') return 0; this.later.push(['', ['request', cid, how]]); return 1; })).then((r) => { this.asks1 = r.includes(1) ? 2500 : Math.min(this.asks1 * 2, 300_000); this.askNext = performance.now() + this.asks1; clearTimeout(this.askT); this.askT = setTimeout(() => this.soon(0), this.asks1 + 50); if (r.includes(1)) this.soon(0); }).catch((e) => this.log(e)).finally(() => { this.asking = null; });
  }
  /** Three files: the log, which can be long; how far each program is, which is short and changes often; and the numbers that were given with `once`. */
  save() { const { v, n, low, log } = this.e; return this.store(JSON.stringify({ v, n, low, log, keys: [...this.keys] }), 'events'); }
  mark(k = 'once') { return this.marks = (this.marks || Promise.resolve()).catch(() => {}).then(() => this.store(JSON.stringify(this.e[k]), k === 'once' ? k : 'programs')).catch((e) => { this.log(e); no('disk', 'it could not be stored on this machine: say it again'); }); }
  /** Soon, and not more often than the work allows: with a hundred thousand messages a look takes half a second. */
  soon(ms = 50) { this.soonT ||= setTimeout(() => { this.soonT = null; this.look().catch((e) => this.log(e)); }, Math.max(ms, 5 * (this.took || 0))); }
  /** One event as it is told; null when what it was about is gone. */
  event([event, , kind, cid, x], at) {
    const y = cid && at(cid); if (cid && !y && kind !== 'callend') return null; const o = { event, ...(cid ? { conv: unb64u(cid) } : {}) };
    if (kind === 'moved') { const m = at(cid, x); return m?.was ? { ...o, kind, mid: unb64u(x), was: m.was.map(unb64u) } : null; } if (kind === 'check') return y.group ? null : { ...o, kind, from: this.person(x) };
    if (kind === 'request') return y.request ? { ...o, kind, from: this.person(y.creator), confirmed: x, group: y.group, members: y.members.map((i) => this.person(i)), ...(y.title ? { title: y.title } : {}), ...(y.wider ? { wider: true } : {}) } : null;
    if (kind === 'callend') return { ...o, kind, call: x, ...bare({ lost: this.c.callOver(cid, x) === 'lost' }) }; if (kind === 'call') return this.ringing(y, o, x);
    if (['missing', 'checked', 'mismatch'].includes(kind)) return { ...o, kind, from: this.person(x) }; if (kind === 'alarm') return { ...o, kind, text: x };
    const m = at(cid, x); return m ? { ...o, ...this.message(y, m), ...(kind === 'message' ? {} : { kind }), ...(y.group ? { group: true } : {}) } : null;
  }
  /** A call that rings now, ready for a browser; null when it does not any more: nobody is to answer a call of yesterday. till is by this machine's own clock. */
  ringing(y, o, id) {
    const c = this.c, k = c.callIn(y.cid), r = k?.id === id && !k.mine && !k.on ? c.callRelay(k) : null; if (!r) return null; const [{ urls, username, credential }] = relayOf(r.at, r).iceServers;
    return { ...o, kind: 'call', call: id, from: this.person(k.by), till: Math.round(k.offer.till + (c.ahead || 0)), relay: { urls, user: username, word: credential }, sdp: full(k.offer.w, 'offer', k.offer.w.o) };
  }
  /** All that this program has not been told, as fast as it reads: the rest waits in the log. */
  tell(s) {
    if (s.told < this.e.low) { s.told = this.e.low; if (s.told > s.from || this.askLost(s)) s.write({ event: s.told, kind: 'gap' }); }
    let convs = null, wait = null; const msgs = new Map(), at = (cid, mid) => { convs ||= new Map(this.c.list().map((x) => [x.cid, x])); const x = convs.get(cid); if (!mid || !x) return x; if (!msgs.has(cid)) msgs.set(cid, new Map(x.msgs.map((m) => [m.mid, m]))); return msgs.get(cid).get(mid); };
    for (const x of this.e.log) {
      if (x[0] <= s.told) continue; if (x[0] > this.saved || s.full()) return; s.told = x[0]; if (x[0] > s.from ? x[5] : (wait ||= this.asking1()).get(x[3]) !== x[0]) continue;
      try { const o = this.event(x, at); if (o) s.write(o); } catch (e) { this.log(e); s.write({ event: x[0], kind: 'alarm', text: 'something came that cannot be told to a program' }); }
    }
  }

  // ---------- one connection ----------
  /** write(bytes), full(): too much is on its way already, end(). -> { got(object), drain(), close() } */
  open({ write, full, end }) {
    const s = { name: null, told: 0, from: 0, full, end, write: (o) => write(encode(well(o), FORM)) }; let line = Promise.resolve(), waiting = 0, shut = false;
    return { got: (o) => { if (++waiting > 1000) return end(); line = line.then(async () => { if (!shut) await this.one(s, o); }).catch(() => end()).finally(() => { waiting--; }); }, drain: () => { if (s.name) this.tell(s); }, close: () => { shut = true; if (this.live.get(s.name) === s) this.live.delete(s.name); } };
  }
  async one(s, o) {
    const id = Number.isSafeInteger(o.id) && o.id >= 0 ? o.id : 0; let a, then; try {
      const f = Object.hasOwn(API, String(o.op)) ? API[o.op] : no('op', 'unknown operation'), w = f.q(o); if (w) no('field', 'the request' + w); [a = {}, then] = await this['do_' + o.op](o, s) || []; a = { id, ...a };
    } catch (e) { a = { id, error: e.api || (typeof e.code === 'string' && /^[a-z0-9]{1,20}$/.test(e.code) ? e.code : 'not'), message: String(e.message).slice(0, 500), ...(e.left !== undefined ? { left: Math.ceil(e.left) } : {}), ...(e.confirmed ? { confirmed: e.confirmed } : {}) }; }
    try { s.write(a); } catch { s.write({ id, error: 'large', message: 'the answer is too large' }); } then?.();
  }
  /** Settled on the disk: what is answered with yes survives a crash. */
  async kept(a = {}) { try { await this.c.save(); } catch (e) { this.log(e); no('disk', 'it is done here, but could not be stored: nothing leaves before it is. It is tried again'); } this.soon(0); return [a]; }
  do_me() { const c = this.c; return [{ me: this.person(c.outer.iid), code: M.code(c.me.iid) }]; }
  do_status() { const c = this.c; return [{ address: c.dir || 'silent', servers: c.outer.servers.map((url) => ({ url, up: c.status.get(url) === 'up' })) }]; }
  do_conversations({ after }, s) {          // (the parts in the order of the first one: a chat that gets a message meanwhile would jump over the rest, or bring the end back to the beginning)
    let l = this.c.list(); if (after && s.order) { const at = new Map(l.map((x) => [x.cid, x])); l = s.order.map((k) => at.get(k) || (k === b64u(after) ? { cid: k } : null)).filter(Boolean); } else s.order = l.map((x) => x.cid); const i = after ? l.findIndex((x) => x.cid === b64u(after)) + 1 : 0; if (after && !i) no('none', 'no such conversation'); let n = 0, j = i; while (j < l.length && (n += 12 + 5 * l[j].members.length) < 15_000) j++; return [{ ...(j < l.length ? { more: true } : {}), conversations: l.slice(i, j).map((x) => ({ conv: unb64u(x.cid), ...(x.title ? { title: x.title } : {}), ...(x.about && !x.request ? { about: x.about } : {}), group: x.group, creator: this.person(x.creator), members: x.members.map((i) => this.person(i)), request: !!x.request, open: !!x.ready && !x.request && !x.out, out: !!x.out, last: Math.round(x.last), unread: x.unread })) }];
  }
  do_messages({ conv, before, count = 50 }) { const x = this.conv(conv); if (x.request) no('request', 'they wait for your answer first: accept or decline'); let l = x.msgs.filter((m) => m.kind !== 'about'); if (before) { const b = b64u(before), i = l.findIndex((m) => b64u(this.idOf(m.mid)) === b); if (i < 0) no('none', 'no such message'); l = l.slice(0, i); } return [{ messages: l.slice(-count).map((m) => this.message(x, m)) }]; }
  do_contacts() { const c = this.c; return [{ contacts: c.contacts().map((k) => this.person(k.iid)), blocked: c.shut().map((i) => this.person(i)) }]; }
  async do_about({ iid }) { const i = b64u(iid); if (!this.c.cardOf(i)) no('none', 'nobody that is known here'); return [{ person: this.person(i), confirmed: await this.confirmed(i) }]; }
  async do_devices() { const c = this.c; await Promise.all(c.outer.servers.map((u) => c.tend(u).catch(() => {}))); return [{ devices: c.devices().map((d) => ({ dev: d.id, label: d.label, mine: !!d.mine, blocked: !!d.blocked })) }]; }
  /** Two programs that answer each other would go on for ever. */
  slow() { const t = this.now(); this.times = this.times.filter((x) => t - x.t < 60_000 && x.t <= t); if (this.times.length >= RATE) no('slow', `at most ${RATE} messages a minute`, { left: 60_000 - (t - this.times[0].t) }); const x = { t }; this.times.push(x); return x; }
  /** And one who talks without end must not use up what the others need. */
  each(x, cid) { const l = this.times.filter((y) => y.cid === cid); if (l.length >= EACH) { this.times = this.times.filter((y) => y !== x); no('slow', `at most ${EACH} messages a minute in one conversation`, { left: Math.max(0, 60_000 - (this.now() - l[0].t)) }); } x.cid = cid; }
  place({ conv, to }) { return conv ? b64u(conv) : 'to ' + String(to).toLowerCase(); }
  async target({ conv, to, answers }) {
    const c = this.c; if (!conv === !to) no('field', 'the request needs conv or to, and not both'); if (conv) { const x = this.conv(conv); if (x.request) no('request', x.group ? 'they wait for your answer first: accept or decline' : this.whoAsks(this.c.nameOf(x.creator))); if (x.out) no('out', 'you are no longer in this conversation'); if (!x.ready) no('wait', 'this conversation has not arrived yet'); return x.cid; }
    const k = c.byName(to), card = k ? null : await this.find(to), id = k ? k.iid : b64u(card.iid), x = c.list().find((y) => !y.group && y.others[0] === id && !y.out); if (k) await this.proven(id, to); if (x?.request) no('request', this.whoAsks(to)); if (!k && this.asks(id)) no('request', this.whoAsks(to)); if (!x && answers !== undefined) no('none', 'no such text or file in this conversation to answer'); if (x) this.fits(x.cid, answers); if (!k) c.addContact(card, 'lookup');          // (in this order: a contact's request is open at once, without a word)
    if (x && !x.ready) no('wait', 'this conversation has not arrived yet'); return x ? x.cid : c.newConv([id]);
  }
  /** The same number again: the same answer. What was begun is stored first, so that a crash between the two cannot send it twice: then it is looked for among my own. If it is not there, nothing was sent, and it may be worded otherwise now (a language model does not say the same twice). */
  only(once, what, send) {
    if (once === undefined) return send(); const k = once, p = (this.lines.get(k) || Promise.resolve()).catch(() => {}).then(() => this.only1(once, what, send)); this.lines.set(k, p); const end = () => { if (this.lines.get(k) === p) this.lines.delete(k); }; p.then(end, end); return p;          // two connections may ask at once
  }
  async only1(once, what, send) {
    const e = this.e, c = this.c, h = b64u(M.lineId(what)), k = '=' + once, was = e.once[k]; if (was) {
      const same = () => { if (was.h !== h) no('once', 'something else was sent with this number'); }; const l = c.S.convs[was.cid]?.msgs || {}; if (was.mid && !l[was.mid]) was.mid = Object.keys(l).find((i) => l[i].was?.includes(was.mid)) || was.mid; const went = !was.mid || !l[was.mid]?.unsent, others = new Set(Object.values(e.once).filter((v) => v !== was && v.mid).map((v) => v.mid));          // (what was `unsent` has gone to nobody: the number is free)
      if (was.mid && went) { same(); return { conv: unb64u(was.cid), mid: unb64u(was.mid) }; }          // (it can have a new number: carry() in the client)
      if (was.cid && !was.mid) { const m = Object.entries(c.S.convs[was.cid]?.msgs || {}).find(([id, m]) => m.from === c.outer.iid && !m.unsent && ![id, ...(m.was || [])].some((i) => was.had.includes(i) || others.has(i)) && b64u(M.lineId(m.kind === 'text' ? m.body : parse(m.body).name + ' ' + parse(m.body).size)) === was.b); if (m) { same(); await this.kept(); was.mid = m[0]; delete was.had; await this.mark(); return { conv: unb64u(was.cid), mid: unb64u(m[0]) }; } }
    }
    return send(async (cid, b) => { e.once[k] = { t: this.now(), h, cid, b: b64u(M.lineId(b)), had: Object.entries(c.S.convs[cid].msgs).filter(([, m]) => m.from === c.outer.iid).map(([id]) => id) }; await this.mark(); }, async (cid, mid) => { const x = e.once[k]; x.mid = mid; delete x.had; await this.mark(); });
  }
  /** What answers something goes only where that was written, and only while nobody is there who could not read it. */
  fits(cid, n) {
    if (n === undefined) return; const x = this.e.log.find((y) => y[0] === n && y[2] === 'message' && y[3] === cid), c = this.c.S.convs[cid], m = x && c.msgs[x[4]]; if (!m || (m.kind !== 'text' && m.kind !== 'file')) no('none', 'no such text or file in this conversation to answer');
    const then = c.gens.find((g) => g.key === m.g)?.head.members || [], now = this.c.current(c)?.head.members || []; if (now.some((i) => !then.includes(i))) no('more', 'somebody has come into the conversation who could not read what you answer');
  }
  /** And if it has to wait, and somebody comes in meanwhile, it does not go along to them: it is `unsent`. */
  stay(cid, mid, { answers }) { if (answers !== undefined) this.c.S.convs[cid].msgs[mid].only = 1; }
  async do_send(o) {
    const { text, once } = o; if (!text.trim()) no('field', 'the text is empty'); if (text.length > 20_000) no('field', 'at most 20,000 characters');
    return [await this.only(once, `text ${this.place(o)} ${text}`, async (begun, done) => { const x = this.slow(), cid = await this.target(o); this.each(x, cid); this.fits(cid, o.answers); await begun?.(cid, text); const mid = this.c.send(cid, 'text', text); this.stay(cid, mid, o); await this.kept(); await done?.(cid, mid); return { conv: unb64u(cid), mid: unb64u(mid) }; })];
  }
  async do_file(o) {
    if (!o.place && saysPlace(o.data)) no('place', 'this picture or film says where it was taken, and nothing has gone. It goes only when somebody says that it may (`place`)'); const { name, data, once } = o, n = cut(name, 120); return [await this.only(once, `file ${this.place(o)} ${name} ${b64u(M.lineId(b64u(data)))}`, async (begun, done) => { const x = this.slow(), cid = await this.target(o); this.each(x, cid); this.fits(cid, o.answers); await begun?.(cid, n + ' ' + data.length); const mid = await this.c.sendFile(cid, n, this.picType(data), data, undefined, () => this.fits(cid, o.answers)); this.stay(cid, mid, o); await this.kept(); await done?.(cid, mid); return { conv: unb64u(cid), mid: unb64u(mid) }; })];
  }
  async do_get({ conv, mid }) { const x = this.conv(conv), m = x.msgs.find((y) => y.mid === b64u(mid) && y.kind === 'file'); if (!m || x.request) no('none', 'no such file'); const f = parse(m.body); return [{ name: cut(f.name, 120), type: cut(f.type, 80), data: new Uint8Array(await this.c.fetchFile(x.cid, m)) }]; }
  do_read({ conv }) { const x = this.conv(conv); if (!x.request) this.c.markRead(x.cid); return this.kept(); }
  async do_add({ address, newkey }) { const c = this.c, card = await this.find(address); if (!this.lets && this.asks(b64u(card.iid))) no('off', this.whoAsks(address)); const id = c.addContact(card, 'lookup', !!newkey); return this.kept({ person: this.person(id) }); }
  async do_accept({ conv, newkey, members }) { const c = this.c, x = this.conv(conv); if (!x.request) no('none', 'nobody asks here'); if (!this.lets) no('off', 'programs may not say yes here: a person does it, with `artichat accept N` or in the app, or starts the service with --accept'); let how = await this.confirmed(x.creator); if (how === 'twin' && newkey) how = (await this.confirmed(x.creator, true)); if (how === 'silent') this.retell(x.cid); if (!['yes', 'twin'].includes(how) && !this.strangers) no('unconfirmed', 'the directory does not confirm their address, and this service was started without --strangers', { confirmed: how }); if (!c.list().find((y) => y.cid === x.cid)?.request) no('none', 'it has been answered meanwhile'); if (x.wider && !members) no('more', 'they asked as one person, but it is a group: say in members whom you have seen'); c.accept(x.cid, true, !!newkey, members?.map(b64u) || x.members); await this.kept(); for (let i = 0; i < 100 && !this.conv(conv).ready; i++) await new Promise((r) => setTimeout(r, 100)); const y = this.conv(conv); return [{ open: !!y.ready && !y.request, ...(y.wider ? { members: y.members.map((i) => this.person(i)) } : {}) }]; }
  do_decline({ conv }) { const x = this.conv(conv); if (!x.request) no('none', 'nobody asks here'); this.c.accept(x.cid, false); return this.kept(); }
  do_shut({ iid }) { const i = b64u(iid); if (i === this.c.outer.iid || !this.c.cardOf(i)) no('none', 'nobody that is known here'); this.c.shun(i, true); return this.kept(); }
  do_open({ iid }) { const i = b64u(iid); if (!this.c.isShut(i)) no('none', 'that person is not blocked'); this.c.shun(i, false); return this.kept(); }
  async ids(l) { const c = this.c, r = []; for (const w of l) { const k = c.byName(w), card = k ? null : await this.find(w), id = k ? k.iid : b64u(card.iid); if (k) await this.proven(k.iid, w); if (!k && this.asks(id)) no('request', this.whoAsks(w)); r.push([id, card]); } for (const [id, card] of r) if (card && this.asks(id)) no('request', this.whoAsks('one of them')); return r.map(([id, card]) => (card ? c.addContact(card, 'lookup') : id)); }
  /** An address that somebody only says is theirs is no way to reach them: who writes to an address means the one whom the directory leads to. (By `conv` one answers whoever is there.) */
  async proven(i, w) {
    if (this.how(i) !== 'no') return; let x = ''; try { x = b64u((await this.find(w)).iid); } catch (e) { if (e.code !== 'none') throw e; }          // (asked anew each time: a yes from last week says nothing)
    if (x !== i) no('other', `${w} is what this contact says; the card directory ${x ? 'leads the address to somebody else' : 'does not know the address'}. Write to them by conv, or ask them by another channel`);
  }
  async find(w) { try { return (await this.c.lookup(w)).card; } catch (e) { if (!e.code && /does not answer/.test(e.message)) e.code = 'net'; throw e; } }
  whoAsks(w) { return this.lets ? `${w} waits for your answer first: accept or decline` : `${w} has asked to talk, and has no yes from a person: a person lets them in with "artichat add ${w}", or the service is started with --accept`; }
  /** Has somebody who is no contact begun something that waits for my answer, shown or not? To make them a contact would be a yes. */
  asks(i) { const c = this.c, s = c.S.self; return !s['contact/' + i] && Object.values(c.S.convs).some((x) => x.creator === i && (c.asksFirst(x) || (!this.lets && !s['accept/' + x.cid]?.v.yes))); }          // (without --accept a no is no way in either: whoever asked, and has got no yes from a person, is for a person)
  async do_group({ title, members }) { if (!title.trim() || !members.length) no('field', 'a group needs a title and members'); this.slow(); return this.kept({ conv: unb64u(this.c.newConv(await this.ids(members), title)) }); }
  async do_change({ conv, add = [], out = [], title, about }) { const g = this.conv(conv); if (!g.group || g.creator !== this.c.outer.iid) no('not', 'only the one who started a group can change it'); this.slow(); const cid = b64u(conv), more = await this.ids(add), x = this.conv(conv), less = out.map(b64u); if (add.length || out.length || title !== undefined || about === undefined) await this.c.setMembers(cid, [...new Set([...x.members, ...more])].filter((i) => !less.includes(i)), title, x.members, about); else this.c.setAbout(cid, about); return this.kept(); }
  do_leave({ conv }) { const x = this.conv(conv); if (!x.group || x.creator === this.c.outer.iid || x.out) no('not', 'only a group that somebody else has started can be left'); this.c.send(x.cid, 'leave', ''); return this.kept(); }
  do_check({ conv }) { const c = this.c, x = this.conv(conv); if (x.group || x.request || !x.ready || x.out) no('not', 'a check is between two people, in an open conversation'); if (c.checkWaiting(x.cid)) no('wait', 'their check waits for your digits already'); return this.kept({ digits: c.checkStart(x.cid) }); }
  do_digits({ conv, digits }) { const x = this.conv(conv); if (!this.c.checkWaiting(x.cid)) no('none', 'no check is waiting'); this.c.checkAnswer(x.cid, digits); return this.kept(); }
  do_callanswer({ conv, call, sdp }) { const c = this.c, x = this.conv(conv), k = c.callIn(x.cid), w = small(sdp); if (k?.id !== call || k.mine || k.on) no('none', 'this call does not ring any more'); if (!callOk({ id: call, is: 'answer', w })) no('field', 'the sdp has no sound in Opus, or no place at the relay'); c.callAnswer(x.cid, call, w); return this.kept(); }
  do_callend({ conv, call, lost }) { const c = this.c, x = this.conv(conv); const k = c.view(c.S.convs[x.cid]).calls.get(call); if (!k) no('none', 'no such call'); if (!lost || k.answers < 2) c.callEnd(x.cid, call, !!lost); return this.kept(); }
  async do_events({ name, all }, s) {
    if (s.name) no('not', 'this connection has its events already'); await this.look().catch((x) => { this.log(x); no('disk', 'the events could not be stored on this machine: say it again'); }); const e = this.e, k = '=' + name, p = '+' + name; if (e.names[k] === undefined) {
      const l = Object.keys(e.names).filter((y) => y[0] === '='); if (l.length >= 100) { const at = (y) => e.names['+' + y.slice(1)] ?? e.names[y], x = l.filter((y) => !this.live.has(y.slice(1))).sort((a, b) => at(a) - at(b))[0]; if (!x) no('not', 'at most 100 programs at once'); delete e.names[x]; delete e.names['+' + x.slice(1)]; }
      if (!all) await this.olds1();
      const wait = all ? [] : [...this.asking1().values()]; e.names[k] = all ? e.low : Math.min(e.n, ...wait.map((n) => n - 1)); if (wait.length) e.names[p] = e.n; await this.mark('names').catch((x) => { delete e.names[k]; delete e.names[p]; throw x; });          // a new name begins now, and with the requests that wait still: up to the number under '+' it hears only those
    }
    const was = this.live.get(name); if (was) { was.write({ event: was.told, kind: 'replaced' }); was.end(); } this.live.set(name, s); s.name = name; s.told = e.names[k]; s.from = e.names[p] || 0; return [{ event: s.told }, () => this.tell(s)];          // the newest wins: the one before may hang
  }
  /** Who has waited for longer than the log is kept: told anew, once for all who begin at the same time. The mark 1: only to a name that begins after it, for the others have heard it. */
  olds1() { return this.oldT ||= (async () => { const told = this.asking1(), old = this.c.list().filter((x) => x.request && !told.has(x.cid)); if (!old.length) return; for (const x of old) this.later.push(['', ['request', x.cid, '', 1]]); await this.look(); })().finally(() => { this.oldT = null; }); }
  /** Does somebody wait of whom this program will not hear from the log? */
  askLost(s) { const l = new Set(this.e.log.filter((x) => x[2] === 'request' && (x[0] <= s.from || !x[5])).map((x) => x[3])); return this.c.list().some((x) => x.request && !l.has(x.cid)); }
  /** Who waits for an answer -> the event that told of it last. */
  asking1() { const l = new Map(this.c.list().filter((x) => x.request).map((x) => [x.cid, 0])); for (const x of this.e.log) if (x[2] === 'request' && l.has(x[3])) l.set(x[3], x[0]); for (const [cid, n] of l) if (!n) l.delete(cid); return l; }
  async do_taken({ event }, s) { if (!s.name) no('not', 'say events first'); if (event > s.told) no('field', 'that event has not been told'); const e = this.e, k = '=' + s.name, p = '+' + s.name, was = e.names[k], old = e.names[p]; if (event > was) { e.names[k] = event; if (event >= old) delete e.names[p]; await this.mark('names').catch((x) => { if (e.names[k] === event) { e.names[k] = was; if (old !== undefined) e.names[p] = old; } throw x; }); } }
}
