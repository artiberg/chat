// The client's core (SPEC 3 to 9), without a page: used by src/app.mjs and by the tests. Everything outside comes in: net(url, op, body, {signal}), store {get, set, clear}, now().
import { nameKey, labelOf } from './names.mjs'; import { encode } from './binson.mjs'; import { up } from './edge.mjs'; import { NAME } from './brand/name.mjs';
import * as P from './prims.mjs';
import * as M from './proto.mjs';
import * as C from './cpace.mjs';
import { callNow, callsOf, callOk, notTaken, RINGS } from './calls.mjs';
import { p256 } from '@noble/curves/nist.js';
const { b64u, unb64u, H, lp, kdf, eq, hex, u64 } = P;
const te = (s) => new TextEncoder().encode(s), J = JSON.stringify, parse = (s) => { try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : {}; } catch { return {}; } }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const digits = (n) => { let s = ''; while (s.length < n) { const x = P.randomBytes(1)[0]; if (x < 250) s += x % 10; } return s; };
// lets the page, or other work, run in between (a timer would be slowed down in a hidden tab)
const breathe = typeof setImmediate === 'function' ? () => new Promise((ok) => setImmediate(ok)) : () => new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); });
const bh = (blob) => b64u(H('blob', blob));
/** What the app calls a generation: the conversation, its number, its key. */
const genKey = (cid, g, G) => cid.slice(0, 16) + '/' + g + '/' + b64u(H('gen', G)).slice(0, 16);
const TOP = 2 ** 52, LOCKED = 'This can not be changed any more: somebody who has your key has locked it. Make a new identity, and tell those you write to.';
const RANK = { group: 0, card: 1, lookup: 2, code: 3, digits: 4 };
const MANY = 20;          // chats that one contact begins in ten days and I do not answer: after that each new one asks first
export class Blocked extends Error { constructor() { super('This device has been blocked by another of your devices. What it had stored is erased.'); this.blocked = true; } }

const twin = (name) => Object.assign(new Error(`${name} has another key than before. Either they have made a new identity, or somebody pretends to be them. Ask them first, on another channel.`), { code: 'twin' });
const cut = (title) => [...String(title)].slice(0, 80).join('');
/** What a group is for, in the words of the one who started it: one short text on one line. What is no text is none: a list is never refused for it. */
export const ABOUT = 200; const cutAbout = (s) => (typeof s === 'string' ? [...s.slice(0, 20 * ABOUT).replace(/\s+/g, ' ').trim()].slice(0, ABOUT).join('').trim() : '');
/** The server refuses just this, whatever it is: it is laid aside, and what comes after it goes on. field: it does not fit the table of operations. refused: a word that says.mjs does not know. */
const refused = (e) => ['bad', 'field', 'broken', 'refused'].includes(e.code);
/** A server's own words are not passed on in what I tell the person. */
const why = (e) => ({ net: 'no answer', none: 'it does not know them', full: 'no room there now' })[e.code] || 'it refused';
const SLOW = 3000, ENOUGH = 15_000, DAY = 86400_000, xor = (a, b) => a.map((v, i) => v ^ b[i]), eachShare = (d, f) => Object.fromEntries(Object.entries(d).map(([u, x]) => [u, { ...(x.now ? { now: f(x.now) } : {}), ...(x.next ? { next: f(x.next) } : {}) }]));
const STORE = 2;          // the form of what a device keeps
/** Lines about the list of a group: who came in, a new name, that the members changed. They are no messages, and nobody needs a sign for them. (They also come and go differently on two devices.) */
/** Two answers to a conversation with one and the same time: the no wins. wrote() writes its yes just after the yes that it stands for, and so does a no from a device whose clock is behind. null: not that. */
const NOTE = 200;          // letters in the note on a paper device
const nay = (k, a, b) => (k.startsWith('accept/') && !a.yes !== !b.yes ? !a.yes : null);
const MADE = new Set(['in', 'named', 'next', 'about']);
const said = (m) => m.kind === 'text' || m.kind === 'file', pick = (l) => l[Math.floor(Math.random() * l.length)];
const OWNER = new Set(['add', 'block', 'drop', 'unlock']);          // these carry the identity's signature beside the device's
const answered = new Map();          // how many slots this page has answered for a name and digits: of all clients, for the page makes a new one at each try
export class Client {
  constructor({ net, store, cards = null, now = Date.now, onchange = () => {}, log = () => {}, scryptN = 2 ** 17, copyWait = [5000, 30000], ringWait = [3000, 25000], poll = 25000, tendMs = 300_000 }) {
    Object.assign(this, { net, store, cardsUrl: cards, now, log, N: scryptN, copyWait, ringWait, pollMs: poll, tendMs }); this.relays = new Set(); this.onchange = onchange; this.naps = new Set(); this.srvDays = new Map(); this.heardAt = performance.now(); this.aloneMs = 60_000;
    this.me = null; this.running = false; this.tokens = new Map(); this.status = new Map(); this.aborts = new Map(); this.alarms = []; this.busy = new Map(); this.kicks = new Map(); this.links = null; this.dirty = new Set(); this.gidx = new Map(); this.ver = new Map(); this.views = new Map();
  }
  /** Something changed: in conversation `cid`, or (without it) in the rest. Saved soon; seldom while saving takes long. */
  changed(cid) { this.later(cid); this.onchange(); }
  later(cid, most = 5000) { this.dirty.add(cid || 'inner'); const ms = this.raw?.size ? 20 : Math.min(most, Math.max(200, 10 * (this.saveMs || 0))), due = performance.now() + ms; if (this.saveT && due >= this.saveDue) return; clearTimeout(this.saveT); this.saveDue = due; this.saveT = setTimeout(() => { this.saveT = null; this.save().catch((e) => this.alarm('What has come could not be stored on this device: ' + e.message)); }, ms); }
  /** What is half written in a conversation: kept encrypted with the rest, on this device only. Without TEXT: what is kept. */
  draft(cid, text) { const d = this.S.drafts ||= {}; if (text === undefined || text === (d[cid] || '')) return d[cid] || ''; if (text) d[cid] = text; else delete d[cid]; this.later(undefined, 500); return text; }          // soon, on a slow device too: a page that is loaded again takes with it what is not stored
  /** about: what it is about, so that it can be taken back when that has been put right. */
  alarm(text, about = '') { if (!this.alarms.some((a) => a.text === text)) { this.alarms.push({ text, at: this.now(), about }); this.onchange(); } }

  // ---------- what is stored ----------
  fresh() { return { self: {}, boxes: {}, convs: {}, tickets: [] }; }
  async saveOuter() {
    if (this.gone) return; const o = this.outer; let blob = J(o);
    if (this.pass) blob = J({ ...this.mask(o), salt: b64u(this.pass.salt) });
    await this.store.set('outer', blob);
  }
  /** With a passcode the secrets are masked, without any check value: a wrong passcode gives other secrets, and only a server can tell (SPEC 3). A secret is masked ONCE and keeps that form as long
   *  as it lives, also when a share goes from `next` to `now`: two forms of the same secret would show the right passcode to whoever has both (from a backup), since only that one makes them equal. */
  mask(o) {
    const { key, forms: was } = this.pass, forms = this.pass.forms = new Map();
    const x = (s) => { if (!s) return s; let f = was.get(s); if (!f) { const n = P.randomBytes(16); f = b64u(n) + '.' + b64u(xor(unb64u(s), kdf(key, 'mask 2', n, 32))); } forms.set(s, f); return f; };
    return { ...o, ds: x(o.ds), d: eachShare(o.d, x) };
  }
  /** The other way; the forms are kept, to be written again as they are. */
  unmask(o, key, forms) {
    const { salt, ...rest } = o;
    const x = (f) => { if (!f) return f; const [n, c] = f.split('.'), s = b64u(xor(unb64u(c), kdf(key, 'mask 2', unb64u(n), 32))); forms.set(s, f); return s; };
    return { ...rest, ds: x(o.ds), d: eachShare(o.d, x) };
  }
  /** Stored in parts, all in one go: each conversation with its boxes, and the rest. Only parts that changed. */
  save() { return this.saveQ = (this.saveQ || Promise.resolve()).catch(() => {}).then(() => this.save1()); }
  async save1() {
    if (!this.me || this.gone) return; const t = Date.now(), d = [...this.dirty], raw = [...(this.raw || [])], out = []; this.dirty.clear(); const { convs, boxes, ...rest } = this.S, part = (k, v) => out.push([k, P.encrypt(this.me.local, te(J(v)), te(k))]);
    for (const cid of d) if (cid !== 'inner' && convs[cid]) part('c/' + cid, { c: convs[cid], boxes: Object.fromEntries(convs[cid].gens.flatMap((g) => [g.key, ...(g.head ? [this.cardBox(convs[cid], g).key] : [])]).filter((k) => boxes[k]).map((k) => [k, boxes[k]])) });
    part('inner', { ...rest, boxes: { self: boxes.self, inbox: boxes.inbox } });
    try { await this.store.many(out); } catch (e) { for (const x of d) this.dirty.add(x); if (raw.length && !this.saveT) this.saveT = setTimeout(() => { this.saveT = null; this.save().catch(() => {}); }, 3000); throw e; } this.saveMs = Date.now() - t;
    if (raw.length) { for (const x of raw) this.raw.delete(x); for (const u of this.servers()) this.kick(u); }
  }
  async load() {
    this.S = this.fresh(); const get = async (k) => { const b = await this.store.get(k); if (!b) return null; try { return JSON.parse(new TextDecoder().decode(P.decrypt(this.me.local, b, te(k)))); } catch { this.alarm('A part of the local copy could not be read: it is fetched again from the servers.'); return null; } };
    const s = await get('inner'); if (!s) return; for (const k of ['self', 'inbox']) if (!s.boxes[k]) delete s.boxes[k]; Object.assign(this.S, s);
    for (const k of await this.store.keys('c/')) { const x = await get(k); if (!x || !this.selfKeys('conv/' + k.slice(2) + '/').length) continue; this.S.convs[x.c.cid] = x.c; Object.assign(this.S.boxes, x.boxes); for (const g of x.c.gens) { this.gidx.set(g.key, [x.c, g]); if (g.head) this.cardBox(x.c, g); } }
    for (const p of ['title/', 'about/', 'my/', 'block/', 'conv/']) for (const k of this.selfKeys(p)) { const f = this.fits({ ...this.S.self[k], k }); if (!f) { delete this.S.self[k]; continue; } this.S.self[k].v = f.v; if (p === 'conv/') this.addGen(f.v); }
  }
  async stored() { const t = await this.store.get('outer'); if (!t) return null; const o = JSON.parse(t); return { passcode: !!o.salt, name: o.name }; }
  /** The same one once more changes nothing: another salt would be another form of the same secrets. */
  async setPasscode(code) {
    if (code && this.pass && eq(P.passKey(code, this.pass.salt, this.N), this.pass.key)) return;
    if (code) { const salt = P.randomBytes(16); this.pass = { salt, key: P.passKey(code, salt, this.N), forms: new Map() }; } else this.pass = null; const o = this.outer, was = o.tag;
    if (code || was) { o.tag = b64u(P.randomBytes(16)); o.told = Object.fromEntries(this.mine().map((u) => { const [known, ...rest] = o.told?.[u] || [was || '']; return [u, [known, o.tag, ...rest].slice(0, 8)]; })); } await this.saveOuter();
    if (this.outer.tag) this.tokens.clear(); if (this.running) this.tell();
  }
  /** Every server that knows this device: also those I have left, for they open it as long as they have a half. */
  mine() { return [...new Set([...this.outer.servers, ...Object.keys(this.outer.d), ...(this.S?.self ? [...this.left(), ...this.before()] : [])])]; }
  /** What each server calls this device: `told`, every tag that it may have, the one it is known to have first ('' for none yet), then the rest, the newest first: a server can be set back to an old copy too. A new passcode comes with a new tag, written down here before any server hears of it: an answer can be lost,
   *  and the app shut, at any moment. A server that is down hears it from the open device as soon as it can. When all have, a copy of this device from before opens nothing, with any passcode. */
  tagsAt(url) { return this.outer.told?.[url] || [this.outer.tag || '']; }
  untold() { return this.outer.tag ? this.mine().filter((u) => this.outer.told?.[u]?.[0] !== this.outer.tag) : []; }
  tell() { return Promise.allSettled(this.untold().map((u) => this.tellAt(u))); }
  async tellAt(u) { for (let i = 0; i < 3 && this.outer.tag && this.running && !this.gone && this.untold().includes(u); i++) { await this.busy.get(u)?.catch(() => {}); this.tokens.delete(u); await this.token(u); } }          // one at a time: what is on its way may be the one before
  /** Left before it was done (Back while a server is waited for): it must never write again, or it would lay its identity over the next one. */
  async quit() { if (this.running) return; if (this.making && this.outer) await this.erase(); else this.gone = true; }
  async erase() {
    this.gone = true; this.stop(); clearTimeout(this.saveT); this.me = this.S = this.R = this.ds = this.pass = this.half = null; this.outer = { servers: [], d: {}, iid: '', name: '' }; this.tokens.clear(); await this.saveQ?.catch(() => {}); await this.store.clear(); this.onchange();
  }

  // ---------- requests ----------
  async signedReq(url, op, args, ds = this.ds, iid = this.outer.iid, extra = {}, me = iid === this.outer?.iid ? this.me : null) {
    for (let i = 0; ; i++) {
      const { c } = await this.net(url, 'challenge', {}), a = encode(up(args)), cb = unb64u(c), ib = unb64u(iid), dev = M.devId(ds.publicKey);
      const s = M.sign(ds.secretKey, 'request', lp(url, cb, op, ib, dev, a));
      try { return await this.net(url, op, { iid, dev: b64u(dev), c, args: a, sig: b64u(s), tag: (ds === this.ds && this.tagsAt(url)[0]) || undefined, ...(OWNER.has(op) && me ? { isig: b64u(M.sign(me.IK.secretKey, 'owner', lp(url, cb, op, ib, dev, a))) } : {}), ...(typeof extra === 'function' ? extra(cb) : extra) }); } catch (e) { if (e.code !== 'again' || i > 1) throw e; }
    }
  }
  /** Whose device this key is, at a server that knows it: told only to the one who has the key. */
  async whose(url, ds) {
    for (let i = 0, dev = M.devId(ds.publicKey); ; i++) { const { c } = await this.net(url, 'challenge', {}); try { return (await this.net(url, 'whose', { dev: b64u(dev), c, sig: b64u(M.sign(ds.secretKey, 'whose', lp(url, unb64u(c), dev))) })).iid; } catch (e) { if (e.code !== 'again' || i > 1) throw e; } }
  }
  /** One unlock at one server: a session, and the server's half if it has one. */
  async unlockAt(url, ds = this.ds, iid = this.outer.iid) {
    const E = P.kem.keygen(P.randomBytes(32)), tag = ds === this.ds && this.outer.tag, go = (more) => this.signedReq(url, 'unlock', { E: b64u(E.publicKey), ...(tag ? { tag } : {}) }, ds, iid, more); let r;
    // a new tag that is not confirmed may be on its way still, from a page that was shut a moment ago: then the list is gone through twice. (Not else: each time counts as one more wrong passcode.)
    const l = tag ? this.tagsAt(url) : [''], all = l[0] === tag || l.length < 2 ? l : [...l, ...l]; for (const [i, t] of all.entries()) try { if (i === l.length) await new Promise((y) => setTimeout(y, 400)); r = await go({ tag: t || undefined }); break; } catch (e) { if (e.code !== 'nodevice' || i === all.length - 1) throw e; }
    if (tag && r.tagged && !this.halted && tag === this.outer.tag && this.outer.told?.[url]?.[0] !== tag) { (this.outer.told ||= {})[url] = [tag, ...(this.outer.told[url] || []).filter((x) => x && x !== tag)]; await this.saveOuter(); } if (r.wrong >= 3 && ds === this.ds) this.wrongs = Math.max(this.wrongs || 0, r.wrong);
    return { token: r.token, half: r.half ? M.decryptWith(E, 'half', unb64u(r.half)) : null };
  }
  async token(url) {
    const t = this.tokens.get(url); if (t && (this.outer.d[url]?.now || !this.outer.servers.includes(url))) return t;          // at a home server only with a half there: a session from when I had left it is not enough
    if (this.busy.has(url)) return this.busy.get(url);
    const p = (async () => {
      let r;
      try { r = await this.unlockAt(url); }
      catch (e) {
        if (e.code === 'blocked') { await this.isBlocked(url, e.proof); throw e; }
        if (e.code === 'nodevice' && this.outer.servers.includes(url)) this.alarm(`${url} does not know this device (it may have been set back to an old copy). Open another of your devices, or use your paper device, or change to another server.`);
        if (e.code !== 'noid') throw e;
        if (!this.outer.servers.includes(url)) throw e;
        try { r = await this.registerAt(url); this.shutOut?.delete(url); } catch (x) { if (x.code === 'only' && !(this.shutOut ||= new Set()).has(url)) { this.shutOut.add(url); this.alarm(`${url} does not let you in: it takes only invited addresses. Until it does, all you write is on one server only.`); } throw x; }          // told once, tried on
      }
      if (this.gone) throw new Blocked(); this.tokens.set(url, r.token); this.denied?.delete(url); const ib = this.S.boxes.inbox; if (ib) delete ib.at[url];       // (the inbox is read from the start: what is done is gone from it)
      if (!this.outer.servers.includes(url)) return r.token;         // a server I have left
      const d = this.outer.d[url]; let good = false;
      if (r.half) for (const x of [d?.now, d?.next]) if (x && eq(M.join(unb64u(x), r.half), this.R)) { good = true; if (d.now !== x) { this.outer.d[url] = { now: x }; await this.saveOuter(); } }
      if (!good) {                                    // no half there yet, or one that does not fit: a new split, mine first on the disk, then the server's
        const s = M.halves(this.R); this.outer.d[url] = { now: d?.now, next: b64u(s.d) }; await this.saveOuter();
        await this.net(url, 'half', { token: r.token, half: b64u(s.h) }); if (this.gone) throw new Blocked(); this.outer.d[url] = { now: b64u(s.d) }; await this.saveOuter();
      }
      await this.forgetOld(); this.tend(url).catch((e) => this.log('tend', url, e.message));
      return r.token;
    })().finally(() => this.busy.delete(url));
    this.busy.set(url, p); return p;
  }
  async authed(url, op, body, o) {
    for (let i = 0; ; i++) try { return await this.net(url, op, { ...body, token: await this.token(url) }, o); }
    catch (e) { if (e.code === 'session' && i < 2) { this.tokens.delete(url); continue; } if (e.code === 'blocked') { this.tokens.delete(url); if (i < 1) continue; await this.isBlocked(url, e.proof); } throw e; }
  }
  registerAt(url) {
    const dpk = M.pkBytes(this.ds.publicKey), card = b64u(this.cardBytes);
    return this.signedReq(url, 'register', { label: this.outer.label }, this.ds, this.outer.iid, (c) => ({ card, dpk: b64u(dpk), isig: b64u(M.sign(this.me.IK.secretKey, 'register', lp(url, c, dpk, unb64u(card)))) }));
  }
  /** A server says that this device is blocked. It is true when the proof is right. (One that is closed has no key to see it with: open().) */
  async isBlocked(url, pr) {
    (this.denied ||= new Set()).add(url);
    const sure = this.me && pr && eq(unb64u(pr), M.proof(this.me, M.devId(this.ds.publicKey)));
    // the proof counts only from a server that this device has said yes to: who has my key can make the proof, and write a card that names servers of their own, also after I have said no to them. A block goes to my home servers too
    const asked = !!this.S?.home && !this.S.home.includes(url);
    if (sure && !asked) { await this.erase(); this.lost = new Blocked(); this.onchange(); throw this.lost; }
    this.alarm(asked ? `The server ${url} says that this device is blocked. Your own home servers do not: it is not one that you have said yes to here.` : `The server ${url} says that this device is blocked, but cannot show it.`);
  }

  // ---------- begin ----------
  /** All servers at once. When one has done it the others have a moment more, and are not waited for longer: one that is dead without a word would hold everything up for half a minute. What they still do goes on. */
  async someDo(servers, f, more = 3000) {
    const errs = [], l = servers.map((u) => f(u).then(() => true, (e) => { errs.push(e); return false; })); let t;
    const one = await Promise.any(l.map((p) => p.then((x) => x || Promise.reject(x)))).catch(() => false); if (this.lost) throw this.lost;
    if (!one) throw errs.find((e) => e.code === 'only') || errs.at(-1); await Promise.race([Promise.all(l), new Promise((r) => { t = setTimeout(r, more); })]); clearTimeout(t); if (this.lost) throw this.lost;
  }
  async create({ name, display, servers, label, passcode }) {
    this.making = true;
    const n = M.normName(name), R = P.randomBytes(32), seed = P.randomBytes(32); servers = M.normServers(servers);
    this.R = R; this.me = M.identity(R, n); this.ds = P.sig.keygen(seed); this.S = this.fresh();
    this.cardBytes = M.makeCard(this.me, 1, labelOf(display, n, 64), servers);
    this.outer = { v: STORE, iid: b64u(this.me.iid), name: n, servers, label: labelOf(label), ds: b64u(seed), d: {} };
    let err; await this.someDo(servers, (url) => this.registerAt(url)).catch((e) => { err = e; });
    if (err) throw new Error(err.code === 'only' ? `This address is not invited yet. For now ${NAME} is only for those who are.` : 'No home server answers: ' + err.message);
    if (passcode) await this.setPasscode(passcode); this.tokens.clear();
    await this.begin(true); return this;
  }
  async begin(first) {
    if (this.gone) throw new Error('Stopped'); await this.saveOuter(); if (this.gone) throw new Error('Stopped');
    if (first) this.putCard(this.cardBytes);
    this.setSelf('dev/' + b64u(M.devId(this.ds.publicKey)), { s: 'added', pk: b64u(M.pkBytes(this.ds.publicKey)), label: this.outer.label });
    await this.save(); if (this.gone) throw new Error('Stopped');          // before any server has its half: what can be opened has its device, and a new identity its card (a linked one gets the card from the servers)
    await this.someDo(this.outer.servers, (url) => this.token(url), first ? 1000 : 3000).catch((e) => { throw e === this.lost ? e : new Error('No home server answers: ' + e.message); });
    if (this.gone) throw new Error('Stopped'); await this.save(); if (this.gone) throw new Error('Stopped'); this.start();
  }
  /** Broken off while it was made, before any server had its half, as far as they say: then the key was only in the page that is gone. Said, never erased here: a server can be wrong. */
  never() { throw Object.assign(new Error('It was broken off before it was finished'), { code: 'never' }); }
  async open(passcode) { this.opens = true;
    const kept = await this.store.get('outer'); if (!kept) throw new Error('There is no identity in this browser'); let o = JSON.parse(kept); if (o.v !== STORE) throw new Error('What is stored here was made by another version of the app, and this one cannot open it');
    if (o.salt) { const salt = unb64u(o.salt), key = P.passKey(String(passcode || ''), salt, this.N), forms = new Map(); o = this.unmask(o, key, forms); this.pass = { salt, key, forms }; }
    this.outer = o; this.ds = P.sig.keygen(unb64u(o.ds)); const split = Object.keys(o.d); if (!split.length) this.never();
    const tries = [...new Set([...o.servers, ...Object.keys(o.d)])].map(async (url) => {
      const r = await this.unlockAt(url), d = o.d[url];
      for (const x of [d?.now, d?.next]) if (x && r.half) { const R = M.join(unb64u(x), r.half), me = M.identity(R, o.name); if (b64u(me.iid) === o.iid) return { R, me, url, x, token: r.token }; }
      throw Object.assign(new Error('the half at ' + url + ' does not fit'), { code: 'unfit' });
    });
    let got; try { got = await Promise.any(tries); } catch (e) {
      const l = await Promise.allSettled(tries), all = [...new Set([...o.servers, ...split])]; if (this.gone) throw new Blocked();
      // erased only for a word that this device can check itself: signed by the identity, over this device. And only from a server that it has a share for: who has my key can sign it, and write a card that names servers of their own
      const said = l.map((x) => (x.reason?.code === 'blocked' ? x.reason : null)); if (said.some((e, i) => e?.word && split.includes(all[i]) && M.wordOk(unb64u(o.iid), o.name, e.pk, M.devId(this.ds.publicKey), e.word))) { await this.erase(); throw this.lost = new Blocked(); }
      if (said.some(Boolean) && !l.some((x) => x.reason?.code === 'nodevice')) { this.pass = null; throw Object.assign(new Error('Your home servers say that this device is blocked, but they do not show that it was you' + (o.salt ? ', or the passcode is wrong' : '') + '. It stays closed, and nothing is erased. If you have not blocked it, look under Me on another of your devices.'), { code: 'held' }); }
      if (split.every((u) => !o.d[u].now && l[all.indexOf(u)].reason?.code === 'unfit')) this.never();
      const w = l.filter((x) => x.reason?.code === 'wait').map((x) => Number(x.reason.left)).filter(Number.isFinite); if (w.length && !l.some((x) => x.reason?.code === 'nodevice')) { const m = Math.max(1, Math.ceil(Math.min(...w) / 60_000)); this.pass = null; throw Object.assign(new Error(`Too many wrong passcodes. Try again in ${m > 90 ? Math.ceil(m / 60) + ' hours' : m === 1 ? 'a minute' : m + ' minutes'}.`), { code: 'wait' }); }
      if (this.pass && l.some((x) => x.reason?.code === 'nodevice')) { this.pass = null; throw Object.assign(new Error('Wrong passcode' + (o.told ? '' : ', or this is an older copy of the device: then use another device, or the paper line')), { code: 'passcode' }); }
      throw Object.assign(new Error('No home server opens this device now: ' + l.map((x) => x.reason.message).join('; ')), { code: 'closed' });
    }
    if (this.gone) throw new Blocked(); this.R = got.R; this.me = got.me; this.tokens.set(got.url, got.token); if (o.d[got.url].now !== got.x) { o.d[got.url] = { now: got.x }; await this.saveOuter().catch((e) => this.alarm('This device could not store what it needs to open next time: ' + e.message)); if (this.gone) throw new Blocked(); }          // it fits: from now on this is the one
    await this.load(); await this.readCards();
    this.cardBytes = this.S.self['card/' + o.iid] ? unb64u(this.S.self['card/' + o.iid].v.card) : null; if (this.wrongs) { this.alarm(`Before this, a wrong passcode was typed ${this.wrongs} times on this device. If that was not you, somebody has it, or a copy of it. Choose a new, longer passcode: a copy from before then opens nothing.`); this.wrongs = 0; }
    this.start(); return this;
  }

  // ---------- the self store (SPEC 7) ----------
  setSelf(k, v, when = this.now()) {
    // later than what is there under this name, not than all there is: who has the key can write the highest time there is, and one such entry would else be the last of them all
    if (this.locked(k) && !(k.startsWith('dev/') && v.s === 'blocked') && !/^(card|contact)\//.test(k)) return this.sayLocked();
    { const i = /^(contact|block)\/(.*)$/.exec(k)?.[2]; if (i && this.S.cards?.[i]) { const x = unb64u(this.S.cards[i]); delete this.S.cards[i]; this.putCard(x); } }
    const t = Math.min(TOP, Math.max(when, (this.S.self[k]?.t || 0) + 1));
    const blob = P.encrypt(this.me.self, P.pad(te(J({ k, v, t }))), te('self'));
    if (blob.length > M.BLOB_MOST) { this.log('too large for the servers, not stored:', k.slice(0, 40)); this.alarm('Something was too large to be stored, and has been left out.'); return; }
    if (!/^(read|awake|push)/.test(k)) this.must = true;
    this.post('self', blob); this.applySelf({ k, v, t }, bh(blob)); this.changed();       // posted first: a new server pair must be told at the old one too
  }
  /** Somebody who has my key has written the highest time there is here: nothing of mine comes after it. */
  locked(k) { return this.S.self[k]?.t >= TOP; }
  sayLocked() { if (!this.lockSaid) { this.lockSaid = true; this.alarm(LOCKED); } }
  /** An entry of the self store that is what its name says, or null. */
  fits({ k, v, t }) {
    if (typeof k !== 'string' || !Number.isSafeInteger(t) || t > TOP || !v || typeof v !== 'object') return null;
    // who has the paper line can write anything here: a device entry must fit its name, or it would stop what is done for all of them (tend), and a label is a short text
    if (k.startsWith('dev/')) { if (typeof v.label !== 'string' || !/^[\w-]{1,64}$/.test(k.slice(4))) return null; v = { ...v, label: labelOf(v.label, '') }; if (v.s !== 'blocked') try { if (b64u(M.devId(M.pkFrom(unb64u(v.pk)))) !== k.slice(4)) return null; } catch { return null; } }
    // and a conversation: one that cannot be read would keep the app shut the next time, on all my devices
    if (k.startsWith('conv/')) try { const len = (x, n) => { const b = unb64u(x); if (b.length !== n) throw new Error('length'); return b; }, G = len(v.G, 32); if (!Number.isSafeInteger(v.g) || v.g < 0 || typeof v.title !== 'string' || v.title.length > 200 || !Array.isArray(v.servers) || J(M.normServers(v.servers)) !== J(v.servers) || k !== 'conv/' + b64u(M.cidOf(len(v.creator, 32), len(v.r, 16))) + '/' + b64u(H('gen', G)).slice(0, 22)) return null; } catch { return null; }
    if (k.startsWith('hush/') && typeof v.yes !== 'boolean') return null;
    if (k.startsWith('note/') && (typeof v.v !== 'string' || v.v.length > NOTE)) return null;
    if (k.startsWith('away/') && !(Number.isSafeInteger(v.g) && v.g >= 0)) return null;
    if (k.startsWith('block/') && !(typeof v.yes === 'boolean' && Array.isArray(v.stay) && v.stay.length <= 200 && v.stay.every((x) => typeof x === 'string'))) return null;
    // what else would stop the care of a group, or a new card, if it were not what it should be
    if (k.startsWith('about/') && (typeof v.v !== 'string' || v.v.length > 2 * ABOUT)) return null;
    if ((k.startsWith('title/') || k === 'my/display') && (typeof v.v !== 'string' || v.v.length > 200)) return null; if (k === 'my/servers') try { if (!Array.isArray(v.v) || J(M.normServers(v.v)) !== J(v.v)) return null; } catch { return null; }
    return { k, v, t };
  }
  applySelf(e, h) {
    const f = this.fits(e); if (!f) return false; const { k, v, t } = f, old = this.S.self[k];
    if (old) {
      if (k.startsWith('dev/') && old.v.s === 'blocked') return false;
      const wins = k.startsWith('dev/') && v.s === 'blocked' ? true : k.startsWith('card/') ? this.cardVer(v) > this.cardVer(old.v) : k.startsWith('check/') && (v.done === 'no') !== (old.v.done === 'no') ? v.done === 'no' : k.startsWith('contact/') && RANK[v.how] !== RANK[old.v.how] ? RANK[v.how] > RANK[old.v.how] : t > old.t || (t === old.t && (nay(k, v, old.v) ?? h > old.h));
      if (!wins) { if (k.startsWith('card/') && this.cardVer(v) === this.cardVer(old.v) && v.card !== old.v.card) this.forked(k.slice(5)); return false; }
    }
    if (k.startsWith('card/')) { let c; try { c = M.readCard(unb64u(v.card)); } catch { return false; } if (b64u(c.iid) !== k.slice(5)) return false; }
    this.S.self[k] = { v, t, h }; if (this.alarms.length && (k.startsWith('check/') || k.startsWith('contact/'))) this.alarms = this.alarms.filter((a) => !this.alarmPast(a));
    if (k.startsWith('dev/') && v.s === 'blocked' && this.S.self['push/' + k.slice(4)]?.v.id) this.pushEnd(this.S.self['push/' + k.slice(4)].v.id);          // each device that hears of it takes it away: one may just have asked for more
    if (k.startsWith('accept/') ? old?.v.yes === false && v.yes : k.startsWith('block/') && old?.v.yes && !v.yes) this.anew();
    if (k.startsWith('push/') && this.running) this.ensure();
    if (k === 'card/' + this.outer.iid) this.newMyCard(unb64u(v.card));
    if (/^(mem|title|about)\//.test(k)) this.settleLate(); if (k.startsWith('conv/')) this.addGen(v); if (k.startsWith('accept/') || k.startsWith('block/') || (k.startsWith('contact/') && !old)) this.rereadInbox();
    if (k.startsWith('dev/') || k.startsWith('card/' + this.outer.iid) || k.startsWith('old/')) this.tendAll();
    return true;
  }
  /** Which of two entries with one name stays in the store: the same at every device, whichever came there first (applySelf keeps the first of two that say "blocked"). null: both. */
  stays(a, b) {
    const { k } = a; if (k.startsWith('dev/') && (a.v.s === 'blocked') !== (b.v.s === 'blocked')) return a.v.s === 'blocked' ? a : b;
    if (k.startsWith('card/')) { const x = this.cardVer(a.v), y = this.cardVer(b.v); if (x < 0 || y < 0) return null; if (x !== y) return x > y ? a : b; if (a.v.card !== b.v.card) return null; }          // two cards with one number: somebody else has made one, and that must be seen
    if (k.startsWith('contact/')) { const x = RANK[a.v.how], y = RANK[b.v.how]; if (x === undefined || y === undefined) return null; if (x !== y) return x > y ? a : b; }
    return a.t > b.t || (a.t === b.t && (nay(k, a.v, b.v) ?? a.h > b.h)) ? a : b;
  }
  /** Once a day: what a newer entry has replaced goes, when the newer one is a day old and lies at every home server. And what this device has laid or read there, and that is gone from a server with nothing
   *  newer in its place, is laid again: a thief with a device of mine could have named it. */
  async tidy(all = false) {
    let laid = false;
    const day = this.srvDay(), home = [...this.outer.servers]; if (!this.running || this.tidying || day === null || (!all && this.S.tidyAt > day) || !home.every((u) => this.level?.has(u))) return; this.tidying = true;
    try {
      const b = this.box('self'), had = new Map(Object.entries(this.S.self).filter(([, e]) => !b.todo[e.h] && b.have[e.h] === 1).map(([k, e]) => [k, e.h])), known = Object.keys(b.have).filter((h) => !b.todo[h]), at = new Map(), names = new Map(); let t0 = Date.now();
      for (const u of home) {
        const l = new Map(); let from = 0; for (let i = 0; ; i++) { if (i > 300) { this.S.tidyAt = day + 1; this.changed(); throw new Error(u + ' never comes to an end'); }          // 300 answers are 300 MB. Tomorrow again, not at each opening
          const { news } = await this.authed(u, 'poll', { wait: 0, boxes: [{ self: true, from }] }), x = news[0]; if (!x?.blobs.length) break;
          for (const s of x.blobs) { const blob = unb64u(s), h = bh(blob); if (Date.now() - t0 > 25) { await breathe(); t0 = Date.now(); } if (names.has(h)) { l.set(h, 1); continue; } let m, e = null; try { m = P.decrypt(this.me.self, blob, te('self')); } catch { continue; } l.set(h, 1); try { e = this.fits(JSON.parse(new TextDecoder().decode(P.unpad(m)))); } catch { /* not mine to judge */ } names.set(h, e && { ...e, h }); }          // what was not made with my key is not remembered: a server could send it without end
          if (!(x.next > from)) break; from = x.next;
        }
        at.set(u, l);
      }
      if (!this.running || home.join() !== this.outer.servers.join()) return; const by = new Map(), old = this.now() - DAY, out = [];
      for (const e of names.values()) if (e) by.has(e.k) ? by.get(e.k).push(e) : by.set(e.k, [e]);
      for (const l of by.values()) { const best = l.filter((e) => e.t < old && home.every((u) => at.get(u).has(e.h))); for (const e of l) if (best.some((x) => x !== e && this.stays(x, e) === x)) out.push(e.h); }
      for (const [k, h] of had) if (this.S.self[k]?.h === h && home.some((u) => !by.get(k)?.some((e) => at.get(u).has(e.h) && (e.h === h || this.stays(e, { k, v: this.S.self[k].v, t: this.S.self[k].t, h }) === e)))) { const { v, t } = this.S.self[k], blob = P.encrypt(this.me.self, P.pad(te(J({ k, v, t }))), te('self')); this.S.self[k].h = this.post('self', blob); laid = true; this.log('laid again:', k.split('/')[0]); }
      for (let i = 0; i < out.length; i += 200) for (const u of home) await this.authed(u, 'selfdrop', { hashes: out.slice(i, i + 200) });
      const gone = new Set(out); for (const h of known) if (!b.todo[h] && (gone.has(h) || !names.has(h))) { delete b.have[h]; delete b.part[h]; }
      this.S.tidyAt = day + 1; this.changed(); return out.length;
    } catch (e) { this.log('tidy', e.message); if (laid) { this.S.tidyAt = day + 1; this.changed(); } }          // once a day: a server that hides what I lay, and refuses to throw away, must not make it grow at the other
    finally { this.tidying = false; }
  }
  cardVer(v) { try { return M.readCard(unb64u(v.card)).version; } catch { return -1; } }
  /** http:// is for tests on this machine: only when my own servers are such, else somebody's card could make me call this machine's services. */
  callable(u) { return u.startsWith('https://') || this.outer.servers.some((x) => x.startsWith('http://')); }
  selfKeys(p) { return Object.keys(this.S.self).filter((k) => k.startsWith(p)); }
  putCard(bytes) { const c = M.readCard(bytes), k = 'card/' + b64u(c.iid), old = this.S.self[k]; if (!old || this.cardVer(old.v) < c.version) { this.newName(b64u(c.iid), c.display || c.name); this.setSelf(k, { card: b64u(bytes) }); } else if (this.cardVer(old.v) === c.version && old.v.card !== b64u(bytes)) this.forked(b64u(c.iid)); return c; }
  /** A contact's new card has another name: the one I knew is kept with the contact, until I have seen that it changed. */
  newName(iid, display) { const v = this.S.self['contact/' + iid]?.v, k = v && this.cardOf(iid), had = k && (k.display || k.name); if (had && had !== display && iid !== this.outer.iid) this.setSelf('contact/' + iid, { ...v, was: v.was ?? had }); }
  /** That somebody has another name now is told until the user has seen it, also when the contact has been checked in between. */
  wasOf(v) { return v?.was !== undefined ? { was: v.was } : {}; }
  seenName(iid) { const v = this.S.self['contact/' + iid]?.v; if (!v) return; const { was, ...rest } = v; if (was !== undefined) this.setSelf('contact/' + iid, rest); }
  /** Two cards with one version: two of the owner's devices changed something at once. The owner's app issues a higher one; if none comes within a day, that is told. */
  forked(iid) {
    if (iid !== this.outer.iid) { (this.S.forks ||= {})[iid] ||= { at: this.now(), v: this.cardOf(iid).version }; return; }
    this.S.mine2 = M.readCard(this.cardBytes).version; this.changed(); this.settleSoon();
  }
  checkForks() { for (const [iid, x] of Object.entries(this.S.forks || {})) { if (this.cardOf(iid).version > x.v) delete this.S.forks[iid]; else if (!(this.forkTold ||= new Set()).has(iid) && this.now() - x.at > 86400_000 && (this.S.self['contact/' + iid] || Object.values(this.S.convs).some((c) => this.heard(c) && this.current(c)?.head.members.includes(iid)))) { this.forkTold.add(iid); this.alarm(`There are two different cards for ${this.nameOf(iid)} with the same version. Ask them, and verify again.`); } } }          // once each time the app is open, and not of a stranger who only asks
  cardOf(iid) { const e = this.S.self['card/' + iid]?.v.card || this.S.cards?.[iid]; if (!e) return null; const m = this.cc ||= new Map(), had = m.get(iid); if (had?.[0] === e) return had[1]; const c = M.readCard(unb64u(e)); m.set(iid, [e, c]); return c; }
  /** The card of somebody whom I know only from a large group: kept on this device alone. My others get it from the group's box; a hundred of them in the self store would be a megabyte. */
  keepCard(bytes) { const c = M.readCard(bytes), i = b64u(c.iid), l = this.S.cards ||= {}; if (this.S.self['card/' + i]) return this.putCard(bytes); if (!l[i] || this.cardVer({ card: l[i] }) < c.version) { l[i] = b64u(bytes); this.changed(); } else if (c.version === this.cardVer({ card: l[i] }) && l[i] !== b64u(bytes)) this.forked(i); return c; }
  nameOf(iid) { return this.cardOf(iid)?.name || 'somebody unknown'; }
  newMyCard(bytes) {
    this.cardBytes = bytes; const c = M.readCard(bytes);
    if (J(c.servers) !== J(this.outer.servers)) { const fresh = c.servers.filter((u) => !this.outer.servers.includes(u)); const was = this.outer.servers; this.S.home ||= was; this.outer.servers = c.servers; for (const u of was) if (!c.servers.includes(u) && this.S.self['old/' + u]?.v.s !== 'left') this.setSelf('old/' + u, { s: 'left', at: this.now() });          // noted here too: of two moves at the same moment one loses, and nobody else knows where that one had been
       this.devs = {}; for (const u of fresh) { const d = this.outer.d[u]; if (d?.now) this.outer.d[u] = { next: d.now }; }          // back at a server I had left: its half may be gone, so mine there is only a try until it has been seen to fit; and
      // (a list from before the move would say that my other devices have halves where they have none)
      if (this.S.self['card/' + this.outer.iid]) for (const [k, e] of Object.entries(this.S.self)) { const blob = P.encrypt(this.me.self, P.pad(te(J({ k, v: e.v, t: e.t }))), te('self')), h = bh(blob), b = this.box('self'); b.have[h] = []; b.todo[h] = this.fresh1({ blob: b64u(blob), to: fresh }); }          // each of my devices: one may know what the others have not heard
      this.saveOuter().catch((e) => this.alarm(e.message)); if (this.running) this.restart(); }
  }
  // ---------- a move that another device made (SPEC 9) ----------
  /** The home servers changed, and not by this device: {from, to} until it is answered here. Kept here only, as what is told of devices (3.2). */
  moved() { const h = this.S.home; return h && this.cardBytes && J(h) !== J(this.outer.servers) && J(M.readCard(this.cardBytes).servers) === J(this.outer.servers) ? { from: h, to: this.outer.servers } : null; }
  /** Until then the old ones are asked for their lists too, and nothing there is given up. */
  before() { return (this.moved()?.from || []).filter((u) => !this.outer.servers.includes(u)); }
  /** TO: the servers that the question showed. Another move that came in since then is not said yes to: the question stands, with the new ones. */
  async movedYes(to = this.outer.servers) { if (J(to) !== J(this.outer.servers)) return this.onchange(); this.S.home = this.outer.servers; this.later(); await this.save(); await this.forgetOld(); this.onchange(); this.tendAll(); }
  /** Back to the servers this device knows: a card with a higher version. One of them that answers is enough: the other gets what it lacks when it is up again. */
  async movedNo() { const h = this.S.home; await this.setMine({ servers: h, back: true }); await this.save(); this.onchange(); }
  /** My halves for servers I have left are kept until I have one at each server of mine now: else a device could close for ever in the middle of a move. */
  async forgetOld() { const o = this.outer; if (this.moved() || !o.servers.every((u) => o.d[u]?.now)) return; const l = Object.keys(o.d).filter((u) => !o.servers.includes(u)); if (l.length) { for (const u of l) delete o.d[u]; await this.saveOuter(); } }
  /** Servers I have left but which still hold something of mine. */
  left() { return this.selfKeys('old/').filter((k) => this.S.self[k].v.s === 'left').map((k) => k.slice(4)).filter((u) => !this.outer.servers.includes(u)); }
  /** What is blocked in my list, and not at this server. */
  blockArgs(id) { const dev = unb64u(id); return { dev: id, proof: b64u(M.proof(this.me, dev)), word: b64u(M.blockWord(this.me, dev)) }; }
  async blockAt(url, l) { for (const d of l) if (this.S.self['dev/' + d.dev]?.v.s === 'blocked' && !d.blocked && d.dev !== this.myDev()) await this.signedReq(url, 'block', this.blockArgs(d.dev)); }
  /** A server I have left: blocks still go there, and it loses the half of each device that has one at all my new servers (after 90 days, of every device). */
  async tendOld(url) {
    // another device of mine may have moved on from here, or back, without my hearing of it at the servers I am at
    const k = await this.net(url, 'card', { iid: this.outer.iid }).then((r) => M.readCard(unb64u(r.card))).catch(() => null); if (k && b64u(k.iid) === this.outer.iid && k.version >= M.readCard(this.cardBytes).version && b64u(k.bytes) !== b64u(this.cardBytes)) return void this.putCard(k.bytes);
    if (this.moved()) { await this.blockAt(url, await this.askDevs(url)); return void await this.authed(url, 'putcard', { card: b64u(this.cardBytes) }); }          // the card, or who has my old one writes to where nobody looks
    let l; try { l = (await this.authed(url, 'devices', {})).devices; } catch (e) { if (e.code === 'noid') this.setSelf('old/' + url, { s: 'empty' }); throw e; }
    await this.blockAt(url, l);
    const e = this.S.self['old/' + url], late = this.longLeft(url, e.v.at), has = (id) => this.outer.servers.every((u) => this.devs?.[u]?.find((d) => d.dev === id)?.half), go = l.filter((d) => d.half && (late || has(d.dev))).map((d) => d.dev);
    if (go.length) await this.signedReq(url, 'drop', { devs: go }); await this.authed(url, 'putcard', { card: b64u(this.cardBytes) });
    if (!(await this.authed(url, 'devices', {})).devices.some((d) => d.half && !d.blocked)) this.setSelf('old/' + url, { ...e.v, s: 'empty' });
  }
  /** Ninety days since I left a server: by this device's clock and by a home server's day, and by both also since this device first heard of it. One wrong clock, here or where the move was made, must not take the way in from
   *  those of my devices that are closed, or from the paper. Late is no harm, early is. */
  longLeft(url, at) { const d = this.srvDay(), own = this.own(); if (d === null) return false; const t = Math.min(d, own), l = this.S.leftOn ||= {}; if (!(l[url]?.at === at)) { l[url] = { at, d: t }; this.later(); } return t - l[url].d > 90 && this.now() - at > 90 * 86400_000; }
  /** A server's device list; of two asked for at the same time the later one counts. */
  async askDevs(url) { const n = this.dn = (this.dn || 0) + 1, { devices } = await this.authed(url, 'devices', {}); if (devices.filter((d) => !d.blocked).length > M.DEVICES) throw Object.assign(new Error('a list of devices that no server may have'), { code: 'net' }); this.dg ||= {}; if (n > (this.dg[url] || 0)) { this.dg[url] = n; this.devs = Object.assign(this.devs || {}, { [url]: devices.map((d) => ({ ...d, label: typeof d.label === 'string' ? d.label.slice(0, 60) : '?', by: typeof d.by === 'string' ? d.by : null })) }); this.cameFrom(url); this.older(this.devs[url], url); this.halfGone(url, devices); this.guessed(devices); } return devices; }
  /** Somebody types wrong passcodes on one of my devices, or on a copy of it: told on the others, once a day for each. A few are only my own fingers. The name is the one in my own store: a server's list may hold any names, and any number of them. */
  guessed(l) { const t = this.own(), had = this.S.guess ||= {}; for (const d of l) { if (!(d.wrong >= 5) || d.blocked) continue; const n = this.S.self['dev/' + d.dev]?.v.label, k = n === undefined ? 'other' : d.dev; if (had[k] === t) continue; had[k] = t; this.later(); if (n === undefined) { this.alarm('Somebody types wrong passcodes on a device that a server has in its list and this device does not know. Look at your devices under Me.'); continue; } this.alarm(d.dev === this.myDev() ? 'Somebody types wrong passcodes on a copy of this device. Choose a new, longer passcode: the copy then opens nothing.' : `Somebody types wrong passcodes on your device “${n}”. If it is not you, and you do not have it, block it.`); } }
  /** The list says that my own half at a home server is gone (another device tidied there, before it had heard that I am back: test/move_model.py): a new one, or I could not open once I am closed. */
  halfGone(url, l) { const me = l.find((d) => d.dev === this.myDev()), d = this.outer.d[url]; const w = (this.halves ||= new Map()).get(url); if (me && !me.half && !me.blocked && d?.now && this.outer.servers.includes(url) && !(w && performance.now() < w.at)) { const wait = Math.min(3600_000, w ? w.wait * 2 : 60_000); this.halves.set(url, { wait, at: performance.now() + wait }); this.outer.d[url] = { next: d.now }; this.token(url).catch((e) => this.log('half', url, e.message)); } }
  /** What is in the first list that this device ever sees is no news; after that everything is, whatever the times and wherever I move: a thief can move me to a server and add a device there first. */
  older(l, url) { const me = l.find((d) => d.dev === this.myDev()), t = this.S.told ||= {}; if (!me || this.S.base) return; for (const d of l) if (d.dev !== me.dev && t[d.dev] === undefined && d.added <= me.added) t[d.dev] = { [url]: 0 }; this.S.base = 1; this.later(); }
  tendAll() { if (this.running) { for (const u of this.outer.servers) this.tend(u).catch(() => {}); for (const u of new Set([...this.left(), ...this.before()])) this.tendOld(u).catch(() => {}); this.pushAll(); this.offsDone(); } }
  /** A block that a home server has not carried out is not left to the tidying every five minutes: that device reads on meanwhile. Tried after 2, 4, 8 … seconds, then every 30. */
  press() {
    const mine = this.myDev(), l = this.pressed ||= {};
    for (const u of this.outer.servers) {
      if (!(this.devs?.[u] || []).some((d) => !d.blocked && d.dev !== mine && this.S.self['dev/' + d.dev]?.v.s === 'blocked')) { delete l[u]; continue; }
      const p = l[u] ||= { at: this.now(), wait: 2000 }; if (p.busy || Math.abs(this.now() - p.at) < p.wait) continue;
      p.busy = true; this.tend(u).catch(() => {}).finally(() => { p.busy = false; p.at = this.now(); p.wait = Math.min(p.wait * 2, 30_000); });
    }
  }
  /** Brings one home server in line with the self store: my card, devices added, devices blocked. */
  async tend(url) {
    if (!this.running || !this.outer.servers.includes(url)) return;
    const devices = await this.askDevs(url), has = new Map(devices.map((d) => [d.dev, d])), mine = b64u(M.devId(this.ds.publicKey));
    for (const k of this.selfKeys('dev/')) {
      const id = k.slice(4), v = this.S.self[k].v, d = has.get(id);
      try { if (v.s === 'added' && !d) await this.signedReq(url, 'add', { pk: v.pk, label: v.label });
      if (v.s === 'blocked' && d && !d.blocked && id !== mine) await this.signedReq(url, 'block', this.blockArgs(id)); } catch (e) { this.log('tend', id, e.message); }
    }
    if (this.cardBytes) await this.authed(url, 'putcard', { card: b64u(this.cardBytes) });
    await this.askDevs(url); this.onchange(); for (const u of this.left()) this.tendOld(u).catch(() => {});
  }
  devices() {
    const mine = b64u(M.devId(this.ds.publicKey));
    const all = new Set([...this.selfKeys('dev/').map((k) => k.slice(4)), ...this.outer.servers.flatMap((u) => (this.devs?.[u] || []).map((d) => d.dev))]);
    return [...all].map((id) => { const own = this.S.self['dev/' + id], at = this.outer.servers.map((u) => this.devs?.[u]?.find((d) => d.dev === id)), e = own || { v: { s: at.some((d) => d?.blocked) ? 'blocked' : 'added', label: at.find((d) => d)?.label } };
      return { id, label: e.v.label, mine: id === mine, unknown: !own, blocked: e.v.s === 'blocked', seen: Math.max(0, ...at.map((d) => d?.seen || 0)), paper: !!e.v.paper, note: this.S.self['note/' + id]?.v.v || '', kept: this.S.self['kept/' + id]?.v.v !== false, added: Math.max(0, ...at.map((d) => d?.added || 0)), half: at.some((d) => d?.half), used: at.some((d) => d && d.seen > d.added + 60_000), done: at.filter((d, i) => (e.v.s === 'blocked' ? this.devs?.[this.outer.servers[i]] && (!d || d.blocked) : d)).length, of: this.outer.servers.length }; });
  }
  /** What this device has not told of yet: a device that it has not seen before, and a paper line that was used. By the servers' lists and labels, not by my self store: who has
   *  my identity's key can leave that empty, or fill it, also with "blocked" or "no paper". For the same reason each device tells for itself, and what it has told of is kept here only (S.told). */
  /** Who added a device, as my home servers say it when this device first meets it, each of them once, and no later: at a move the one that moves tells the new servers of every device, and did not add them. */
  cameFrom(url) {
    const here = J(this.outer.servers), l = this.S.from ||= {}; if (!this.outer.servers.includes(url) || this.moved()) return;          // servers that I have not said yes to can name whom they like, or nobody
    for (const d of this.devs[url]) { const f = l[d.dev] ||= { at: here, by: [] }; f.of ||= []; if (f.at === here && d.by && !f.of.includes(url)) { f.of.push(url); if (!f.by.includes(d.by)) f.by.push(d.by); this.later(); } }
    const named = new Set([...this.outer.servers, ...this.before()].flatMap((u) => (this.devs[u] || []).map((d) => d.dev))); if (this.outer.servers.every((u) => this.devs[u])) for (const id of Object.keys(l)) if (!named.has(id) && !this.S.self['dev/' + id]) { delete l[id]; this.later(); }          // a server named it once, and nobody does now
  }
  /** The blocked device that this one came by, straight or through others: its label, or null. Evidence against a device, never for it: who writes in my self store lets my own open
   *  devices add for them. And it can be one question too many: a device of mine that brought a server in line, and was blocked later, is named too. */
  cameBy(id) {
    const seen = new Set([id]), all = [...this.outer.servers, ...this.before()].flatMap((u) => this.devs?.[u] || []);
    for (const x of seen) for (const by of this.S.from?.[x]?.by || []) if (!seen.has(by)) { const own = this.S.self['dev/' + by]?.v, at = all.filter((y) => y.dev === by); if (own?.s === 'blocked' || at.some((y) => y.blocked)) return own?.label ?? at[0]?.label ?? '?'; seen.add(by); }
    return null;
  }
  news() {          // another time than the one I answered, not a later one: the clock of a server that was ahead can have been set right since
    const told = this.S.told || {}, mine = this.myDev(), l = new Map();
    for (const u of [...this.outer.servers, ...this.before()]) {
      const all = this.devs?.[u] || [], me = all.find((d) => d.dev === mine); if (!me) continue;
      for (const d of all) {
        const v = this.S.self['dev/' + d.dev]?.v, at = told[d.dev]; if (d.dev === mine || d.blocked || at === -1) continue;
        const by = l.get(d.dev)?.by || this.cameBy(d.dev);
        if (at === undefined && this.S.base) l.set(d.dev, { id: d.dev, label: v?.label ?? d.label, at: d.added, how: 'new', by });
        else if (d.label === 'Paper device' && d.seen > 0 && !(d.seen >= d.added && d.seen <= d.added + 60_000) && (at?.[u] ? d.seen !== at[u] : d.seen > me.added + 120_000 || d.seen < d.added) && !['new', 'used'].includes(l.get(d.dev)?.how)) l.set(d.dev, { id: d.dev, label: d.label, note: this.S.self['note/' + d.dev]?.v.v || '', at: d.seen, how: 'used', by });
        else if (by && !this.S.toldBy?.[d.dev] && !l.has(d.dev)) l.set(d.dev, { id: d.dev, label: v?.label ?? d.label, at: d.added, how: 'by', by });          // last: that a line was used says more
      }
    }
    return [...l.values()];
  }
  /** Told, and answered on this device: stored before the question goes, or a page closed at once would ask again. */
  /** made: this device has added it itself, or came in by it, so whoever is at this screen knows it. Noted now, for the device that I came by may be blocked first later. */
  async told(id, how) { if (how === 'made' || this.cameBy(id)) (this.S.toldBy ||= {})[id] = 1; if (how !== 'by') (this.S.told ||= {})[id] = Object.fromEntries([...this.outer.servers, ...this.before()].map((u) => [u, this.devs?.[u]?.find((d) => d.dev === id)?.seen || 0])); this.later(); await this.save(); this.onchange(); }
  async block(id) {
    const e = this.S.self['dev/' + id] || (this.devices().some((d) => d.id === id) && { v: { label: this.devices().find((d) => d.id === id).label } }); if (!e || id === b64u(M.devId(this.ds.publicKey))) throw new Error('Not a device that this one can block');
    const args = this.blockArgs(id), l = await Promise.allSettled([...new Set([...this.outer.servers, ...this.left(), ...this.before()])].map((u) => this.signedReq(u, 'block', args)));   // at once, before anything is written that it could read
    const n = l.slice(0, this.outer.servers.length).filter((x) => x.status === 'fulfilled').length; if (n) (this.S.told ||= {})[id] = -1;          // no server has heard it: it still reads, and the question stands
    this.setSelf('dev/' + id, { ...e.v, s: 'blocked' }); await Promise.allSettled(this.outer.servers.map((u) => this.tend(u)));
    return n;
  }

  // ---------- ringing (SPEC 11) ----------
  /** The page's own signing key for Web Push: PushManager.subscribe({ userVisibleOnly: true, applicationServerKey: client.pushKey() }).
   *  A new one when a device has been blocked since (it knew the old one), or when the service has forgotten this subscription: the page then subscribes anew at its next start. */
  pushKey() {
    const p = this.S.push ||= {}, stale = p.url && (p.gone || this.selfKeys('dev/').some((k) => this.S.self[k].v.s === 'blocked' && this.S.self[k].t > (p.t || 0)));
    if (!p.sk || (stale && !p.next)) { const k = b64u(p256.utils.randomSecretKey()); if (p.sk) p.next = k; else p.sk = k; this.changed(); } return this.pub(p.next || p.sk);
  }
  pub(sk) { return p256.getPublicKey(unb64u(sk), false); }
  pushOnNow() { return !!this.S.push?.url; }
  myDev() { return b64u(M.devId(this.ds.publicKey)); }
  /** What a server calls a subscription: another name at each, so that one server cannot speak of it to another. */
  ringId(id, u) { return b64u(H('ring', unb64u(id), te(u)).slice(0, 16)); }
  /** My devices that want to be rung: [device, {id, url, sk, t}]. Each of my devices sees to all of them: what one begins must ring on the one that sleeps. */
  ringers() { return this.selfKeys('push/').map((k) => [k.slice(5), this.S.self[k].v]).filter(([d, v]) => v.id && v.url && v.sk && this.S.self['dev/' + d]?.v.s !== 'blocked').sort(([a], [b]) => Number(b === this.myDev()) - Number(a === this.myDev())).slice(0, 64); }          // no more than a server takes in one question, mine first: who has my key can write more of them, and a question with too many is not answered at all
  /** For the service worker: who is told that it has shown a notification: [[server, name there]]. No secret of the chat is in it. */
  pushInfo() { const p = this.S.push; return { rung: p?.url ? this.servers().map((u) => [u, this.ringId(p.id, u)]) : [] }; }
  /** sub: what subscribe() gave. -> at how many servers it is on; the others get it later. */
  async pushOn(sub) {
    this.pushKey(); const p = this.S.push, url = String(sub.endpoint), dev = this.myDev();
    if (p.url !== url) { const old = p.url && p.id; this.S.push = { sk: p.next || p.sk, url, id: b64u(P.randomBytes(16)), t: this.now() }; delete this.S.pushAt?.[dev]; this.tellPush(); if (old) this.pushEnd(old); }
    await this.pushAll(); return Object.values(this.S.pushAt?.[dev] || {}).filter(Boolean).length;
  }
  tellPush() { const { id, url, sk } = this.S.push; this.setSelf('push/' + this.myDev(), { id, url, sk, t: this.now() }); }
  async pushOff() { const p = this.S?.push; if (!p?.url) return; this.S.push = { sk: p.sk }; this.setSelf('push/' + this.myDev(), { id: null }); await this.pushEnd(p.id); }
  /** Takes a subscription away at every server; one that does not answer is asked again. */
  async pushEnd(id) { for (const u of this.servers()) (this.S.offs ||= []).push({ u, id: this.ringId(id, u), t: this.now() }); this.changed(); await this.offsDone(); }
  async offsDone() { await Promise.allSettled((this.S.offs || []).map(async (o) => { try { await this.net(o.u, 'pushoff', { id: o.id }); } catch (e) { if (this.now() - o.t < 61 * 86400_000) return; } if (this.S) { this.S.offs = this.S.offs.filter((x) => x !== o); this.changed(); } })); }
  /** The page says whether a person can see it now; sure: that somebody does look (a phone whose screen is on). What is read then does not ring on this device. */
  look(v, sure = false) { this.sure = !!sure; if (this.looking === !!v) return; this.looking = !!v; if (v) this.ensure(true); }
  /** Somebody has touched this device. Only what came before that is known to be seen: an open page may have nobody at it. */
  active() { const late = !this.here(); this.touched = this.now(); if (late && this.looking) this.ensure(true); }
  /** Has somebody been here since the newest message came? Then it does not ring on my other devices either; else they wait 40 s longer. */
  here() { return !!this.looking && (this.sure || (this.touched || 0) >= (this.newsAt || 0)); }
  /** The browser maker has forgotten this device's subscription: the page subscribes anew. */
  pushGone() { return !!this.S?.push?.gone; }
  /** Passes for the browser maker's service, each good for a day (RFC 8292), two for each day, 60 days on from when the device itself was last here. */
  passes(url, sk = this.S.push.sk, t = this.now(), sub = this.outer.servers[0]) {
    const aud = new URL(url).origin, half = 43_200, now = Math.floor(this.now() / 1000), l = [], end = t / 1000 + 60 * 86400;
    for (let i = 1; i <= 120; i++) { const exp = (Math.floor(now / half) + i) * half; if (exp > end && i > 1) break; const s = [{ typ: 'JWT', alg: 'ES256' }, { aud, exp, sub }].map((x) => b64u(te(J(x)))).join('.'); l.push({ exp, jwt: s + '.' + b64u(p256.sign(te(s), unb64u(sk))) }); } return l;
  }
  /** The boxes to ring for at a server. An older part of a conversation rings once until it is read: somebody who has been taken out can still write there. */
  ringBoxes(u) {
    const out = this.outer.servers.includes(u) ? [{ inbox: true, wait: this.ringWait[this.outer.servers.indexOf(u) ? 1 : 0] }] : [];
    for (const c of Object.values(this.S.convs)) if (this.heard(c) && !this.out(c) && !this.iLeft(c) && !this.isHushed(c.cid)) c.gens.forEach((g) => { const n = g.servers.indexOf(u); if (n >= 0) out.push({ ...this.rd(this.cap(c, g)), wait: this.ringWait[Math.min(1, n)], ...(g.g < c.gens.at(-1).g ? { once: true } : {}) }); });
    return out;
  }
  /** No notifications from one chat, on all my devices: its boxes are left out of what I ask the servers to ring for. They see that this box does not ring for me, and nobody else is told. It counts as unread all the same. */
  /** A group that I am out of goes out of my list, on all my devices. If I am taken in again it is there again, also when I leave once more. A device that was away for long cannot see any more that I am out: the word of the other
   *  one is enough there, until a newer list comes. */
  putAway(cid) { const c = this.S.convs[cid], g = this.current(c); if (!g || !(this.out(c) || this.iLeft(c))) throw new Error('You are in this conversation'); this.setSelf('away/' + cid, { g: g.g }); }
  isAway(c, g) { const n = this.S.self['away/' + c.cid]?.v.g; if (!g) return n !== undefined && c.gens.length > 0 && c.gens.every((x) => x.g <= n); return n <= g.g && (this.out(c) || this.iLeft(c) || (this.away(c) && !c.gens.some((x) => x.g > n))) && !this.between(c, this.view(c), this.outer.iid, n, g.g); }
  isHushed(cid) { return this.S.self['hush/' + cid]?.v.yes === true; }
  hush(cid, yes) { if (this.isHushed(cid) === !!yes) return; this.setSelf('hush/' + cid, { yes: !!yes }); this.pushAll().catch(() => {}); }
  /** What is not to ring any more on another device of mine that sleeps: the chats of whom I have blocked, those without notifications, and those that I am out of. */
  dropBoxes(u) { const out = []; for (const c of Object.values(this.S.convs)) if (this.unseen(c) || this.isHushed(c.cid) || this.iLeft(c) || this.out(c)) for (const g of c.gens) if (g.servers.includes(u) && out.length < 500) out.push(this.rd(this.cap(c, g))); return out; }
  /** Tells the servers what to ring for, when it has changed: for this device, and for my others, which may be asleep. The passes go along only when they are new (they take a phone a while to sign). */
  async pushAll() { while (this.pushing) await this.pushing; return this.pushing = (async () => { await null; let news = false; try {
    if (!this.S) return; const me = this.myDev(), week = Math.floor(this.now() / 604_800_000), p = this.S.push, at = this.S.pushAt ||= {}; if (p?.url && this.now() - (this.S.self['push/' + me]?.v.t || 0) > 7 * 86400_000) this.tellPush();
    const l = this.ringers(); for (const d of Object.keys(at)) if (!l.some(([x]) => x === d)) delete at[d];
    for (const [dev, v] of l) { if (this.now() - v.t > 60 * 86400_000) continue; let passes; for (const u of new Set([...this.servers(), ...Object.keys(at[dev] || {})])) {
      const boxes = this.ringBoxes(u), a = at[dev] ||= {}, whole = this.outer.servers.every((x) => this.level?.has(x)), m1 = b64u(H('push', te(J([v.id, v.url, week, v.t])))), add = dev !== me || !whole, drop = add && whole ? this.dropBoxes(u) : [], of = (x) => b64u(H('push', te(J([boxes, x, ...(drop.length ? [drop] : [])])))), m2 = of(add);          // before my own store has been read, this device may know less than the others
      if (!boxes.length && a[u] && whole) { delete a[u]; (this.S.offs ||= []).push({ u, id: this.ringId(v.id, u), t: this.now() }); this.changed(); this.offsDone().catch(() => {}); continue; }          // nothing there is to ring any more (I have blocked them, or left)
      if (!boxes.length || (a[u]?.[0] === m1 && [m2, of(false)].includes(a[u][1]))) continue;
      const home = this.outer.servers.includes(u);          // a server that is not mine shall not learn whose device this is: neither its id nor my home server
      const send = async (full) => { const b = { id: this.ringId(v.id, u), url: v.url, key: b64u(this.pub(v.sk)), boxes, ...(home ? { dev } : {}), t: v.t, ...(add ? { add: true } : {}), ...(drop.length ? { drop } : {}), ...(full ? { passes: home ? (passes ||= this.passes(v.url, v.sk, v.t)) : this.passes(v.url, v.sk, v.t, u) } : {}) }; return home ? this.authed(u, 'pushon', b) : this.net(u, 'pushon', b); };
      try {
        let r; try { r = await send(a[u]?.[0] !== m1); } catch (e) { if (e.code !== 'passes') throw e; r = await send(true); } if (!this.S) return;
        if (r.gone) { (this.goneIds ||= new Set()).add(v.id); if (dev === me && this.S.push?.url === v.url) this.S.push.gone = true; } a[u] = [m1, m2]; if (this.S.offs?.length) this.S.offs = this.S.offs.filter((o) => o.u !== u || o.id !== this.ringId(v.id, u)); news = true; this.changed();
      } catch (e) { this.log('push', u, e.message); if (!this.S) return; }
    } }
  } finally { this.pushing = null; if (news) this.onpush?.(); } })(); }
  /** A server says that it does not know these names: it has lost them. At most every five minutes. */
  unrung(u, ids) { for (const [d, v] of this.ringers()) if (!this.goneIds?.has(v.id) && this.S.pushAt?.[d]?.[u] && ids.includes(this.ringId(v.id, u))) { const k = d + u, m = this.unrungAt ||= new Map(); if (this.now() - (m.get(k) || 0) < 300_000) continue; m.set(k, this.now()); delete this.S.pushAt[d][u]; this.pushAll(); } }
  /** What my home servers say of themselves: how far my clock is from theirs, and which of them has a relay for calls. ahead: only as much as they agree on, so that one with a wrong clock does not move it. */
  async askInfo() {
    this.infoAt = performance.now(); const l = (await Promise.all(this.outer.servers.map(async (u) => { const t = this.now(), r = await this.net(u, 'info', {}).catch(() => null); if (!r) return null; if (r.calls) this.relays.add(u); else this.relays.delete(u); return Number.isFinite(r.now) ? Math.round((this.now() + t) / 2 - r.now) : null; }))).filter((d) => d !== null);
    if (l.length) this.ahead = l.every((d) => d > 0) || l.every((d) => d < 0) ? l.sort((a, b) => Math.abs(a) - Math.abs(b))[0] : 0; return l;
  }
  /** Can one call from here? If no relay is known, the servers are asked again, once a minute at most: they may have been away. */
  hasRelay() { if (!this.relays.size && this.running && performance.now() - (this.infoAt || -60_000) > 60_000) this.askInfo().then(() => { if (this.relays.size) this.onchange(); }, () => {}); return this.relays.size > 0; }
  /** Two servers that agree know the time better than I do. Only told: a server must not set my clock. */
  async checkClock() {
    const l = await this.askInfo(); if (this.relays.size) this.onchange();
    if (l.length && this.running && (l.every((d) => d > 180_000) || l.every((d) => d < -180_000))) this.alarm(`The clock of this device is about ${Math.round(Math.abs(l[0]) / 60_000)} minutes ${l[0] > 0 ? 'ahead' : 'behind'}. Messages come in the wrong order until it is right.`);
  }

  // ---------- sending and reading (SPEC 4.1) ----------
  boxes(url) {
    const out = []; if (this.outer.servers.includes(url)) out.push(['self', { self: true }], ['inbox', { inbox: true }]);
    for (const c of Object.values(this.S.convs)) if (this.heard(c)) for (const g of c.gens) if (g.servers.includes(url)) out.push([g.key, this.rd(this.cap(c, g))]);
    return out;
  }
  /** Is this conversation read? Not before I have accepted it, and not when I have declined: until then its servers hear nothing from me. */
  heard(c) { const a = this.S.self['accept/' + c.cid]; return !this.unseen(c) && (a ? a.v.yes : !this.asksFirst(c)); }
  /** Does it wait for my yes? What a stranger begins does, and what a contact begins who has begun very many that I have not answered (inbox: ask/). */
  asksFirst(c) { return !this.S.self['accept/' + c.cid] && c.creator !== this.outer.iid && (!this.S.self['contact/' + c.creator] || !!this.S.self['ask/' + c.cid]); }
  /** A person whom I have blocked. (A device that is blocked: dev/, block().) */
  shut() { return this.selfKeys('block/').map((k) => k.slice(6)).filter((i) => this.isShut(i)); }
  isShut(iid) { return iid !== this.outer.iid && this.S.self['block/' + iid]?.v.yes === true; }
  /** Out of sight, and its servers hear nothing from me: a chat with nobody but whom I have blocked, and what they have begun, but for the groups where I was answering when I blocked them (stay). */
  unseen(c) {
    const l = this.current(c)?.head.members.filter((i) => i !== this.outer.iid); if (l?.length && l.every((i) => this.isShut(i)) && !l.some((i) => this.S.self['block/' + i].v.stay.includes(c.cid))) return true;
    return this.isShut(c.creator) && !this.S.self['block/' + c.creator].v.stay.includes(c.cid);
  }
  /** They are not told, and in groups with others we still see each other. What they begin from now on is taken away unseen. */
  shun(iid, yes) {
    if (iid === this.outer.iid || yes === this.isShut(iid)) return; if (yes) for (const c of Object.values(this.S.convs)) { const k = this.callIn(c.cid); if (k && this.current(c).head.members.includes(iid)) this.callEnd(c.cid, k.id); }          // a call ends first, as with End or Decline: else the line would stay open at their side
    // (a group of theirs whose list has not been read yet stays when I was answering there; a group of mine, or of a third person, where only they are left one day, is not theirs to take away; theirs first, if there are more than an entry may hold)
    const l = !yes ? [] : Object.values(this.S.convs).filter((c) => { const m = this.current(c)?.head.members; if (!m) return c.creator === iid && !!c.gens.at(-1)?.title && this.answered(c); return m.includes(iid) && !this.out(c) && !this.iLeft(c) && m.some((i) => i !== iid && i !== this.outer.iid) && (c.creator !== iid || this.answered(c)); });
    this.setSelf('block/' + iid, { yes, stay: l.sort((a, b) => (b.creator === iid) - (a.creator === iid)).map((c) => c.cid).slice(0, 200) }); this.ensure(true);
  }
  /** Has somebody left, and not been taken in again? The creator's app may make a new list with them in it before it has read that they left. They have been out in between if a "next" says so, if a list between is
   *  without them, or if I have not got one of the lists between: then I do not know, and say nothing of it. */
  between(c, v, iid, from, to, t) {
    if (v.next.some((x) => Array.isArray(x.outs) && x.outs.includes(iid) && x.to > from && x.to <= to) || c.gens.some((g) => g.head && g.g > from && g.g <= to && !g.head.members.includes(iid))) return true;
    { const have = new Set(c.gens.map((g) => g.g)); for (let n = from + 1; n <= to && n - from < 1000; n++) if (!have.has(n)) return t === undefined || !this.wouldSay(c, from, t); } return false;
  }
  /** A "leave" in the name of the one who started the group counts for nothing: they are in every list, and only somebody who was in on a device of theirs can have sent it. */
  /** Whoever is taken out is named in the box of each list that they were in. So when that one has been read to its end, and it is not so long ago that the word could be gone, a list that I have not got (its maker told of it and was
   *  closed before it was out) says nothing against it that they have left. t: when they left. */
  wouldSay(c, no, t) { const l = c.gens.filter((g) => g.head && g.g === no); return l.length > 0 && l.every((g) => g.servers.every((u) => g.full?.[u])) && Math.max(this.today(), this.own()) - Math.floor(t / DAY) < M.KEPT; }
  leftAt(c, v, iid, to) { return iid === c.creator ? [] : v.byes.filter((m) => { const n = m.from === iid ? c.gens.find((g) => g.key === m.g)?.g : undefined; return n !== undefined && n <= to && !this.between(c, v, iid, n, to, m.shown ?? m.t); }); }
  leftBefore(cid, iid, key) { const c = this.S.convs[cid], g = c?.gens.find((x) => x.key === key); return !!g && this.leftAt(c, this.view(c), iid, g.g).length > 0; }
  /** What to say of a "leave": null, nothing, for they had left already (on another device); 'reads', they have left, and still have the key of the list that is used; 'left'. */
  leaveSays(cid, m) {
    const c = this.S.convs[cid]; if (m.from === c.creator) return null; const v = this.view(c), g = c.gens.find((x) => x.key === m.g), before = (y) => y.shown < m.shown || (y.shown === m.shown && y.mid < m.mid); if (g && this.leftAt(c, v, m.from, g.g).some((y) => y.mid !== m.mid && before(y))) return null;
    const now = this.current(c); return now && m.from !== c.creator && m.from !== this.outer.iid && c.creator !== this.outer.iid && now.head.members.includes(m.from) && this.leftAt(c, v, m.from, now.g).includes(m) ? 'reads' : 'left';
  }
  hasLeft(c, iid) { const g = this.current(c); return !!g && this.leftAt(c, this.view(c), iid, g.g).length > 0; }
  iLeft(c) { return this.hasLeft(c, this.outer.iid); }
  /** I leave a group of somebody whom I have blocked: then they cannot take me in again. */
  unstay(c) { const e = this.isShut(c.creator) && this.S.self['block/' + c.creator].v; if (e && e.stay.includes(c.cid)) this.setSelf('block/' + c.creator, { ...e, stay: e.stay.filter((x) => x !== c.cid) }); }
  /** When did it begin, by the oldest invitation that I have? (Not by when this device saw it: a new one sees all of them today, and a group that takes somebody in gets a new key.) */
  begun(c) { return Math.min(...this.selfKeys('conv/' + c.cid + '/').map((k) => this.S.self[k].t)); }
  /** Have I written there, or said yes? What I wrote is deleted after ten days, so the first text of mine is noted as a yes (send). */
  /** They asked as one person, I said yes, and it is a group, now or later: asked about once more, before I write anything there. (Once I have written, I am in the chat as in any other, and see who comes.) */
  wider(c) { return !!this.S.self['accept/' + c.cid]?.v.one && (this.current(c)?.head.members.length || 0) > 2; }
  /** A text of mine lies at a server: now I am in it as in any other chat. Not before: one that is refused, or that waits here, has been read by nobody, and must not go to three without the question. */
  /** (Time 0: only just after the yes that it stands for. A no that is said meanwhile, here or on another device, is newer and stays.) */
  wrote(c) { const v = this.S.self['accept/' + c.cid]?.v; if (v?.yes && v.one && !this.wider(c)) this.setSelf('accept/' + c.cid, { yes: true }, 0); }
  answered(c) { return !!this.S.self['accept/' + c.cid]?.v.yes || Object.values(c.msgs).some((m) => m.from === this.outer.iid && (m.kind === 'text' || m.kind === 'file')); }
  serversOf(key) { if (key === 'self') return this.outer.servers; const [, g] = this.genOf(key); return g ? g.servers : []; }
  box(key) { return this.S.boxes[key] ||= { at: {}, have: {}, part: {}, todo: {} }; }
  cap(c, g) { return (this.caps ||= new Map()).get(g.key) || (this.caps.set(g.key, M.box(unb64u(g.G), unb64u(c.cid), g.g)), this.caps.get(g.key)); }
  rd(cap) { return { rcap: b64u(cap.rcap), wpk: b64u(cap.wpk) }; }
  /** days: for each blob [days left, keep]; not said: a text's. */
  put(url, cap, blobs, days = blobs.map(() => [M.LIVES, 0]), ring = {}, o) { return this.net(url, 'append', { rh: b64u(cap.rh), wpk: b64u(cap.wpk), blobs, sigs: blobs.map((s) => b64u(M.signBlob(cap, unb64u(s)))), days: days.map(([n, k], i) => [n, k, b64u(M.signDays(cap, unb64u(blobs[i]), n, k))]), ...ring }, o); }
  genOf(key) { return this.gidx.get(key) || []; }
  /** A blob of mine for a box: to every server of the box, until each has it. */
  post(key, blob, ring, keep) { const b = this.box(key), h = bh(blob); if (keep) this.must = true; b.have[h] ||= []; b.todo[h] = { blob: b64u(blob), to: [...this.serversOf(key)], keep: keep ? 1 : 0, at: this.today(), own: Math.floor(this.now() / DAY), ...(ring ? { ring: this.now() } : {}) }; this.fresh1(b.todo[h]); for (const u of this.serversOf(key)) this.kick(u); this.changed(this.genOf(key)[0]?.cid); return h; }
  /** A new list has come, or its cards: what waits under an old one goes now, and not at the next round, which may be half a minute away. */
  stir() { if (Object.values(this.S.boxes).some((b) => Object.keys(b.todo).some((h) => !b.have[h]?.length))) for (const u of this.servers()) this.kick(u); }
  kick(url) { const k = this.kicks.get(url); if (k) k(); else (this.missed ||= new Set()).add(url); }
  /** What came first: counted, not timed, for a clock can be set back while the app is open, and then nothing would be "since" for as long. */
  tick() { return (this.ticks = (this.ticks || 0) + 1); }
  /** This server has been read to its end since the app woke. */
  readSince(url) { return (this.level?.get(url) ?? -1) >= (this.wokeAt || 0); }
  /** All of them have been, except those that do not answer. One that says nothing at all, or always has something and never comes to an end, gets three seconds: else one server could hold up everything I write. */
  /** Has my own store been read since the app woke, at every home server that answers? Then a no, or a block, that another device of mine has written meanwhile is known. One that says nothing gets three seconds. */
  homeSeen() { const slow = performance.now() - (this.wokeMs ??= performance.now()) > SLOW; return this.outer.servers.every((u) => this.readSince(u) || slow || (this.status.get(u) === 'down' && (this.failAt?.get(u) ?? -1) >= (this.wokeAt || 0))); }
  allRead(g) { const l = g.servers, slow = performance.now() - (this.wokeMs ??= performance.now()) > SLOW; return l.some((u) => this.readSince(u)) && l.every((u) => this.readSince(u) || slow || (this.status.get(u) === 'down' && (this.failAt?.get(u) ?? -1) >= (this.wokeAt || 0))); }
  /** What I write goes to those who are in the group when it goes out, not to those who were when I wrote it: somebody may have been taken out while I had no network. So a text or a file that no server has yet
   *  waits until the group has been read, and while the list is not known. */
  waits(key, h, x) {
    if (this.S.boxes[key]?.have[h]?.length) return false; const [c, g] = this.genOf(key); if (x.keep !== 0) return this.listNo(c, g, h) !== null && this.early(c); if (!c || g.cards || !Object.values(c.msgs).some((m) => m.h === h && said(m))) return false;
    if (!this.heard(c) || !this.homeSeen() || !this.allRead(g) || this.current(c) !== g || this.out(c) || this.afterBye(c, h) || (g.head && this.dated(c, g)) || (this.notOut(g) && this.early(c))) return true; try { this.listOk(c); return false; } catch { return true; }
  }
  /** A list of my own that no server has yet, and what leads to it, wait until my own store and the group have been read since this device last had no network: another device of mine may have taken somebody out meanwhile, or
   *  they have left, and my list still has them in it, perhaps with the higher number. Then flush() settles the group first, and lays the newest list before the older ones. A server that is down is not waited for, one that
   *  is only slow is. A group that has one list only is new: there is nothing to read. */
  early(c) {
    if (!c || c.creator !== this.outer.iid || c.gens.length < 2) return false; const ms = c.heldMs || 0, home = this.outer.servers, last = this.lastOut(c)?.servers || home; if (this.waiting(c)) this.count();
    return !this.readNow(home, ms) || !this.readNow(this.current(c)?.servers || home, ms) || !(last.every((u) => this.isDown(u)) || this.readNow(last, ms)) || this.halfRead(c);          // the servers of the last one can be gone for good, when I have moved
  }
  /** Does something of this group wait for that: a list of mine, or an invitation? */
  waiting(c) { return c.gens.some((g) => this.notOut(g)) || this.S.tickets.some((t) => t.cid === c.cid); }
  /** While something waits: for how long a server has answered, with the app open. Time counts when an answer comes that ends it, three seconds at most for each: a line that hangs in a tunnel is "up" for as long as nobody has given it up. So the servers are asked every two seconds then. It is noted with the group (heldMs), and for questions with me (askMs), as long as something waits there; a new list begins from nothing (regen), for something else can be stuck there for long. Not by a clock. */
  count() {
    if (this.countT || !this.running) return; this.upMs = 0; this.quietMs = new Map(); this.spokeNow = new Set(); this.gaveAt = new Map(); this.countFrom = this.countAt = performance.now(); this.brisk = true; this.countT = setInterval(() => { if (this.running) this.counted(); }, 1000); this.countT.unref?.(); for (const u of this.servers()) this.kick(u);
  }
  counted(last) {          // also when the app closes: many short visits are time too. No step is longer than a second, for the machine can have slept
    const step = Math.min(1000, performance.now() - this.countAt), up = (l) => l.some((u) => this.status.get(u) === 'up' && this.gotAt?.has(u)), got = new Map(); for (const u of this.status.keys()) { const s = up([u]) ? (this.quietMs.get(u) || 0) + step : 0; if (s && this.spokeNow.has(u)) { got.set(u, Math.min(3000, s)); this.quietMs.set(u, 0); } else this.quietMs.set(u, s); } this.spokeNow.clear();
    const more = (k, l) => { const v = Math.max(0, ...l.map((u) => got.get(u) || 0)); if (!v) return 0; const t = performance.now(), r = Math.min(v, t - (this.gaveAt.get(k) ?? this.countFrom)); this.gaveAt.set(k, t); return r; }, kick = () => { if (!last) for (const u of this.servers()) this.kick(u); }, asked = !!this.S.asked?.length, over = (a, b) => [ENOUGH, ENOUGH + 5000].some((x) => a < x && b >= x); this.countAt = performance.now();
    const had = this.upMs; this.upMs = up(this.servers()) ? had + more('up', this.servers()) : 0; if (had < 5000 && this.upMs >= 5000) kick(); let n = asked ? 1 : 0;
    if (!asked) delete this.S.askMs; else if (!(this.S.askMs >= ENOUGH + 5000) && up(this.outer.servers)) { const was = this.S.askMs || 0; this.S.askMs = was + more('ask', this.outer.servers); this.later(); if (over(was, this.S.askMs)) { kick(); if (!last) this.answer(); } }
    for (const c of Object.values(this.S.convs)) if (c.creator === this.outer.iid) { if (!this.waiting(c)) { delete c.heldMs; continue; } n++; if (!(c.heldMs >= ENOUGH + 5000) && up([...this.outer.servers, ...(this.current(c)?.servers || [])])) { const was = c.heldMs || 0; c.heldMs = was + more(c.cid, [...this.outer.servers, ...(this.current(c)?.servers || [])]); this.later(c.cid); if (over(was, c.heldMs)) kick(); } }
    this.brisk = (asked && !(this.S.askMs >= ENOUGH + 5000)) || Object.values(this.S.convs).some((c) => c.creator === this.outer.iid && !((c.heldMs || 0) >= ENOUGH + 5000) && this.waiting(c));          // an invitation to a server that is gone waits for days: nobody is asked every two seconds for that
    if (!n) { clearInterval(this.countT); this.countT = 0; }
  }
  isDown(u) { return this.status.get(u) === 'down' && (this.failAt?.get(u) ?? -1) >= (this.wokeAt || 0); }
  /** The newest list that a server has: the group may lie on other servers than the list that I have made now, for I have moved. */
  lastOut(c) { return c.gens.filter((g) => g.head && !this.notOut(g)).sort((a, b) => b.g - a.g)[0]; }
  /** I have the key of a list that another device of mine has just made, and not the list: it is on its way. Five seconds, no more, for that device may be waiting for mine. */
  halfRead(c) {
    if (!c.gens.some((x) => !x.head && Math.abs(this.now() - (x.at || 0)) < 5000 && !x.servers.every((u) => x.end?.[u]))) return false;
    this.keyT ||= setTimeout(() => { this.keyT = 0; if (this.running) for (const u of this.servers()) this.kick(u); }, 5050); this.keyT.unref?.(); return true;
  }
  /** Read since this device last had no network, and not only once: at one of these servers at least, and at all that are not down. ms: how long they have had. After fifteen seconds in all (twenty if none could be read to its end, and the app was not open for five seconds now) it is enough, however often the app has woken or been opened
   *  meanwhile: a server that is never done, or a group where somebody always writes, must not hold back that somebody is taken out. What comes later is settled then. */
  readNow(l, ms = 0) { const some = l.some((u) => this.readSince(u)); return (some && l.every((u) => this.readSince(u) || this.isDown(u))) || (ms >= ENOUGH && (some || this.upMs >= 5000)) || ms >= ENOUGH + 5000; }
  notOut(g) { const b = g?.head && this.S.boxes[g.key]; return !!b?.todo[g.head.b] && !b.have[g.head.b]?.length; }
  /** The number of the list that this is, or that it leads to; null: it is something else. */
  listNo(c, g, h) { if (!c || g.cards || c.creator !== this.outer.iid) return null; if (g.head?.b === h) return g.g; const m = Object.values(c.msgs).find((y) => y.h === h && y.kind === 'next' && y.from === this.outer.iid); return m ? parse(m.body).g : null; }
  /** An invitation to a group of mine: 'wait' as its list does; 'no' when they are not in it any more (in none of the lists, when two have the same number: the one that joins them counts those in both as told). */
  ticketNow(t) { const c = t.cid && this.S.convs[t.cid]; if (!c || c.creator !== this.outer.iid || !this.current(c)) return ''; return this.early(c) ? 'wait' : this.mem(c, t.iid)?.v.in !== false && this.tops(c).some((g) => g.head.members.includes(t.iid)) ? '' : 'no'; }
  /** I started the group, and nobody has looked for so long that its list may be gone from the servers. Who was away when it was made would never see what I write under it, and nobody would be told. A member cannot make
   *  a new list, so theirs does not wait for this. */
  dated(c, g) { const t = this.today(); return c.creator === this.outer.iid && !!g.head.b && !(g.till > t && g.till <= t + M.KEPT); }
  /** So the servers are asked, before the first text goes. Is the list gone, renew() makes a new one and carry() takes the text there. Nothing else is held up meanwhile: one that has the list is enough, and one that
   *  says nothing gets three seconds. One question at a time for each list, and none before the group has been read (no network: no questions); if it fails, the next comes after 2 s, then 4, at most a minute, or when the app wakes. */
  async lives(key, b) {
    const [c, g] = this.genOf(key), looks = this.looks ||= new Map(), was = looks.get(key); if (!c || g.cards || !g.head || this.current(c) !== g || !this.dated(c, g) || !this.allRead(g) || (was && (was.busy || (was.woke === this.wokeAt && performance.now() < was.next))) || !Object.entries(b.todo).some(([h, x]) => x.keep === 0 && !b.have[h]?.length)) return;
    if (b.todo[g.head.b] && !b.have[g.head.b]?.length) { g.till = this.today() + M.KEPT; return; }          // no server has had it yet: it goes out itself, before the text
    const me = { busy: true, woke: this.wokeAt, wait: was && was.woke === this.wokeAt ? Math.min(60_000, was.wait * 2) : 2000 }; looks.set(key, me); try {
      const rd = this.rd(this.cap(c, g)); let heard = 0, best = 0, found; const slow = new Promise((ok) => { found = ok; setTimeout(ok, SLOW); });
      await Promise.race([slow, Promise.all(g.servers.map((u) => this.net(u, 'days', { ...rd, hashes: [g.head.b] }).then((x) => (x.days?.[0] ? Math.max(1, Math.floor(Number(x.days[0][0])) || 1) : 0), () => null).then((n) => { if (n === null) return; heard++; best = Math.max(best, n); if (n) found(); })))]);          // gone is what renew() calls gone, or the text would wait for nothing
      const t = this.today(); if (best) g.till = t + Math.min(M.KEPT, best); else if (heard && c.anew !== undefined && Math.abs(t - c.anew) < 5) g.till = t + 1;          // made anew just now, and gone again: a server that forgets must not hold up what I write
      else if (heard) { (this.S.renew ||= {})[g.key] = 0; await this.renew(false, SLOW); }
    } catch (e) { this.log('renew', e.message); } finally { me.busy = false; me.next = performance.now() + me.wait; }
    const again = () => { if (this.running) for (const u of g.servers) this.kick(u); }; if (this.current(c) === g && this.dated(c, g)) setTimeout(again, me.wait + 20); else { looks.delete(key); again(); }
  }
  /** The list has changed since I wrote: the same words, with the same time, for those who are there now. */
  /** Written to one person (a chat of two without a title), and that person has put others in since: it is mine to say if they are to read it. */
  joined(c, g, to, m) { if (m?.only && to.head?.members.some((i) => !g.head?.members.includes(i))) return true; return c.creator !== this.outer.iid && g.head?.members.length === 2 && (!g.head.title || m?.solo) && to.head?.members.length > 2; }
  /** Written on this device after I had left on another one, which this one did not know: it does not go. What I wrote before I left does. */
  afterBye(c, h) { if (!this.iLeft(c)) return false; const m = Object.values(c.msgs).find((y) => y.h === h && said(y)), t = Math.min(...this.leftAt(c, this.view(c), this.outer.iid, this.current(c).g).map((y) => y.t)); return !!m && m.t > t; }
  carry(key) {
    const [c, g] = this.genOf(key), b = this.S.boxes[key], to = c && !g.cards && this.current(c), stays = (h, why) => { const m = Object.values(c.msgs).find((y) => y.h === h && said(y)); if (!m) return; delete b.todo[h]; m.unsent = why; m.x = Math.max(this.today(), this.own()) + M.LIVES; g.tips = g.tips.filter((y) => y !== m.mid); this.touch(c); if (why === 'more') this.alarm(`What you wrote to ${this.nameOf(c.creator)} has not been sent: more people had come into the chat.`); this.changed(c.cid); };
    if (to && this.out(c)) {          // I have been taken out meanwhile: it goes to nobody, and that is said now and not after ten days of "waiting". My own servers have been read too: no newer list waits there with me in it
      if (this.allRead(g) && this.homeRead()) for (const [h, x] of Object.entries(b.todo)) if (x.keep === 0 && !b.have[h]?.length) stays(h, 'out');
      return;
    }
    if (to && this.iLeft(c)) { if (this.allRead(g) && this.homeRead()) for (const [h, x] of Object.entries(b.todo)) if (x.keep === 0 && !b.have[h]?.length && !this.flying?.has(h) && (to !== g || this.afterBye(c, h))) stays(h, 'left'); return; }
    if (!to || to === g || !(to.g > g.g || (to.g === g.g && g.head)) || !this.allRead(g) || !this.allRead(to) || !this.heard(c)) return;          // (heard: I have said no to them, here or on another device of mine: then nothing of mine goes there)
    for (const [h, x] of Object.entries(b.todo)) if (x.keep === 0 && !b.have[h]?.length && !this.flying?.has(h)) {
      const m = Object.values(c.msgs).find((y) => y.h === h && said(y)); if (!m) continue; if (this.joined(c, g, to, m)) { stays(h, 'more'); continue; } const solo = m.solo || (g.head?.members.length === 2 && !g.head.title); let id; try { id = this.send(c.cid, m.kind, m.body, undefined, m.t); } catch { return; } this.must = true; if (solo) c.msgs[id].solo = true; if (m.only) c.msgs[id].only = m.only;          // stored before it goes: else the old one would be carried again when the app is opened after a kill
      for (const j of this.S.jobs || []) if (j.mid === m.mid) j.mid = id; if (id !== m.mid) c.msgs[id].was = [...(m.was || []), m.mid]; const had = !!c.deleted; delete b.todo[h]; delete b.have[h]; if (id === m.mid) g.tips = g.tips.filter((y) => y !== id); else this.forget(c, m); c.deleted = had; this.touch(c);          // the same id: between two lists with the same number, made at once by two devices of mine. The new one has taken its place already
    }
  }
  /** A change that has several parts (who is in a group: the entry for my devices, the list, the invitations) is stored here before the first of them goes out: if the app is killed in between, the rest goes when it is
   *  opened again. Else the list would say that somebody is in, and nobody would ever invite them. A text is one part, and waits for nothing. */
  async saveFirst() {
    if (this.must) { this.must = false; const p = this.save().catch((e) => this.log('save', e.message)); this.mustQ = new Promise((ok) => { const t = setTimeout(() => { this.alarm('This device does not answer when something is to be stored on it. ' + (this.diskFirst ? 'Nothing leaves before it is stored.' : 'What you write is sent, but it may be gone from here when the page is closed.')); ok(); }, this.saveWait ?? 5000); p.then(() => { clearTimeout(t); ok(); }); }); }          // a store that hangs: some seconds, no more
    await this.mustQ;
  }
  /** A time to try again, at most an hour from now: a clock that was a year ahead must not make it a year. */
  soon(t) { return t > this.now() && t <= this.now() + 3600_000; }
  async flush(url) {
    const still = new Set(), woke = this.wokeAt; for (const c of Object.values(this.S.convs)) if (this.early(c)) still.add(c.cid); else if (c.creator === this.outer.iid && c.gens.length > 1 && this.tops(c).some((g) => this.notOut(g))) try { this.settleOne(c); } catch (e) { if (e.message !== LOCKED) this.log('settle', c.cid, e.message); }
    // A group that had to wait when this round began is not settled, and is not let out in it, although the last server may have been read while the disk or the day was waited for: that is for the next round, which settles it first.
    const later = (cid) => !!cid && (still.has(cid) || this.wokeAt !== woke), held1 = (key, h) => { const [c, g] = this.genOf(key); return !!c && later(c.cid) && !this.S.boxes[key].have[h]?.length && (this.S.boxes[key].todo[h]?.keep !== 0 ? this.listNo(c, g, h) !== null : c.creator === this.outer.iid && !!this.notOut(g)); };
    let n = 0; const held = new Set(Object.entries(this.S.boxes).flatMap(([k, b]) => { const [cid] = this.genOf(k); return !cid || this.heard(cid) ? [] : Object.entries(b.todo).filter(([h, x]) => this.waits(k, h, x)).map(([, x]) => x); })), told = this.srvDay() ?? (Object.values(this.S.boxes).some((b) => Object.values(b.todo).some((x) => x.keep === 0 && x.to.includes(url) && !held.has(x))) ? await this.askDay(url) : null), day = told ?? this.today();          // what waits because of a no when the round begins asks no server for the day, and is in this round not given up by this device's clock alone, which may be wrong
    const old = (key, h, x) => { if (x.keep === 0) return false; const [c, g] = this.genOf(key), no = this.listNo(c, g, h); return no !== null && no < this.current(c)?.g; };
    for (const last of [false, true]) for (const [key, b] of Object.entries(this.S.boxes)) {          // what leads to an older list of mine goes last: nobody shall write there before they see the newest
      if (last && !Object.entries(b.todo).some(([h, x]) => old(key, h, x))) continue;
      await this.saveFirst(); if (this.serversOf(key).includes(url)) this.stale(key, b, day, told === null ? held : null); this.lives(key, b); this.carry(key); await this.saveFirst(); const l = Object.entries(b.todo).filter(([h, x]) => this.due1(x, url) && !this.waits(key, h, x) && !held1(key, h) && (last || !old(key, h, x))); let i = 0;
      while (i < l.length) {
        const part = []; let size = 0; while (i < l.length && part.length < 100 && (part.length === 0 || size + l[i][1].blob.length < 900_000)) { const y = l[i++]; if (this.waits(key, ...y) || held1(key, y[0])) continue; size += y[1].blob.length; part.push(y); } if (!part.length) continue;          // asked again for each part: a no can have been said, or the app have woken, while the one before it was on its way
        const fresh = part.filter(([h, x]) => x.keep === 0 && !b.have[h]?.length).map(([h]) => h), ab = fresh.length ? new AbortController() : null, fly = (this.flying ||= new Map()); if (ab) (this.lets ||= new Set()).add(ab); for (const h of fresh) fly.set(h, (fly.get(h) || 0) + 1);
        try {
        const send = async (part) => { const blobs = part.map(([, x]) => x.blob); if (key === 'self') await this.authed(url, 'selfput', { blobs }); else { const [c, g] = this.genOf(key), cap = this.cap(c, g); await this.put(url, cap, blobs, part.map(([, x]) => (x.keep ? [M.KEPT, 1] : [Math.min(M.LIVES, Math.max(1, this.leftOf(x, day))), 0])), part.some(([h, x]) => x.ring && (!b.have[h]?.length || this.now() - x.ring < 30_000)) ? { ring: true, mute: this.ringers().map(([, v]) => this.ringId(v.id, url)) } : {}, ab ? { signal: ab.signal } : undefined); } };          // not at a server that hears of it long after the other: it has been read, or has rung
        // One that a server refuses must not hold up the others: then each goes by itself, and what is refused alone waits an hour there. It is not thrown away: a server could say so of anything.
        const took = []; try { await send(part); took.push(...part); } catch (e) {
          if (!refused(e)) throw e; let ill = 0; for (const one of [...part].sort(([, a], [, b]) => (a.ill?.[url] || 0) - (b.ill?.[url] || 0))) try { if (ill >= 3) { (one[1].no ||= {})[url] = this.now() + 60_000; continue; } if (this.waits(key, ...one) || held1(key, one[0])) continue; if (part.length > 1) await send([one]); else throw e; took.push(one); } catch (e) { if (!refused(e)) throw e; const x = one[1], own = e.code === 'broken', n = own ? ((x.ill ||= {})[url] = (x.ill[url] || 0) + 1) : 0; if (own) ill++; if (n === 5) this.alarm(`${url} has a fault of its own and cannot store what I send. It is tried again.`); if (!own && !x.no?.[url]) this.alarm(`Something could not be stored at ${url}: it is refused there. It is tried again each hour; everything else goes on.`); (x.no ||= {})[url] = this.now() + (own ? Math.min(60_000 * n, 300_000) : 3600_000); }          // its own mishap: soon again, and nothing to tell before the fifth time. After three in a row the others wait a minute untried, and come first then
        }
        if (took.length) for (const x of Object.values(b.todo)) if (x.ill?.[url] && x.no) delete x.no[url];          // it is well again
        for (const [h, x] of took) { if (x.ring && !b.have[h]?.length) x.ring = this.now(); if (x.keep === 0 && x.first === undefined) { x.first = Math.max(day, this.own()); const m = Object.values(this.genOf(key)[0]?.msgs || {}).find((y) => y.h === h); if (m) { m.x = x.first + M.LIVES; if (m.kind === 'text' || m.kind === 'file') this.wrote(this.genOf(key)[0]); } } this.got(b, h, url, key); x.to = x.to.filter((u) => u !== url); if (!x.to.length) delete b.todo[h]; n++; }
        } finally { if (ab) this.lets.delete(ab); for (const h of fresh) { const k = fly.get(h) - 1; if (k > 0) fly.set(h, k); else fly.delete(h); } }
        this.changed(this.genOf(key)[0]?.cid);
      }
    }
    await this.saveFirst(); for (const t of this.S.tickets.filter((t) => t.url === url && !this.raw?.has(t) && !this.soon(t.next))) {
      const now = this.ticketNow(t); if (now === 'wait' || (later(t.cid) && this.S.convs[t.cid]?.creator === this.outer.iid)) continue; const blob = now === 'no' ? null : this.ticketBlob(t); if (!blob) { this.S.tickets = this.S.tickets.filter((x) => x !== t); this.changed(); continue; }
      try { const a = await this.net(url, 'ticket', { iid: t.iid, blob, ...(t.quiet ? { quiet: true } : {}) }); if (a.moved) { const k = M.readCard(unb64u(a.moved)); if (b64u(k.iid) === t.iid) { this.putCard(k.bytes); for (const u of k.servers) if (!(t.tried ||= [t.url]).includes(u)) { t.tried.push(u); this.S.tickets.push(this.fresh1({ ...t, url: u })); } this.ensure(); } } } catch (e) {
        if (!refused(e) && !['none', 'full'].includes(e.code)) throw e; t.first ||= this.now();
        if (this.now() - t.first < 14 * 86400_000) { t.next = this.now() + Math.min(3600_000, 5000 * 2 ** (t.n = (t.n || 0) + 1)); this.changed(); if (t.n === 1 && !t.quiet) this.alarm(`An invitation to ${this.nameOf(t.iid)} has not come through at ${url} yet (${why(e)}). It is tried again.`); continue; }
        if (!t.quiet) this.alarm(`${this.nameOf(t.iid)} could not be reached at ${url} (${why(e)}).`); if (t.cid && this.S.convs[t.cid]) (this.S.convs[t.cid].missed ||= {})[t.iid] = 1;
      }
      this.S.tickets = this.S.tickets.filter((x) => x !== t); n++; this.changed();
    }
    if (this.wokeAt !== woke || [...still].some((cid) => this.S.convs[cid] && !this.early(this.S.convs[cid]))) this.kick(url); return n;
  }
  // ---------- ten days (SPEC 4.2) ----------
  /** The day it is by the home servers that have answered within the hour (the earlier one, if they differ); null: none has. What one said before a phone slept for five days says nothing about today,
   *  and one that is down must not keep everything alive. */
  srvDay() { const now = this.now(), l = this.outer.servers.map((u) => this.srvDays.get(u)).filter((x) => x && Math.abs(now - x.at) < 3600_000).map((x) => x.d), own = this.own(); return l.length ? l.reduce((a, b) => (Math.abs(b - own) < Math.abs(a - own) || (Math.abs(b - own) === Math.abs(a - own) && b < a) ? b : a)) : null; }
  /** The day by this device's own clock. A server can be wrong, for a moment or on purpose: nothing is deleted or given up on its word alone, only when both say so. */
  own() { return Math.floor(this.now() / DAY); }
  /** What I say of myself ("read that day"): the earlier of the two clocks. How long I have been away: by the later. So a server that says a wrong day once can cost me a question, and never save me one. */
  sureDay() { const s = this.srvDay(); return s === null ? null : Math.min(s, this.own()); }
  today() { return this.srvDay() ?? Math.floor(this.now() / DAY); }
  /** Before anything that waits is sent or given up: the day by the server it goes to, when no home server has told it yet. This device's clock may have been set wrong while the app was closed. It is
   *  believed only about what is on its way to that very server: another person's server must not decide over anything else. */
  async askDay(url) { const m = this.guests ||= new Map(), g = m.get(url); if (g && Math.abs(this.now() - g.at) < 3600_000) return g.d; const { now } = await this.net(url, 'info', {}); if (!Number.isFinite(now)) return null; m.set(url, { d: Math.floor(now / DAY), at: this.now() }); return m.get(url).d; }
  leftOf(x, day) { return x.first === undefined ? M.LIVES : M.LIVES - (day - x.first); }
  /** What was written here and has not come out: a text that has been on one server for its ten days is not laid on the other; one that has waited longer than that for the first is not sent, and says so.
   *  Waited: by the day as it was known then and is known now, AND by this device's clock alone, for either can have been wrong at one of the two times. */
  stale(key, b, day, held = null) {
    if (key === 'self') return;          // what I have changed for my other devices is no text: it goes out however late it is
    for (const [h, x] of Object.entries(b.todo)) {
      if (held?.has(x) || x.keep !== 0 || (x.first === undefined ? day - x.at <= M.LIVES || this.own() - x.own <= M.LIVES : this.leftOf(x, day) >= 1 || this.own() - x.own <= M.LIVES)) continue; delete b.todo[h]; if (x.first !== undefined) continue;
      const [c, g] = this.genOf(key), m = c && Object.values(c.msgs).find((y) => y.h === h); if (m) { m.unsent = true; m.x = Math.max(day, this.own()) + M.LIVES; g.tips = g.tips.filter((y) => y !== m.mid); this.touch(c); }
    }
  }
  /** Its last day has passed: by the home servers AND by this device's clock, so that neither alone can empty a device. When no server has answered for a minute (no network; measured
   *  without the clock, which may just have been set wrong), the own clock is enough ten days later, when this device has seen three new days (by that clock) begin since it last heard a server: a clock set a month ahead
   *  for an hour must not empty it. */
  over(m) { const s = this.srvDay(), own = Math.floor(this.now() / DAY); return s === null ? own > m.x + M.LIVES && this.S.alone?.n > 2 && performance.now() - this.heardAt > this.aloneMs : s > m.x && own > m.x; }
  /** A text of mine that no server has had. It is not deleted before stale() has said that it was not sent: the one who wrote it would not know that nobody has read it. */
  unheard(m) { const x = m.from === this.outer.iid && m.h && this.S.boxes[m.g]?.todo[m.h]; return !!x && x.first === undefined; }
  sweep() {
    if (!this.S) return; const s = this.srvDay(), own = this.own(), al = this.S.alone; let gone = false; if (s !== null) { delete this.S.alone; if (al?.n) this.changed(); } else if (!al || own !== al.d) { this.S.alone = { d: own, n: al && own > al.d ? al.n + 1 : 0 }; if (this.S.alone.n) this.changed(); }
    for (const c of Object.values(this.S.convs)) {
      // One too far away: noted with a clock that was ahead.
      let n = 0; for (const m of Object.values(c.msgs)) { if (M.kept(m.kind) || this.unheard(m)) continue; const top = Math.max(s ?? 0, this.own()) + M.LIVES; if (s !== null && m.x > top) { m.x = top; n++; continue; } if (this.over(m) || (m.from !== this.outer.iid && this.tooOld(m.t))) { this.forget(c, m); n++; } }
      for (const g of c.gens) n += this.sweepWait(c, g);
      for (const g of c.gens) for (const [id, y] of Object.entries(g.lost)) if (y.t ? this.past(y.t) : this.now() - y.at > M.KEPT * DAY) { delete g.lost[id]; delete g.named[id]; if (y.t) c.deleted = true; n++; }
      if (s !== null) for (const [id, d] of Object.entries(c.dead || {})) if (s - d > M.KEPT) { delete c.dead[id]; n++; } if (n) { this.touch(c); gone = true; }
    }
    if (gone) this.onchange();          // the screen too, though nothing has come
  }
  /** Written so long ago that it has been deleted everywhere: by a home server's day only. Until one has told it, nothing is judged old: a wrong clock would throw away what is new. */
  tooOld(t) { return this.past(t, 2 * M.LIVES); }
  past(t, n = M.LIVES) { const s = this.srvDay(); return s !== null && Math.min(s, this.own()) - Math.floor(t / DAY) > n; }
  /** One message goes, with all that this device knows of it. Its id is remembered for a while: a server that was down may still have it. */
  forget(c, m) {          // (whoever calls this says touch(c) after)
    if (m.from !== this.outer.iid) c.spoke = true;          // they have written here once: canCall
    const hid = !!c.bye && this.view(c).hid.has(m.mid);          // what others wrote after I had left was never read, nor counted
    const g = c.gens.find((x) => x.key === m.g), b = this.S.boxes[m.g]; for (const h of new Set([...(m.b || []), ...(m.h ? [m.h] : [])])) { if (b) { delete b.have[h]; delete b.part[h]; delete b.todo[h]; } if (g?.aft) delete g.aft[h]; if (g?.late) delete g.late[h]; }
    if (g) { g.tips = g.tips.filter((x) => x !== m.mid); delete g.named[m.mid]; } if (this.S.jobs) this.S.jobs = this.S.jobs.filter((j) => j.mid !== m.mid); if (c.msgs[m.mid] && !hid && m.from !== this.outer.iid && ['text', 'file', 'leave', 'next'].includes(m.kind) && (m.shown ?? m.t) <= (this.S.self['read/' + c.cid]?.v.t || 0)) { const k = Math.floor(m.t / DAY); for (const w of ['went', ...(MADE.has(m.kind) ? ['wentMade'] : [])]) { (c[w] ||= {})[k] = (c[w][k] || 0) + 1; for (const x of Object.keys(c[w])) if (x < this.today() - 40) delete c[w][x]; } } delete c.msgs[m.mid]; (c.dead ||= {})[m.mid] = this.today(); c.deleted = true;
  }
  /** What says who is in a conversation lives sixty days at the servers, and whoever opens the app lays it again when less than thirty are left. Only in the newest generation: the old ones go. If a head is
   *  gone everywhere (nobody was here for sixty days), the creator's app begins a new generation: a new device could not read the old one. */
  async renew(all = false, slow = 0) {
    if (!this.running || this.renewing || this.srvDay() === null) return; this.renewing = true; this.askAll();
    try {
      const t = this.today(), next = this.S.renew ||= {};
      for (const c of Object.values(this.S.convs)) for (const g of this.heard(c) && !this.out(c) ? this.tops(c) : []) {
        if (!all && next[g.key] > t && next[g.key] <= t + M.KEPT) continue; const up = g.servers.filter((u) => this.level?.has(u)); if (!up.length) continue;          // one that is down, perhaps for good, must not let the other one forget who is here
        try {
          const cap = this.cap(c, g), rd = this.rd(cap), list = [...(g.head.b ? [g.head.b] : []), ...Object.values(c.msgs).filter((m) => m.g === g.key && M.kept(m.kind) && m.b?.length).map((m) => m.b[0])].slice(0, 200), at = new Map();
          for (const u of up) try { const q = this.net(u, 'days', { ...rd, hashes: list }), { days } = await (slow ? Promise.race([q, new Promise((_, no) => { setTimeout(() => no(new Error('slow')), slow); })]) : q); at.set(u, days); } catch (e) { this.log('renew', u, e.message); }
          if (!at.size) continue; const there = [...at.keys()], left = Math.max(...there.map((u) => Number(at.get(u)[0]?.[0]) || 0)); if (g.head.b && left > 0) g.till = t + Math.min(M.KEPT, left);
          if (c.creator === this.outer.iid && (!g.head.b || there.every((u) => !at.get(u)[0]))) {
            if (!this.homeRead() || (this.unknown(c) && c.gens.some((x) => !x.head && this.now() - (x.at || 0) < 60_000))) continue;          // another device of mine may have changed the group: its word is read first, and its list if there still is one
            if (c.anew !== undefined && Math.abs(t - c.anew) < 5) continue; c.anew = t; this.regen(c, g.head.members, g.head.title, true); next[g.key] = t + M.KEPT; this.changed(c.cid); continue; }
          if (c.creator !== this.outer.iid && g.head.b && there.every((u) => !at.get(u)[0])) { this.ask(c); next[g.key] = t + 1; continue; }          // nobody has laid it again for sixty days: they have gone on without me, or nobody is there
          let missed = false; for (const [i, h] of list.entries()) {
            const need = there.filter((u) => !(at.get(u)[i]?.[0] >= M.KEPT / 2)), from = there.filter((u) => at.get(u)[i]); let blobs; if (need.length) for (const u of from) try { const x = await this.net(u, 'get', { ...rd, hashes: [h] }); if (x.blobs.length === 1 && bh(unb64u(x.blobs[0])) === h) { blobs = x.blobs; break; } } catch (e) { this.log('renew', u, e.message); }          // one that says it has it and does not give it: the next is asked
            if (need.length && !blobs) { if (from.length) missed = true; continue; } if (!blobs) continue; for (const u of need) try { await this.put(u, cap, blobs, [[M.KEPT, 1]]); } catch (e) { missed = true; this.log('renew', u, e.message); } this.renewed = (this.renewed || 0) + 1;
          }
          if (await this.renewCards(c, g, there)) missed = true;
          next[g.key] = missed || there.length < g.servers.length ? t + 1 : t + 1 + Math.floor(Math.random() * 10); this.changed(c.cid);
        } catch (e) { this.log('renew', c.cid, e.message); }
      }
      for (const c of Object.values(this.S.convs)) {          // I have the key to a generation newer than any list I have, and its box is empty, and stays so: a new device of one who was away, or an answer that gave me a list which has died. (An older list that I do have says nothing: who has been taken out can keep it alive.)
        const g = c.gens.at(-1); if (!g || c.creator === this.outer.iid || !this.heard(c) || (this.current(c) && !this.unknown(c)) || !g.servers.some((u) => this.level?.has(u)) || !g.servers.every((u) => this.level?.has(u) || this.status.get(u) === 'down')) { delete c.empty; continue; } c.empty ||= this.now(); if (all || this.now() - c.empty > 60_000) this.ask(c);
      }
      for (const k of Object.keys(next)) if (!this.gidx.has(k)) delete next[k];
    } finally { this.renewing = false; }
  }
  // ---- the list of who is there (SPEC 5.5) ----
  /** The box of a conversation's cards, for all that sends and copies: like a generation that nobody polls. */
  cardBox(c, g) { const key = c.cid.slice(0, 16) + '/cards/' + b64u(H('gen', unb64u(g.head.kc))).slice(0, 16); if (!this.gidx.has(key)) { this.gidx.set(key, [c, { key, servers: g.servers, cards: 1 }]); (this.caps ||= new Map()).set(key, M.cardCaps(unb64u(g.head.kc))); } return this.gidx.get(key)[1]; }
  /** The cards that the head names and that I have not: asked for by their checksums, so that nothing else in that box is ever fetched. What their owners wrote waits so long. */
  async getCards(c, g) {
    const busy = this.fetching ||= new Set(); if (!g.head?.lack?.length || busy.has(g.key) || !this.running || !this.heard(c)) return; const w8 = (this.cardWait ||= new Map()), had = w8.get(g.key); if (had?.run === this.run && had.n === g.head.lack.length && performance.now() < had.at) return; busy.add(g.key); let n = 0, heard = false;
    try {
      const x = this.cardBox(c, g), rd = this.rd(this.cap(c, x));
      for (const u of [...g.servers].sort(() => Math.random() - 0.5)) for (let l = [...g.head.lack]; l.length;) {
        const part = l.splice(0, 30), by = new Map(part.map((i) => [g.head.cards[i][1], i])); let blobs; try { ({ blobs } = await this.net(u, 'get', { ...rd, hashes: [...by.keys()] })); heard = true; } catch (e) { this.log('cards', u, e.message); break; }
        let t = Date.now(); for (const b of blobs) { if (Date.now() - t > 25) { await breathe(); if (this.gone || !this.running) return; t = Date.now(); } const raw = unb64u(b), i = by.get(bh(raw)); if (!i) continue; by.delete(bh(raw)); n++; g.head.lack = g.head.lack.filter((y) => y !== i); try { const k = M.openCard(unb64u(g.head.cards[i][0]), raw); if (b64u(k.iid) !== i) throw new Error('another card than the head says'); this.keepCard(k.bytes); } catch (e) { this.log('a card', e.message); } }
      }
      if (n) { const w = g.wait; g.wait = []; this.readAll(c, g, w); this.touch(c); this.stir(); if (c.creator === this.outer.iid) this.settleSoon(); }
      if (!g.head.lack.length) w8.delete(g.key); else { const same = had?.run === this.run && had.n === g.head.lack.length, wait = same ? Math.min(!heard ? 15_000 : g === c.gens.at(-1) ? 600_000 : 3600_000, had.wait * 2) : 1000; w8.set(g.key, { run: this.run, n: g.head.lack.length, wait, at: performance.now() + wait }); }          // one that a server answers, and has not, is asked for less and less often
    } finally { busy.delete(g.key); }
  }
  /** Laid again by any member, as the head is: from the card itself, or, if I have a newer one, from a server that still has the one that the head names: that may be the only one left. */
  async renewCards(c, g, there) {
    const x = this.cardBox(c, g), cap = this.cap(c, x), rd = this.rd(cap), l = Object.entries(g.head.cards), hs = l.map(([, [, h]]) => h), at = new Map(); for (const u of there) try { const { days } = await this.net(u, 'days', { ...rd, hashes: hs }); if (Array.isArray(days)) at.set(u, days); } catch (e) { this.log('renew cards', u, e.message); }
    let missed = at.size < there.length; there = [...at.keys()]; for (const u of there) for (let i = 0; i < l.length; i += 30) {
      const blobs = []; for (let j = i; j < Math.min(i + 30, l.length); j++) {
        if (at.get(u)[j]?.[0] >= M.KEPT / 2) continue; const [iid, [k, h]] = l[j], own = this.cardOf(iid), b = own && M.cardBlob(unb64u(k), own.bytes); if (b && bh(b) === h) { blobs.push(b64u(b)); continue; }
        const from = there.filter((v) => at.get(v)[j]); let r = null; for (const v of from) try { const x = (await this.net(v, 'get', { ...rd, hashes: [h] })).blobs; if (x.length === 1 && bh(unb64u(x[0])) === h) { r = x[0]; break; } } catch (e) { this.log('renew cards', v, e.message); }          // one that says it has it and does not give it: the next is asked
        if (r) blobs.push(r); else if (from.length) missed = true;
      }
      if (blobs.length) try { await this.put(u, cap, blobs, blobs.map(() => [M.KEPT, 1])); this.renewed = (this.renewed || 0) + blobs.length; } catch (e) { missed = true; this.log('renew cards', u, e.message); }
    }
    return missed;
  }
  /** Who stays gets the key of the new generation in the old one, in the order of the old list without those who are out, and without the creator. */
  staying(c, g, out) { return g.head.members.filter((i) => i !== c.creator && !out.includes(i)); }
  nextBody(c, x, to, out) { const w = this.used; return J({ g: to.g, out, keys: this.staying(c, x, out).map((i) => (w?.G === to.G && w.keys.get(x.key + i)) || b64u(M.makeKey(this.cap(c, x).addr, { ...to, G: unb64u(to.G) }, this.cardOf(i)))) }); }
  follow(c, g, body) {
    const b = parse(body); if (!b.keys || c.creator === this.outer.iid || !(b.g > g.g)) return; const w = b.keys[this.staying(c, g, b.out).indexOf(this.outer.iid)]; if (!w) return;
    try { const { G, title, servers } = M.openKey(this.me, this.cap(c, g).addr, b.g, unb64u(w)), k = 'conv/' + c.cid + '/' + b64u(H('gen', G)).slice(0, 22); if (this.S.self[k] || !servers.every((u) => this.callable(u))) return; this.setSelf(k, { r: c.r, g: b.g, G: b64u(G), creator: c.creator, title, servers }); } catch (e) { this.log('a key is refused:', e.message); }
  }
  /** The last day that I know I was up to date here: when this device read the newest generation to its end, or when another device of mine says that it had read all ("awake"). */
  upTo(c) {
    const a = this.S.self.awake?.v, r = Math.max(c.read ?? -1, Number.isSafeInteger(a?.day) && Array.isArray(a.read) && a.read.includes(c.cid) ? a.day : -1); if (r >= 0) return r;
    const h = this.current(c)?.head; return h ? Math.floor(h.t / DAY) : -1;          // nobody has noted a day (the app was closed before it had read to the end): then I know what the creator signed, that I was in the day the list was made
  }
  /** Have I been away for so long that a "next" may have come and gone? What lies in the box is no answer: whoever has been taken out can still write there, and keep the old group alive for me alone. So the
   *  creator is asked, and until the answer comes nothing is written there. */
  away(c, n = M.AWAY) { if (c.creator === this.outer.iid || !this.S.self) return false; const u = this.upTo(c); return u >= 0 && Math.max(this.today(), this.own()) - u > n; }
  /** My own store has been read, as far as the servers answer: another device of mine may have been awake, or answered already. */
  homeRead() { const l = this.outer.servers; return l.some((u) => this.level?.has(u)) && l.every((u) => this.level?.has(u) || this.status.get(u) === 'down'); }
  /** The one who started this has said that there is a newer list, and I have not even the key to it: the invitation is late, or lost (a full inbox; a server that keeps it back). What I need is the ticket, and the
   *  answer brings it. Not for the first minute: mostly it is just on its way. */
  noKey(c) { const g = c.gens.at(-1); if (!g || c.creator === this.outer.iid || !this.view(c).next.some((m) => m.to > g.g)) { delete c.named; return false; } c.named ||= this.now(); return this.now() - c.named > 60_000; }
  /** I have left, and the newest list still has me in it an hour after it was made: the creator's app was away for so long that my "leave" was gone from the servers. It is said once more, in that list. */
  leaveAgain() { for (const c of Object.values(this.S.convs)) { const g = this.current(c); if (g && c.creator !== this.outer.iid && this.heard(c) && this.now() - g.head.t > 3600_000 && this.allRead(g) && !this.unknown(c) && !this.out(c) && this.iLeft(c) && !this.view(c).left.some((m) => m.from === this.outer.iid && m.g === g.key)) try { this.send(c.cid, 'leave', '', g); } catch (e) { this.log('leave', c.cid, e.message); } } }
  askAll() { if (this.running && this.homeRead()) this.leaveAgain(); if (this.running && (this.homeRead() || (performance.now() - this.wokeMs > ENOUGH + 5000 && this.outer.servers.some((u) => this.status.get(u) === 'up')))) for (const c of Object.values(this.S.convs)) if (this.heard(c) && (this.away(c) || (this.away(c, M.ASK) && !c.q) || this.noKey(c))) this.ask(c); }          // early, from day 35, though I can still write: once, not every day. One of two servers can be gone for good, and then nobody can say that they have read everything; so the question goes out in time, and nobody notices. A home server that is never done has twenty seconds, then I ask all the same: that costs one question at most
  /** All is read: what this device can say for the others of mine: which conversations were read to their end this day. It names those that WERE: one that it does not know, or has not heard
   *  my yes to, is then not among them, and that costs a question, no more. Every ten days, at most once a day. */
  awake() {
    const t = this.sureDay(); if (t === null || !this.outer.servers.every((u) => this.level?.has(u))) return; const l = Object.values(this.S.convs).filter((c) => c.creator !== this.outer.iid && this.heard(c) && !this.out(c) && !this.iLeft(c)), read = [];          // of a chat that I am out of I say nothing: another device of mine would believe that it is in
    for (const c of l) if (c.read === t) { if (!this.view(c).next.some((m) => m.to > c.gens.at(-1)?.g)) read.push(c.cid); /* there is a newer list, and I have no key to it */ } else if (!this.away(c) && c.gens.at(-1)?.servers.some((u) => this.level.has(u))) return;          // soon read; or not to be read today: of that one I say nothing
    const a = this.S.self.awake?.v; if (!a || t - a.day >= 10 || (t > a.day && read.some((i) => !a.read?.includes(i)))) this.setSelf('awake', { day: t, read });
  }
  more(c) { if (c.asked !== undefined && c.again !== c.asked) { c.again = c.asked; delete c.asked; } }
  /** At most once a day, and once more when an answer has come that does not help; not once for each answer, or whoever began the group could keep my app asking. The number stays the same until it is answered, but for 25 days at most: an answer counts from the day its number was made, and must not be too old when it is written.
   *  Whoever is out does not ask, unless they hold the key of a newer list that they cannot read: then they have been added again, and that list may no longer be the newest. And only once in 25 days for the list that they were taken out of: whoever began the group can send such a key at will, and sees by the question that somebody is awake. */
  ask(c) {
    const t = this.sureDay() ?? this.today(), k = this.cardOf(c.creator); if (!k || c.asked === t || (this.out(c) && (!this.unknown(c) || (c.qo?.g === this.current(c).key && t - c.qo.t <= M.AWAY / 2)))) return; c.asked = t; if (this.out(c)) c.qo = { g: this.current(c).key, t }; if (!c.q || !(t - c.qd <= M.AWAY / 2)) { c.q = b64u(P.randomBytes(16)); c.qd = t; } const blob = b64u(M.makeAsk(this.me, this.cardBytes, unb64u(c.cid), unb64u(c.q), k));
    for (const url of k.servers) this.S.tickets.push(this.fresh1({ url, iid: c.creator, blob })); this.changed(c.cid); for (const u of k.servers) this.kick(u); this.ensure();
  }
  /** What else can lie in the inbox: a question, or the answer to one of mine. -> undefined: neither */
  asks(blob) {          // an answer is written after its question, and nobody says how long after: it can have lain in the inbox for ninety days. So it counts from the day of the question
    let q; try {
      q = M.readAsk(this.me, blob); const e = { cid: b64u(q.cid), q: b64u(q.q), i: b64u(q.card.iid), card: b64u(q.card.bytes), at: this.now() }, c = this.S.convs[e.cid], l = this.S.asked ||= []; if (c ? c.creator !== this.outer.iid || !(!this.readHome() || !this.current(c) || this.unread(c) || this.tops(c).some((g) => g.head.members.includes(e.i)) || this.wasIn(c, e.i)) : this.readHome()) return null;          // from nobody in a group of mine: not kept, or many of them would push out the one that is
      if (!l.some((x) => x.q === e.q && x.i === e.i && x.cid === e.cid)) l.push(e); const own = l.filter((x) => x.i === e.i && x.cid === e.cid); if (own.length > 3) l.splice(l.indexOf(own[0]), 1); if (l.length > 1000) l.shift(); this.changed(); return null;
    } catch { /* not a question */ }
    try { q = M.readAnswer(this.me, blob); } catch { return undefined; } const c = this.S.convs[b64u(q.cid)], k0 = c && this.cardOf(c.creator);
    if (c && this.heard(c) && c.creator !== this.outer.iid && c.q !== b64u(q.q) && c.qa !== b64u(q.q) && k0 && q.good(k0)) return { wait: c.cid + '/answer', g: this.today(), most: 4 };          // the answer to another device of mine, which reads the same inbox: it stays there for that one. The newest four of a group, so they do not pile up
    if (!c?.q || c.q !== b64u(q.q) || !this.cardOf(c.creator) || !q.good(this.cardOf(c.creator))) return null;
    let t; try { t = M.readTicket(this.me, q.ticket); } catch { return null; } if (!eq(t.cid, q.cid)) return null; const k = this.inbox(q.ticket); if (!k) return k; c.qa = c.q; delete c.q; this.more(c); c.read = Math.max(c.read ?? -1, c.qd ?? -1); this.touch(c); if (this.away(c)) setTimeout(() => this.askAll(), 0); return k;
  }
  readHome() { return this.readNow(this.outer.servers, this.S.askMs); }
  /** Has this person been in it, as far as I know? */
  wasIn(c, i) { return !!this.mem(c, i) || c.gens.some((g) => g.head?.members.includes(i)); }
  /** A question that nobody can answer yet: my list is not read, or whoever asks is out by it, but was in once. Another device of mine may have taken them in again without a network, and lays its list soon: so it is kept for a day. */
  maybeIn({ cid, i, at }) {
    const c = this.S.convs[cid]; if (!c || c.creator !== this.outer.iid) return false; if (!this.current(c) || this.unread(c)) return true;
    return this.wasIn(c, i) && (!this.tops(c).some((g) => g.head.members.includes(i)) || this.mem(c, i)?.v.in === false) && Math.abs(this.now() - (at || 0)) < DAY;
  }
  /** A list that an older version of this app has read: what the group is for was passed over then, and nothing reads that list again. So it is read once more, at the start and then every five minutes, until a server gives it, or all have answered and none has it any more. */
  async aboutLate() {
    if (this.lateAbout) return; this.lateAbout = true;
    try { for (const c of Object.values(this.S.convs)) { const g = this.current(c), h = g?.head; if (!h?.b || !h.title || h.about !== undefined || !this.heard(c)) continue; let all = true, about;
      for (const u of g.servers) try { const cap = this.cap(c, g), { blobs } = await this.net(u, 'get', { ...this.rd(cap), hashes: [h.b] }), b = blobs[0] && unb64u(blobs[0]); if (b && bh(b) === h.b) { about = cutAbout(parse(M.openMsg(cap, b).body).about); break; } } catch (e) { all = false; this.log('about', u, e.message); }
      if (!this.running) return; if (about === undefined && !all) continue; h.about = about || ''; this.touch(c); this.changed(c.cid); this.onchange(); }
    } catch (e) { this.log('about', e.message); /* nobody waits for it: an error that got out would end a program */ } finally { this.lateAbout = false; }
  }
  /** Questions are answered when this device has read its own store: it may have been away itself. Only a member gets an answer, at most five a day; to anybody else, nothing at all. */
  answer() {
    if (!this.S.asked?.length) return; this.count(); if (!this.readHome() || this.S.asked.every((e) => this.maybeIn(e))) return; const had = this.S.told2 ||= {}, t = this.today(); for (const k of Object.keys(had)) if (had[k][0] < t) delete had[k];
    const now = new Map(); for (const e of this.S.asked.splice(0).reverse()) { const { cid, q, i, card } = e;          // the newest first: who has been away for long has asked many times, and only the last question still counts there
      const c = this.S.convs[cid], g = c && (this.tops(c).find((x) => x.head.members.includes(i)) || this.current(c)), n = had[cid + i] || [t]; if (this.maybeIn(e)) { this.S.asked.unshift(e); continue; }          // another device of mine has made a newer list, and I have its key only: somebody may be out. The question waits
      if (!g || c.creator !== this.outer.iid || i === c.creator || !g.head.members.includes(i) || this.mem(c, i)?.v.in === false || n.length > 5 || n.includes(q) || now.get(cid + i) > 2) continue; had[cid + i] = [...n, q]; now.set(cid + i, (now.get(cid + i) || 0) + 1);          // three of what lies there at once: the old questions of one who was away for long must not use up the five of the day, for the one that counts may come only now
                // (each question lies at both servers)
      this.keepCard(unb64u(card));
      const k = this.cardOf(i), ticket = M.makeTicket(this.me, this.cardBytes, { r: unb64u(c.r), g: g.g, G: unb64u(g.G), title: g.title, servers: g.servers }, k), blob = b64u(M.makeAnswer(this.me, unb64u(cid), unb64u(q), ticket, k)); for (const url of k.servers) this.S.tickets.push(this.fresh1({ url, iid: i, blob }));
      for (const o of c.gens) if (o.head?.members.includes(i) && o.g < g.g && this.endOf(c, o) >= t - M.LIVES) this.invite(c, o, k, true);          // the ways from list to list are gone after sixty days, but what was written in the last ten may lie in a list before the newest
      for (const u of k.servers) this.kick(u);
    }
    this.changed(); this.ensure();
  }
  /** The day when a list was followed by a newer one: after it nobody has written there. */
  endOf(c, g) { const l = c.gens.filter((x) => x.head && x.g > g.g).map((x) => x.head.t); return l.length ? Math.floor(Math.min(...l) / DAY) : Infinity; }
  /** An invitation is made when it is sent: a hundred at once would let the page stand still. */
  /** quiet: for one who stays, and reads the same in the old box if its server is honest. No phone rings for it, and nobody is told when it does not get through. */
  invite(c, g, k, quiet = false) { for (const url of k.servers) this.S.tickets.push(this.fresh1({ url, iid: b64u(k.iid), cid: c.cid, gen: g.key, ...(quiet ? { quiet: true } : {}) })); }
  ticketBlob(t) {
    if (t.blob) return t.blob; const [c, g] = this.genOf(t.gen), k = this.cardOf(t.iid); if (!g || !k) return null; const blob = b64u(M.makeTicket(this.me, this.cardBytes, { r: unb64u(c.r), g: g.g, G: unb64u(g.G), title: g.title, servers: g.servers }, k));
    for (const x of this.S.tickets) if (x.gen === t.gen && x.iid === t.iid) x.blob = blob; return blob;
  }
  /** The keys for those who stay, made beforehand and a few at a time. gen() and "next" take them if nothing has changed meanwhile; else they make their own. */
  async warm(c, members, title) {
    delete this.warmed; const l = this.tops(c); if (!l.length || members.length < 10) return; const G = P.randomBytes(32), to = { g: this.nextG(c), G, title, servers: this.outer.servers }, keys = new Map(); let t = Date.now();
    for (const x of l) for (const i of x.head.members) if (i !== c.creator && members.includes(i)) { keys.set(x.key + i, b64u(M.makeKey(this.cap(c, x).addr, to, this.cardOf(i)))); if (Date.now() - t > 25) { await breathe(); t = Date.now(); } }
    this.warmed = { cid: c.cid, g: to.g, sum: J([title, to.servers]), G, keys };
  }
  /** Which servers have a blob: have[h] is their list, or 1 when all have it; part names those that only some have. */
  got(b, h, url, key) { const l = b.have[h] ||= []; if (l === 1) return; if (!l.includes(url)) l.push(url); if (this.serversOf(key).every((u) => l.includes(u))) { b.have[h] = 1; delete b.part[h]; } else b.part[h] = 1; }
  servers() { const s = new Set(this.outer.servers); for (const c of Object.values(this.S.convs)) if (this.heard(c)) for (const g of c.gens) for (const u of g.servers) s.add(u); for (const t of this.S.tickets) s.add(t.url); for (const b of Object.values(this.S.boxes)) for (const x of Object.values(b.todo)) for (const u of x.to) s.add(u); return [...s].filter((u) => this.callable(u)); }
  /** Every card is checked once for each time the app is opened: 24 ms on a slow phone. Beforehand and with pauses, so that a hundred of them do not hold up the page when it draws its first list. */
  async readCards() { let t = Date.now(); for (const k of [...Object.keys(this.S.self).filter((x) => x.startsWith('card/')).map((x) => x.slice(5)), ...Object.keys(this.S.cards || {})]) { try { this.cardOf(k); } catch { /* it is refused where it is used */ } if (Date.now() - t > 25) { await breathe(); if (this.gone) throw new Blocked(); t = Date.now(); } } }
  start() { this.halted = false;
    this.running = true; this.opens = false; for (const c of Object.values(this.S.convs)) this.known(c); for (const d of this.S.done || []) { d.busy = false; d.disk = 1; } setTimeout(() => { this.tell(); this.tendAll(); this.listed().catch(() => {}); this.settleSoon(); this.aboutLate(); if (this.running && this.S.asked?.length) { this.count(); if (this.S.asked.every((e) => Math.abs(this.now() - e.at) > 2000)) this.answer(); /* they lay here already: what is just coming in is answered together */ } }, 0); this.loops = new Map(); this.polled = new Map(); this.failed = new Set(); this.checkClock().catch(() => {}); this.run = (this.run || 0) + 1; this.patience(); this.ensure(); this.copyT = setInterval(() => { this.copy().catch((e) => this.log('copy', e.message)); this.work(); this.finish(); this.press(); this.answer(); this.awake(); this.askAll(); if (Object.values(this.S.convs).some((c) => this.stray(c))) this.settleSoon(); for (const c of Object.values(this.S.convs)) for (const g of c.gens) if (g.head?.lack?.length) this.getCards(c, g).catch((e) => this.log('cards', e.message)); for (const u of this.servers()) if (this.todo(u)) this.kick(u); }, 2000); this.tendT = setInterval(() => { this.tendAll(); this.aboutLate(); this.checkForks(); this.settleSoon(); this.sweep(); this.renew().catch((e) => this.log('renew', e.message)); this.tidy(); }, this.tendMs); this.sweep();
  }
  /** halted: what a server still answers is not written down any more: another one may have opened here meanwhile, and stored a newer form. It is asked again then. */
  stop() { if (this.countT) this.counted(true); this.running = false; this.halted = true; clearInterval(this.copyT); clearInterval(this.tendT); clearTimeout(this.settleT); clearTimeout(this.lateT); clearInterval(this.countT); this.countT = 0; clearTimeout(this.reT); clearTimeout(this.pushT); clearTimeout(this.slowT); this.settleT = 0; for (const a of this.aborts.values()) a.abort(); for (const k of this.kicks.values()) k(); for (const n of [...this.naps]) n(); }
  restart() { this.stop(); setTimeout(() => { if (!this.gone && this.me) this.start(); }, 0); }
  ensure(force) { if (!this.running) return; if (this.ringers().length) { clearTimeout(this.pushT); this.pushT = setTimeout(() => { if (this.running) this.pushAll(); }, 300); } for (const u of this.servers()) if (!this.loops.has(u)) this.loops.set(u, [this.reader(u, this.run), this.writer(u, this.run)]); for (const [u, a] of this.aborts) if (force || this.polled.get(u) !== this.boxKeys(u)) a.abort(); }
  boxKeys(url) { return this.boxes(url).map((x) => x[0]).join(); }
  /** A round that has sent nothing although something is said to be left is followed by a rest that grows, to two seconds: else one mistake about what is left takes the whole program, for no timer and no signal gets through between rounds that never wait. */
  async writer(url, run) {
    let wait = 500, idle = 0;
    while (this.running && this.run === run) {
      let failed = false, more = false; this.missed?.delete(url); try { idle = await this.flush(url) ? 0 : idle + 1; wait = 500; this.failed.delete(url); } catch (e) { if (this.lost) return; failed = true; this.failed.add(url); this.log('write', url, e.code || '', e.message); }
      if (!this.running || this.run !== run) return;          // started anew while this one was out: the bell is the next one's
      more = !failed && (this.todo(url) || !!this.missed?.has(url)); if (!more) idle = 0;
      await new Promise((ok) => { const t = setTimeout(done, failed ? wait : more ? Math.min(20 * 2 ** (idle - 3), 2000) : 30_000), me = this; function done() { clearTimeout(t); if (me.kicks.get(url) === done) me.kicks.delete(url); me.naps.delete(done); ok(); } if (failed) this.naps.add(done); else { this.kicks.set(url, done); if (more && idle < 3) done(); } });
      if (failed) wait = Math.min(wait * 2, 15_000);
    }
  }
  /** Asked again when nothing has come back, after a wait that grows: only for what a server may be asked twice. slow: also when it was given up for the time it took; else there may be another server that is quicker. */
  async insist(f, tries = 6, slow = false) { for (let n = 1; ; n++) try { return await f(); } catch (e) { if (e.code !== 'net' || n >= tries || (e.late && !slow) || this.gone) throw e; await this.nap(Math.min(15_000, 250 * 2 ** n)); } }
  /** A wait after a failure, which wake() ends. */
  nap(ms) { return new Promise((ok) => { const t = setTimeout(done, ms), me = this; function done() { clearTimeout(t); me.naps.delete(done); ok(); } this.naps.add(done); }); }
  /** The phone has been asleep, or the network is back: whatever hangs is let go, and all servers are asked at once. */
  wake() { if (!this.running) return; this.cardWait?.clear(); for (const b of Object.values(this.S.boxes)) for (const x of Object.values(b.todo)) if (x.ill) delete x.no; this.wokeAt = this.tick(); this.patience(); for (const a of this.lets || []) a.abort(); this.ensure(true); for (const n of [...this.naps]) n(); for (const u of this.servers()) this.kick(u); this.checkClock().catch(() => {}); }
  /** From now on a server that does not answer has three seconds; then what waits for it goes to the others. */
  /** A no, or a block, is taken back, here or on another device. Nothing has been read there meanwhile: what waits does not leave before it has been, for somebody can have been taken out. */
  anew() { this.wokeAt = this.tick(); if (this.running) this.patience(); }
  patience() { this.wokeMs = performance.now(); clearTimeout(this.slowT); this.slowT = setTimeout(() => { if (this.running) for (const u of this.servers()) this.kick(u); }, SLOW + 50); }
  /** To be sent there, and not just refused. */
  /** diskFirst (artichat serve, for the local API): nothing leaves before it is stored, however long that takes. `raw`: what is not yet. A person sees what went and what did not; a program that asks again after a crash would send it twice. */
  fresh1(x) { if (this.diskFirst) (this.raw ||= new Set()).add(x); return x; }
  due1(x, url) { return !this.raw?.has(x) && x.to.includes(url) && !this.soon(x.no?.[url]); }
  todo(url) { return this.S && (this.S.tickets.some((t) => t.url === url && !this.raw?.has(t) && !this.soon(t.next) && this.ticketNow(t) !== 'wait') || Object.entries(this.S.boxes).some(([k, b]) => Object.entries(b.todo).some(([h, x]) => this.due1(x, url) && !this.waits(k, h, x)))); }
  async reader(url, run) {
    let wait = 500, quiet = false, turn = 0, calm = 0, news = false, rest = 1000;
    while (this.running && this.run === run) {
      const all = this.boxes(url); if (!all.length) { await sleep(300); continue; } const turns = Math.ceil(all.length / 1500), l = turns > 1 ? all.filter((_, i) => i % turns === turn % turns) : all; turn++;
      const ab = new AbortController(); this.aborts.set(url, ab); this.polled.set(url, all.map((x) => x[0]).join());
      try {
        const body = { wait: !quiet ? 0 : turns > 1 ? 1000 : this.countT && this.brisk ? Math.min(2000, this.pollMs) : this.pollMs, boxes: l.map(([key, x]) => { const a = this.box(key).at[url]; return { ...x, from: a?.n || 0, last: a?.last }; }) }; if (this.looking) { const me = this.myDev(), l = this.ringers().map(([d, v]) => [d, this.ringId(v.id, url)]), here = this.here(); body.seen = l.filter(([d]) => here || d === me).map((x) => x[1]); if (!this.sure) body.near = l.filter(([d]) => d !== me).map((x) => x[1]); }
        const home = this.outer.servers.includes(url), t0 = Date.now(), r = home ? await this.authed(url, 'poll', body, { signal: ab.signal }) : await this.net(url, 'poll', body, { signal: ab.signal });
        if (this.run !== run || !this.running) return; if (body.wait) rest = 1000; this.spokeNow?.add(url); if (!((this.gotAt ||= new Map()).get(url) >= (this.wokeAt || 0))) { this.gotAt.set(url, this.tick()); }
        if (this.status.get(url) !== 'up') { if (this.servers().every((u) => this.status.get(u) === 'down')) { this.wokeAt = this.tick(); this.patience(); } this.status.set(url, 'up'); this.onchange(); }          // none answered, and now one does: as if the app woke. The others get their time too
        if (home && Number.isSafeInteger(r.day)) { const was = this.srvDay(); this.srvDays.set(url, { d: r.day, at: this.now() }); this.heardAt = performance.now(); if (this.srvDay() !== was) this.sweep(); } if (r.norings) this.unrung(url, r.norings); if (!Array.isArray(r.news) || new Set(r.news.map((x) => x?.i)).size !== r.news.length || !r.news.every((x) => l[x?.i] && Array.isArray(x.blobs) && [x.next, x.from].every((y) => Number.isSafeInteger(y) && y >= 0))) throw new Error('wrong answer'); const still = r.news.length > 0 && r.news.every((x) => !x.blobs.length || x.next === body.boxes[x.i].from); for (const x of r.news) await this.take(url, l[x.i][0], { ...x, day: r.day }, run); if (still) await this.nap(wait = Math.min(wait * 2, 15_000)); if (!r.news.length) this.readOut(url, l.map((x) => x[0]));          // news that brings me no further: again and again, unless I wait
        quiet = r.news.length === 0; if (!quiet) news = true; if (!still) wait = 500; if (quiet && Date.now() - t0 < 50) await sleep(body.wait ? 500 : 5);      // a server that does not wait must not make us spin
        calm = quiet ? calm + 1 : 0; if (calm >= turns) { const was = this.readSince(url); (this.level ||= new Map()).set(url, this.tick()); if (!was) for (const u of this.servers()) this.kick(u); else if (news) this.stir(); news = false; } if (r.news.length) this.ensure();
      } catch (e) {
        if (this.lost || !this.running) return; if (ab.signal.aborted) { quiet = false; continue; }
        if (this.status.get(url) !== 'down') { this.status.set(url, 'down'); this.onchange(); } this.level?.delete(url); this.gotAt?.delete(url); { const was = this.failAt?.get(url) ?? -1; (this.failAt ||= new Map()).set(url, this.tick()); if (was < (this.wokeAt || 0)) for (const u of this.servers()) if (u !== url) this.kick(u); } this.log('read', url, e.code || '', e.message);
        if (e.code === 'slow') await this.nap(rest = Math.min(rest * 2, 15_000));          // no room to wait there: the pause grows until a request that waits has been let in
        else { await this.nap(wait); wait = Math.min(wait * 2, 15_000); } quiet = false;
      }
    }
  }
  async take(url, key, x, run) {
    const b = this.box(key), [c, g] = this.genOf(key), all = this.serversOf(key); const turn = this.inboxTurn; let done = false, last = b.at[url]?.last, t = Date.now();
    if (key !== 'inbox' && x.from < (b.at[url]?.n || 0)) {                    // the server lost something: what it has is learnt again
      last = undefined; for (const [h, l] of Object.entries(b.have)) { const n = (l === 1 ? all : l).filter((u) => u !== url); b.have[h] = n; if (n.length) b.part[h] = 1; } if (g?.outs) delete g.outs[url]; if (g?.gone) delete g.gone[url]; if (g?.full) delete g.full[url]; if (g?.end) delete g.end[url]; if (g?.early) delete g.early[url]; this.log('set back:', url, key);
    }
    for (const [i, s] of x.blobs.entries()) {
      if (Date.now() - t > 25) { this.changed(c?.cid); await breathe(); if (this.gone || (key !== 'self' && (!this.running || this.run !== run))) return; t = Date.now(); }          // the self box is read to the end of the batch: a card in it may have stopped this reader, and a newer one follow
      const blob = unb64u(s), h = bh(blob); last = h;
      if (key === 'inbox') { const k = this.inbox(blob); if (k?.wait) { if (this.hold(url, h, k.wait, k.g, k.most)) done = true; continue; } if (k !== false && !(this.S.done ||= []).some((d) => d.h === h && d.url === url) && (k || this.S.done.filter((d) => d.url === url && !d.k).length < 500)) { this.S.done.push({ url, h, k }); done = true; } continue; }
      const l = b.have[h], known = l === 1 || l?.length || b.todo[h]; if (g && !g.head) { const e = (g.early ||= {})[url] ||= []; if (e.length < 5000) e.push(h); } this.got(b, h, url, key); if (g?.aft?.[h] || g?.late?.[h]) this.touch(c); const td = b.todo[h], dd = x.days?.[i]; if (td && !(dd?.[1] === 0 && (td.keep || (td.keep === 0 && dd[0] < Math.min(M.LIVES, this.leftOf(td, this.today())))))) { b.todo[h].to = b.todo[h].to.filter((u) => u !== url); if (!b.todo[h].to.length) delete b.todo[h]; }          // (made new: one with a mark that turns up at one more server may be cleared by it. Mine that is to be kept, and lies there as a text for a day: somebody was there before me, and I lay it as what it is)
      if (g && known) this.order(c, g, url, h, blob); if (known) continue;
      if (key === 'self') { let e; try { e = JSON.parse(new TextDecoder().decode(P.unpad(P.decrypt(this.me.self, blob, te('self'))))); } catch { this.log('a self entry cannot be read'); this.noise(b, h); continue; } this.applySelf(e, h); }
      else if (g && !this.read(c, g, blob, x.days?.[i]?.[0], x.day)) this.noise(b, h); else if (g) this.order(c, g, url, h, blob);
    }
    if (key !== 'inbox' || (turn === this.inboxTurn && (x.from === 0 || b.at[url]))) b.at[url] = { n: x.next, last }; this.changed(c?.cid);
    if (done) { const l = this.S.done.filter((d) => !d.disk); this.save().then(() => { for (const d of l) d.disk = 1; this.finish(); }, (e) => this.log('save', e.message)); }          // not waited for: a store that hangs must not stop what comes in
  }
  /** A ticket is taken away at the server when it is on the disk here, and what came of it is at a server of mine for my other devices. A few at a time, and a server that will not is asked less and less often; what was nothing to me (no k) is let lie there after five refusals. */
  finish() {
    if (this.S?.done) this.S.done = this.S.done.filter((d) => this.outer.servers.includes(d.url)); const now = this.now(), busy = new Map(); for (const d of this.S?.done || []) if (d.busy) busy.set(d.url, (busy.get(d.url) || 0) + 1); for (const d of [...this.S?.done || []]) {
      const e = d.k && this.S.self[d.k], h = e && this.S.boxes.self?.have[e.h]; if (d.busy || !d.disk || (h && h !== 1 && !h.length) || (d.at > now && d.at < now + 2 * 3600_000) || (busy.get(d.url) || 0) >= 20) continue; d.busy = true; busy.set(d.url, (busy.get(d.url) || 0) + 1);
      this.authed(d.url, 'ticketdone', { hash: d.h }).then(() => { this.S.done = this.S.done.filter((x) => x !== d); this.changed(); this.finish(); }, (e) => { d.busy = false; if (e.code !== 'net' && e.code !== 'broken') d.no = (d.no || 0) + 1; d.at = this.now() + Math.min(3600_000, 2000 * 2 ** Math.min(12, d.n = (d.n || 0) + 1)); if (!d.k && d.no >= 5) this.S.done = this.S.done.filter((x) => x !== d); });
    }
  }
  /** Not from a member: it stays where it is, and is never copied to the other server. */
  /** What cannot be read is forgotten: reading goes on from its place anyway, and a list of it would let a server or a member fill my store. */
  noise(b, h) { delete b.have[h]; delete b.part[h]; }
  /** What one server of a box lacks and the other has: copied, after a random wait, by whoever comes first (SPEC 4.1). */
  async copy() {
    if (!this.running || this.copying) return; this.copying = true;
    try {
      const now = this.now(); this.due ||= new Map();
      for (const [key, b] of Object.entries(this.S.boxes)) {
        if (key === 'inbox') continue; try { const srv = this.serversOf(key); if (srv.length < 2 || !srv.every((u) => this.level?.has(u))) continue;
        for (const [to, from] of [[srv[0], srv[1]], [srv[1], srv[0]]]) {
          const lack = Object.keys(b.part).filter((h) => { const l = b.have[h]; if (l === 1) { delete b.part[h]; return false; } return l.includes(from) && !l.includes(to) && !b.todo[h]; }).filter((h) => { const k = to + h; if (!this.due.has(k)) this.due.set(k, now + this.copyWait[0] + Math.random() * (this.copyWait[1] - this.copyWait[0])); return this.due.get(k) <= now; }).slice(0, 100);
          if (!lack.length) continue;
          const [c, g] = this.genOf(key), cap = g && this.cap(c, g), r = key === 'self' ? await this.authed(from, 'get', { self: true, hashes: lack }) : await this.net(from, 'get', { ...this.rd(cap), hashes: lack });
          // I sign the days: a text that I have read gets what I know that it has left, not less because the server I copy from says so. What is kept (a list, "next", a card) gets its sixty days: else a server that says "one day" would soon have it gone at the honest one too.
          const brief = new Map(c ? Object.values(c.msgs).flatMap((m) => (m.b || []).map((h) => [h, m])) : []), left = new Map(r.blobs.map((s, i) => { const d = r.days[i], m = brief.get(bh(unb64u(s))); return [s, g?.cards || g?.head?.b === bh(unb64u(s)) || (m && M.kept(m.kind)) ? [M.KEPT, 1] : m ? [Math.min(Math.max(d[0], (m.x ?? 0) - this.today()), M.LIVES), 0] : d]; })), there = new Set(r.blobs.map((s) => bh(unb64u(s)))), blobs = r.blobs.filter((s) => lack.includes(bh(unb64u(s))) && !(left.get(s)?.[0] < 1));
          for (const s of r.blobs) if (left.get(s)?.[0] < 1) this.due.set(to + bh(unb64u(s)), now + DAY);          // its last day: not laid at the other one now
          if (!blobs.length) { for (const h of lack) if (!there.has(h)) { b.have[h] = b.have[h].filter((u) => u !== from); if (!b.have[h].length) delete b.part[h]; } this.changed(c?.cid); continue; }
          for (let i = 0; i < blobs.length; i += 3) { const part = blobs.slice(i, i + 3), send = (l) => (key === 'self' ? this.authed(to, 'selfput', { blobs: l }) : this.put(to, cap, l, l.map((s) => left.get(s) ?? [M.LIVES, 0]))), took = []; try { await send(part); took.push(...part); } catch (e) { if (!refused(e)) throw e; for (const s of part) try { await send([s]); took.push(s); } catch (e) { if (!refused(e)) throw e; this.due.set(to + bh(unb64u(s)), now + 3600_000); } }          // one that is refused does not hold up the others (as in flush)
            for (const s of took) { const h = bh(unb64u(s)); this.got(b, h, to, key); this.due.delete(to + h); } }
          this.copied = (this.copied || 0) + blobs.length; this.changed(c?.cid);
        } } catch (e) { this.log('copy', key, e.message); }
      }
    } finally { this.copying = false; }
  }

  // ---------- conversations (SPEC 5) ----------
  /** Somebody has been answered, here or on another device of mine: there may be room for a request that waits at the server. */
  rereadInbox() { this.S.stay = []; this.inboxTurn = (this.inboxTurn || 0) + 1; if (this.S.boxes.inbox) this.S.boxes.inbox.at = {}; clearTimeout(this.reT); this.reT = setTimeout(() => { if (!this.gone) this.ensure(true); }, 50); }
  /** May somebody I do not know ask to write to me? My own setting, for all my devices. The servers know nothing of it, and nobody is told. */
  asksOn() { return this.S.self.asks?.v.on !== false; }
  setAsks(on) { this.setSelf('asks', { on: !!on }); }
  /** Has this person written to me? Then I am their contact. A yes without a word is not seen: nobody is told who has accepted. */
  knowsMe(iid) { return this.list().some((x) => x.creator === iid || (!x.group && x.others[0] === iid && x.theirs > 0)); }
  /** From somebody who is no contact of mine: they may ask to write to me, and that is all. -> undefined: ask me; null: away with it; false: it waits at the server. A group waits there until I have accepted whoever
   *  made it (the newest five from one). With requests off nobody new is heard, but a question that stands in the list (open) can still be answered: so what hangs on it is kept too. What is refused is taken away for good: so before my own store has been read, and I know who my contacts are, seventeen from each stay. */
  stranger(from, t, open = []) {
    if (!this.homeRead()) return t.title || !this.asksOn() ? { wait: from, g: t.g } : undefined; if (!this.asksOn()) { if (!open.some((c) => c.creator === from)) return null; if (!t.title) return open.some((c) => c.cid === b64u(t.cid)) ? undefined : null; } if (!t.title) return undefined;
    return { wait: from, g: t.g, most: 5 };
  }
  /** A part of a conversation that I have not answered stays at the server, but not without end: the inbox has room for 500, and one stranger could fill it so that nobody else reaches me. The newest 17 of each stay (of a contact's chats all: a program may begin one for each task), 200 in all of those I know and 200 of strangers, who cannot push out the others. Of who has the most, and among equals of one by chance (else those who came first could shut out all others, or the last ones push out all before), the oldest by their number are taken away (not by when they came: a server chooses that). (cid: or the iid of a stranger, whose groups wait until I have accepted them: five.) */
  hold(url, h, cid, g, most = 17) {
    const l = this.S.stay ||= []; if (l.some((x) => x.h === h && x.url === url)) return false; l.push({ url, h, cid, g }); const mine = (x) => { const c = this.S.convs[x.cid.split('/')[0]]; return !!this.S.self['contact/' + (c ? c.creator : x.cid)] || (!!c && this.answered(c)); }, own = mine({ cid }), here = l.filter((x) => x.url === url && mine(x) === own), n = new Map(); for (const x of here) n.set(x.cid, (n.get(x.cid) || 0) + 1);
    const top = Math.max(...n.values()), full = here.length > 200 ? pick([...n.keys()].filter((k) => n.get(k) === top)) : n.get(cid) > most && !this.S.self['contact/' + cid] ? cid : null; if (!full) return false;
    const old = here.filter((x) => x.cid === full).reduce((a, b) => (b.g < a.g ? b : a)); l.splice(l.indexOf(old), 1); (this.S.done ||= []).push({ url, h: old.h, k: null }); if (here.length >= 200 && !own && !(this.often ||= new Set()).has('')) { this.often.add(''); this.alarm('Very many people you do not know want to reach you. Some of their requests have been let go.'); } if (this.S.convs[full] && !this.isShut(this.S.convs[full].creator) && !(this.often ||= new Set()).has(full)) { this.often.add(full); this.alarm(`Many parts of a request from ${this.nameOf(this.S.convs[full].creator)} are waiting, and the oldest are let go. Accept it or decline it.`); } return true;
  }
  /** One ticket. -> the self store's key for it; null: nothing for me; {wait}: a part of what I have not answered (hold); false: no room now, it stays at the server until I have answered some of the others. */
  inbox(blob) {
    let t; try { t = M.readTicket(this.me, blob); } catch (e) { const k = this.asks(blob); if (k === undefined) this.log('a ticket is refused:', e.message); return k ?? null; }
    const cid = b64u(t.cid), from = b64u(t.card.iid), k = 'conv/' + cid + '/' + b64u(H('gen', t.G)).slice(0, 22); if (this.S.self[k]) return k; if (!t.servers.every((u) => this.callable(u))) return null;
    if (this.isShut(from) && !this.S.self['block/' + from].v.stay.includes(cid)) return this.S.convs[cid] ? { wait: cid, g: t.g } : null;          // (a group that stays goes on as before: without its new list nobody there would hear me, nor I them)
             // a new part of a chat from before waits, for the day when I let them in again
    // a contact is heard at once; but one who has begun twenty in ten days that I have not answered is asked about like somebody unknown
    if (!this.S.convs[cid] && from !== this.outer.iid && this.S.self['contact/' + from] && Object.values(this.S.convs).filter((c) => c.creator === from && !this.S.self['accept/' + c.cid] && !this.answered(c) && this.now() - this.begun(c) < M.LIVES * DAY).length >= MANY) {
      const l = Object.values(this.S.convs), open = l.filter((c) => this.asksFirst(c) && !this.unseen(c)); if (l.filter((c) => c.creator === from && this.S.self['ask/' + c.cid] && this.S.self['accept/' + c.cid]?.v.yes === false).length >= 3) return null; if (open.length >= 50 || open.filter((c) => c.creator === from).length >= 5) return { wait: from, g: t.g }; this.setSelf('ask/' + cid, { yes: true });
    }
    if ((!this.S.convs[cid] || !this.S.self['accept/' + cid]) && from !== this.outer.iid && !this.S.self['contact/' + from]) {            // somebody unknown, also when they have asked already and I have not answered: a question does not become a group while it waits; at most 5 open requests from one, 50 in all; whoever has been declined 3 times is not heard again
      const l = Object.values(this.S.convs).filter((c) => c.creator !== this.outer.iid && !this.S.self['contact/' + c.creator] && !this.unseen(c)), open = l.filter((c) => !this.S.self['accept/' + c.cid]); if (l.filter((c) => c.creator === from && this.S.self['accept/' + c.cid]?.v.yes === false).length >= 3) return null;
      const s = this.stranger(from, t, open); if (s !== undefined) return s;
      const five = open.filter((c) => c.creator === from).length >= 5; if (!this.S.convs[cid] && (open.length >= 50 || five)) { this.alarm('More requests are waiting than can be shown. Accept or decline some, and the others come.'); return five ? { wait: from, g: t.g } : false; }          // (of one stranger's, 17 wait: 500 would fill the inbox)
    }
    if (this.S.convs[cid] && from !== this.outer.iid && (!this.S.self['contact/' + from] || this.S.self['ask/' + cid])) {             // new parts of one that I have not said yes to: after a no, nothing; before I have answered, three, and the others stay at the server
      const a = this.S.self['accept/' + cid]?.v.yes; if (a === false) return null; if (!a && this.S.convs[cid].gens.length >= 3) return { wait: cid, g: t.g };
    }
    this.putCard(t.card.bytes); this.setSelf(k, { r: b64u(t.r), g: t.g, G: b64u(t.G), creator: from, title: t.title, servers: t.servers }); if (from !== this.outer.iid) this.newsAt = this.now(); return k;
  }
  addGen(v) {
    const cid = b64u(M.cidOf(unb64u(v.creator), unb64u(v.r))), had = this.S.convs[cid], c = this.S.convs[cid] ||= { cid, creator: v.creator, r: v.r, gens: [], msgs: {}, maxT: 0 };
    const key = genKey(cid, v.g, unb64u(v.G)); if (c.gens.some((g) => g.key === key)) return; if (!had || c.gens.find((g) => g.key === c.first)?.g > v.g) c.first = key;          // the list I came in by: what the group is for is told there, once
    const g = { key, g: v.g, G: v.G, title: v.title, servers: v.servers, head: null, at: this.now(), wait: [], tips: [], named: {}, lost: {} }; if (!c.q || !this.away(c)) { this.more(c); delete c.q; } c.gens.push(g); c.gens.sort((a, b) => a.g - b.g); this.gidx.set(key, [c, g]); this.touch(c); if (this.running) this.ensure();
  }
  /** A conversation changed: its sorted messages are made again when asked for. */
  touch(c) { this.views.delete(c.cid); this.changed(c.cid); }
  /** What has waited, for the list or for a card. */
  /** The last day of a text: by what its server says is left, and never before ten days after the day that its writer stated. */
  lastDay(m, left, said) {
    const day = this.srvDay() ?? Math.max(this.own(), Number.isSafeInteger(said) ? said : 0);          // no home server has answered yet: the server that brings it may only make its time longer. This device's clock may be behind, and then it would be gone when the clock is right
    return Math.max(day + (Number.isSafeInteger(left) ? Math.min(Math.max(0, left), M.LIVES) : M.LIVES), Math.min(Math.max(day, this.own()), Math.floor(m.t / DAY)) + M.LIVES);
  }
  /** What waited in a list whose names or keys were not here. due: the last day of each, from when it came (lastDay); it does not begin anew when it is read, and what has passed it is not shown any more. */
  readAll(c, g, l) { const due = g.due || {}; delete g.due; for (const x of l) { const u = unb64u(x), h = bh(u), d = due[h]; if (d !== undefined && this.over({ x: d })) c.deleted = true; else if (this.read(c, g, u, undefined, undefined, d)) continue; this.noise(this.box(g.key), h); } }
  /** Nor does it lie here longer than that. */
  sweepWait(c, g) {
    if (!g.due) return 0; const s = this.srvDay(), top = Math.max(s ?? 0, this.own()) + M.LIVES; let cut = 0; if (s !== null) for (const [h, d] of Object.entries(g.due)) if (d > top) { g.due[h] = top; cut++; }          // noted with a clock that was ahead, as in sweep()
    if (!Object.values(g.due).some((d) => this.over({ x: d }))) return cut; const n = g.wait.length; g.wait = g.wait.filter((x) => { const h = bh(unb64u(x)), gone = g.due[h] !== undefined && this.over({ x: g.due[h] }); if (gone) { delete g.due[h]; this.noise(this.box(g.key), h); c.deleted = true; } return !gone; }); return cut + n - g.wait.length;
  }
  /** What an older version kept without knowing what it was, and this one knows. Nobody asked then whether its writer may write such a one: so a kind that only some may write (a list, "next") is never taken from here. */
  known(c) { for (const m of Object.values(c.msgs)) if (m.kind === 'newer' && M.KINDS.includes(m.is) && !M.kept(m.is)) try { const body = M.whole(m.is, m.body, unb64u(m.data || '')); if (!M.bodyOk(m.is, body)) throw new Error('bad message'); m.kind = m.is; m.body = body; delete m.is; delete m.data; this.touch(c); } catch { m.is = ''; } }
  /** One blob of a conversation. Before the head only the head is taken; the rest waits. */
  read(c, g, blob, left, said, due) {
    let m; try { m = M.openMsg(this.cap(c, g), blob); } catch { this.log('a message cannot be read'); return false; }
    const newer = !M.KINDS.includes(m.kind); if (b64u(m.cid) !== c.cid || m.g !== g.g || (!newer && !M.bodyOk(m.kind, m.body))) { this.log('a message that does not fit is thrown away:', m.kind.slice(0, 20)); return false; }
    const mid = b64u(m.mid); if (!M.kept(m.kind) && (c.dead?.[mid] !== undefined || this.tooOld(m.t))) return false;          // deleted here, or too old to be new: from a server that was away, or from somebody who wants it back
    if (c.msgs[mid]) { const l = c.msgs[mid].b, h = bh(blob); if (c.msgs[mid].unsent && c.msgs[mid].h === h) { delete c.msgs[mid].unsent; this.touch(c); } if (l && c.msgs[mid].g === g.key && !l.includes(h)) { l.push(h); this.touch(c); } return true; } const from = b64u(m.from);
    if (m.kind === 'next' && from !== c.creator) { this.log('a "next" that is not the creator\'s'); return false; }
    if (m.kind === 'head') {
      if (g.head || from !== c.creator) return true; let h; try { h = JSON.parse(m.body); if (!this.readHead(c, g, m, h, mid, blob)) return false; } catch { return false; }
      const w = g.wait; g.wait = []; this.readAll(c, g, w); this.replay(c, g, w); this.getCards(c, g).catch((e) => this.log('cards', e.message)); return true;
    }
    if (!g.head || (g.head.members.includes(from) && !this.cardOf(from))) { if (g.wait.length < 5000) { g.wait.push(b64u(blob)); if (!M.kept(m.kind)) (g.due ||= {})[bh(blob)] = due ?? this.lastDay(m, left, said); this.changed(c.cid); } return true; }
    if (!g.head.members.includes(from) || !M.verify(this.cardOf(from).pk, 'msg', m.m, m.s)) { this.alarm('A message that does not come from its stated sender was thrown away.'); return false; }
    const big = newer && m.kind.length + m.body.length + m.data.length > 30_000;          // nobody sees it, so it is not to fill the store: more than a small file may have, and only its place is remembered
    this.store1(c, g, mid, { from, t: m.t, kind: newer ? 'newer' : m.kind, body: big ? '' : m.body, ...(newer && !big ? { is: m.kind, ...(m.data.length ? { data: b64u(m.data) } : {}) } : {}), after: m.after.map(b64u), times: m.times, ...(M.kept(m.kind) ? {} : { x: due ?? this.lastDay(m, left, said) }), b: [bh(blob)] }); if (m.kind === 'leave' && from === this.outer.iid) (g.mine ||= {})[bh(blob)] = 1; if (m.kind === 'next') { this.named(g, bh(blob), m.body); this.follow(c, g, m.body); } return true;
  }
  readHead(c, g, m, h, mid, blob) {
    const cr = M.readCard(unb64u(h.by)), members = h.list.map((x) => x[0]); if (h.box !== b64u(this.cap(c, g).addr) || b64u(cr.iid) !== c.creator || !M.verify(cr.pk, 'msg', m.m, m.s) || !members.includes(c.creator) || !members.includes(this.outer.iid)) return false; this.keepCard(cr.bytes);
    const cards = Object.fromEntries(h.list.map(([i, k, x]) => [i, [k, x]])), lack = members.filter((i) => { const k = this.cardOf(i); return i !== this.outer.iid && !(k && bh(M.cardBlob(unb64u(cards[i][0]), k.bytes)) === cards[i][1]); });
    g.head = { mid, t: m.t, title: cut(h.title || ''), about: cutAbout(h.about), members, b: bh(blob), kc: h.kc, cards, lack }; this.cardBox(c, g); if (m.t <= this.now() + M.AHEAD_MS) c.maxT = Math.max(c.maxT, m.t); this.touch(c); if (c.creator === this.outer.iid) this.settleSoon(); return true;
  }
  /** The order at each server is a witness that no writer's clock can change: what lies there after the creator's "next" that names its writer came after they were taken out. Noted for each server,
   *  for what is before it at one of them and after it at the other was only copied late. nx: such a "next", by its hash; outs: who has been named so far at each server; aft: which blobs came after that, and where. */
  order(c, g, url, h, blob) {
    if (g.mine?.[h]) { (g.gone ||= {})[url] = 1; return; } if (g.gone?.[url]) { const a = (g.late ||= {})[h] ||= []; if (!a.includes(url)) { a.push(url); this.touch(c); } }          // my "leave", and what lies after it
    const nx = g.nx?.[h], o = (g.outs ||= {})[url] ||= []; if (nx) { for (const i of nx) if (!o.includes(i)) o.push(i); return; } if (!o.length) return;
    let m; try { m = M.openMsg(this.cap(c, g), blob); } catch { return; } if (!o.includes(b64u(m.from))) return; const a = (g.aft ||= {})[h] ||= []; if (!a.includes(url)) { a.push(url); this.touch(c); }
  }
  named(g, h, body) { const out = parse(body).out; if (out?.length) (g.nx ||= {})[h] = out; }
  /** The head is here: what lay before it at a server is gone through once, in the order it had there (early). */
  replay(c, g, wait) { const l = g.early; delete g.early; if (!l) return; const at = new Map(wait.map((x) => { const u = unb64u(x); return [bh(u), u]; })); for (const [url, hs] of Object.entries(l)) for (const h of hs) if (at.has(h)) this.order(c, g, url, h, at.get(h)); }
  /** Nothing more in these boxes at this server now. Until every server of a box has been read to the end once, the order there marks nobody: what clears somebody may lie at the one that is not read yet. */
  /** A day counts as read when every server of the box has been read to its end that day: "next" may lie at one of them only. */
  readOut(url, keys) { const t = this.sureDay(); for (const key of keys) { const [c, g] = this.genOf(key); if (c && t !== null && c.read !== t && c.gens.at(-1) === g) { (g.rd ||= {})[url] = t; if (g.servers.every((u) => g.rd[u] === t) && !this.away(c)) { c.read = t; this.changed(c.cid); } } if (g && !g.head) (g.end ||= {})[url] = 1; if (!g?.head || g.full?.[url]) continue; (g.full ||= {})[url] = 1; if (g.aft || g.late) this.touch(c); this.later(c.cid); } }
  /** Every blob that carries it, wherever it lies: any member can encrypt somebody's old message once more, and that shall not mark it. */
  cameAfter(g, m, w = 'aft') { return !!m.b?.length && !!g[w] && g.servers.every((u) => g.full?.[u]) && m.b.every((h) => { const l = this.box(g.key).have[h], a = g[w][h], at = l === 1 ? g.servers : l || []; return !!a && at.length > 0 && at.every((u) => a.includes(u)); }); }
  store1(c, g, mid, m) {
    const now = this.now(), late = m.t > now + M.AHEAD_MS, shown = late ? Math.max(now, c.maxT + 1) : m.t; c.maxT = Math.max(c.maxT, shown);          // late: this clock may have been set back, and what is new is not to stand above what has been read
    c.msgs[mid] = { mid, ...m, g: g.key, shown, late }; if (m.kind === 'leave' && m.from === this.outer.iid) c.bye = true; if (m.from !== this.outer.iid && (m.kind === 'text' || m.kind === 'file')) this.newsAt = now;
    delete g.lost[mid]; for (const [i, a] of m.after.entries()) {
      g.tips = g.tips.filter((x) => x !== a); if (c.msgs[a]) continue; const at = m.times[i];
      if (c.dead?.[a] !== undefined || (at && this.past(at))) { c.deleted = true; continue; } if (!g.lost[a] && Object.values(g.lost).filter((y) => y.by === m.from).length >= 100) continue; g.named[a] = 1; g.lost[a] ||= { at: now, by: m.from, ...(at ? { t: at } : {}) };
    }
    if (g.named[mid]) delete g.named[mid]; else g.tips.push(mid);
    if (m.kind === 'card') try { const k = M.readCard(unb64u(m.body)); if (b64u(k.iid) === m.from) this.keepCard(k.bytes); } catch { /* not a card */ }
    if (m.kind === 'leave' && c.creator === this.outer.iid) this.settleSoon();
    if (m.kind.startsWith('check')) this.onCheck(c, mid, m); this.touch(c);
  }
  current(c) { const l = c.gens.filter((g) => g.head), top = Math.max(0, ...l.map((g) => g.g)); return l.filter((g) => g.g === top).sort((a, b) => (a.head.mid < b.head.mid ? -1 : 1))[0] || null; }
  send(cid, kind, body, gen, at) {
    const c = this.S.convs[cid], g = gen || this.current(c); if (!g || this.out(c)) throw new Error('You are not in this conversation'); if ((kind === 'text' || kind === 'file') && (this.unseen(c) || this.S.self['accept/' + cid]?.v.yes === false)) throw new Error(this.S.self['accept/' + cid]?.v.yes === false ? 'You have said no to this conversation' : 'You have blocked them'); if ((kind === 'text' || kind === 'file') && this.iLeft(c)) throw new Error('You have left this group'); if ((kind === 'text' || kind === 'file') && this.wider(c)) throw new Error(`They asked as one person, but this is a group of ${g.head.members.length}. Accept it first.`); if (!M.kept(kind)) { if (!gen) this.listOk(c); this.clockOk(); } const t = at ?? Math.max(this.now(), c.maxT + 1), last = (said({ kind }) ? g.tips : this.laid(c, g)).map((x) => c.msgs[x]).filter(Boolean).sort((a, b) => b.t - a.t).slice(0, 8), after = last.map((x) => x.mid), times = last.map((x) => M.stated(x.kind, x.t));
    const m = M.makeMsg(this.me, this.cap(c, g), { cid: unb64u(cid), g: g.g, t, after: after.map(unb64u), times, kind, body: String(body) }), mid = b64u(m.mid);
    if ((kind === 'text' || kind === 'file') && c.creator !== this.outer.iid && !this.S.self['accept/' + cid] && !this.asksFirst(c)) this.setSelf('accept/' + cid, { yes: true }); if (kind === 'leave') this.unstay(c);
    this.store1(c, g, mid, { from: this.outer.iid, t, kind, body: String(body), after, times, ...(M.kept(kind) ? {} : { x: this.today() + M.LIVES }) }); c.msgs[mid].h = this.post(g.key, m.blob, kind === 'text' || kind === 'file', M.kept(kind)); c.msgs[mid].b = [c.msgs[mid].h]; if (kind === 'leave') (g.mine ||= {})[c.msgs[mid].h] = 1; if (kind === 'next') this.named(g, c.msgs[mid].h, body); this.touch(c); return mid;
  }
  /** What a "next" or a check may name as before it: no text of mine that no server has yet, but what that one names. For it may go out under the next list only, as another one (carry): then all would be told that something is missing. */
  laid(c, g) { const b = this.box(g.key), l = new Set(g.tips); for (const x of l) { const m = c.msgs[x]; if (m && said(m) && b.todo[m.h] && !b.have[m.h]?.length) { l.delete(x); for (const y of m.after || []) l.add(y); } } return [...l]; }
  /** A message says when it was written, and one that says "three weeks ago" is thrown away by the others as one that has been deleted. So nothing is written with a clock that is days behind. */
  clockOk() { const s = this.srvDay(), d = s === null ? 0 : Math.floor(this.now() / DAY) - s; if (Math.abs(d) > 1) throw new Error(`The clock of this device is ${Math.abs(d)} days ${d > 0 ? 'ahead' : 'behind'}. Set it right, then send.`); }
  /** A member who was taken out learns it from "next": their app then stops writing. */
  /** What these messages build on: the ones that they name, by the hashes in them (after), and those that these name. Somebody can name a text there before sending it: so the order at the servers counts more. */
  builtOn(c, l) { const had = new Set(), next = l.flatMap((m) => m.after || []); while (next.length) { const x = next.pop(); if (had.has(x)) continue; had.add(x); next.push(...(c.msgs[x]?.after || [])); } return had; }
  /** A generation that I have the key of and not the list, newer than the one I read: somebody may have been taken out, who can still read the old one. So nothing is written there. Mostly for a second; for one who comes back
   *  after sixty days, when nobody else was there either, until the creator's app has made a new one. */
  unknown(c) { const g = this.current(c); return !!g && c.gens.some((x) => !x.head && x.g > g.g); }
  /** The same, or a second list with the same number (two devices of mine, each made one): who is in is not known before both are read. If its box has been read to the end at every server and there is no list, that device never sent it. A server that is down is waited for no longer than a day. */
  unread(c) { const g = this.current(c); return !!g && c.gens.some((x) => !x.head && (x.g > g.g || (x.g === g.g && !x.servers.every((u) => x.end?.[u] || (this.status.get(u) === 'down' && this.now() - (x.at || 0) > DAY && x.servers.some((y) => x.end?.[y])))))); }
  /** Two of the creator's devices have each made a list with the same number, and only one of them knows that somebody is out: by chance it is the other one that counts. The creator's app makes a third as soon
   *  as it is open; until then nobody can say who reads. */
  split(c) { const g = this.current(c); return !!g && (this.view(c).next.some((m) => m.to === g.g && m.outs?.some((i) => g.head.members.includes(i))) || this.parted(c)); }
  /** The same with different numbers: one device of the creator's has taken somebody out, and another one, which had not heard of it, has gone on from an older list, so that the list that counts still has them in it. I have read
   *  both, and no way of "next" leads from the list without them to the one that counts: whoever made that did not know. As soon as one of the creator's devices has both, it lays such a "next", or makes a list without them.
   *  Nobody is held for what they cannot see: I must see the list from which the two went apart, and the whole way on from the one without them. Who came in later, was away, or was out for a while, has not all of it. */
  parted(c) {
    const g = this.current(c), v = this.view(c); if (!g || c.creator === this.outer.iid) return false; if (v.parted?.key === g.key && !(v.parted.till <= this.now())) return v.parted.yes;
    const inn = (l) => Array.isArray(l) && l.some((i) => g.head.members.includes(i)), p = v.parted = { key: g.key, yes: false }; if (!v.next.some((m) => m.to <= g.g && inn(m.outs))) return false;
    const who = (x) => [...x.head.members].sort().join(), at = new Map(c.gens.map((x) => [x.key, x])), ends = new Set(c.gens.filter((x) => x.head && x.g === g.g && who(x) === who(g)).map((x) => x.key)), ways = new Map(), cut = new Set(), dim = [];
    const from = (k) => { const l = new Set([k]); for (const x of l) for (const y of ways.get(x) || []) l.add(y); return l; }, lay = (x, to, out) => { ways.set(x, [...(ways.get(x) || []), to]); if (inn(out) && +to.split('/')[1] <= g.g) cut.add(to); };          // a higher number: goneFrom()
    for (const [mid, m] of Object.entries(c.msgs)) if (m.kind === 'next' && m.from === c.creator && at.get(m.g)?.head) { const b = parse(m.body), to = this.leadsTo(c, mid, m); if (to) lay(m.g, to, b.out); else if (b.g > at.get(m.g).g) dim.push([m.g, b]); }
    // Without a key for me ("again", or I was out): every list with that number that has none of those in it who are out; and nothing, if a way that I am sure of leads to that number already. None: a place that I cannot see
    for (const [x, b] of dim.sort((y, z) => y[1].g - z[1].g)) { if ([...from(x)].some((y) => at.get(y)?.g === b.g)) continue; const l = c.gens.filter((y) => y.head && y.g === b.g && !b.out?.some?.((i) => y.head.members.includes(i))); for (const y of l.length ? l.map((z) => z.key) : ['?/' + b.g]) lay(x, y, b.out); }
    const lines = [...ways.keys()].map(from); for (const k of cut) {
      const l = [...from(k)]; if (l.some((x) => ends.has(x)) || !lines.some((y) => y.has(k) && y.has(g.key))) continue;
      const blind = l.filter((x) => !at.get(x)?.head && +x.split('/')[1] < g.g).map((x) => (at.has(x) ? at.get(x).at + 60_000 : 0)), till = blind.length ? Math.min(...blind) : Infinity;          // a list whose key came just now is on its way: a minute for it
      if (till > this.now()) { p.yes = true; p.till = Math.max(p.till || 0, till); }
    }
    return p.yes;
  }
  /** The generation that a "next" leads to, by the key in it that is for me: two can have the same number. null: there is none for me. */
  leadsTo(c, mid, m) {
    const x = c.gens.find((y) => y.key === m.g), b = parse(m.body), had = this.led ||= new Map(); if (!x?.head || !b.keys || !(b.g > x.g)) return null; if (had.has(mid)) return had.get(mid);
    try { const w = b.keys[this.staying(c, x, b.out).indexOf(this.outer.iid)]; if (w) { const k = genKey(c.cid, b.g, M.openKey(this.me, this.cap(c, x).addr, b.g, unb64u(w)).G); had.set(mid, k); return k; } } catch { /* not a key for me */ }
    return null;
  }
  /** The key of a newer list of mine is here, and the list has not come for a minute: the device that made it can have been closed for good before it was out. Then settle() makes one; else I could not write until the group is changed. Not while a list of mine waits to go out: two devices would make them in turns for as long as the servers take none. */
  stray(c) { const g = this.current(c); return !!g && c.creator === this.outer.iid && !c.gens.some((x) => this.notOut(x)) && c.gens.some((x) => !x.head && x.g > g.g && this.now() - x.at > 60_000 && this.allRead(x)); }
  /** The one who started this has said that somebody in my list is out of a newer one, and I have not even the key to that: the invitation is late, or lost. Whoever is out still reads what I write here. */
  goneFrom(c) { const g = this.current(c); return !!g && this.view(c).next.some((m) => m.to > g.g && Array.isArray(m.outs) && m.outs.some((i) => g.head.members.includes(i))); }
  /** My own store says that somebody is out, and the list that counts still has them in it: another device of mine made it. settle() makes a new one in a moment; I write nothing before that. */
  stillIn(c) { return c.creator === this.outer.iid && this.tops(c).some((g) => g.head.members.some((i) => i !== this.outer.iid && this.mem(c, i)?.v.in === false)); }
  listOk(c) {
    if (this.away(c) && this.current(c).head.members.length > 2) throw Object.assign(new Error('You have been away for a long time. The one who started this group is asked if you are still in it. You can write when the answer has come.'), { code: 'wait' });
    if (this.unknown(c) || this.goneFrom(c) || this.split(c) || this.stillIn(c)) throw Object.assign(new Error('Somebody has come or gone, and this device does not have the new list of members yet. Nothing is sent before it comes.'), { code: 'wait' });
  }
  out(c) { const g = this.current(c); return !!g && this.view(c).next.some((m) => m.g === g.key && Array.isArray(m.outs) && m.outs.includes(this.outer.iid)); }
  same(c, g, { g: to, out }, name = false) { const k = (x) => J([[...x.head.members].sort(), name && x.head.title]); return !out?.length && !!g?.head && c.gens.some((x) => x.g === to && x.head && k(x) === k(g)); }
  /** What a conversation's messages come to, made once for each change: shown (sorted), next (the creator's), checks. */
  view(c) {
    const had = this.views.get(c.cid); if (had) return had; const l = Object.values(c.msgs), at = new Map(c.gens.map((g) => [g.key, g])), v = { msgs: [], next: [], checks: [], calls: [], left: [], byes: [], count: [] };          // count: what 0.10 counts as read: a change of the members and of the name too (markRead)
    // I have left: what others write there after that is not for me, though the keys are the same until the one who started the group has made a new list.
    // By the order at the servers: what I had seen lay at one of them before my "leave". Or by the time that is shown, but not for what my "leave" builds on: a clock may be wrong.
    const first = new Map(); for (const m of l) { if (m.kind === 'next' && m.from === c.creator) v.next.push({ g: m.g, t: m.t, to: parse(m.body).g, outs: parse(m.body).out }); if (m.kind === 'leave') { v.left.push(m); const k = m.from + m.g, was = first.get(k); if (!was || (m.shown ?? m.t) < (was.shown ?? was.t) || ((m.shown ?? m.t) === (was.shown ?? was.t) && m.mid < was.mid)) first.set(k, m); } } v.byes = [...first.values()];          // one from each person in each list: a thousand say no more than one
    const mine = v.left.some((m) => m.from === this.outer.iid), byes = new Map(), bye = (key) => { if (!byes.has(key)) byes.set(key, mine && at.has(key) ? this.leftAt(c, v, this.outer.iid, at.get(key).g) : []); return byes.get(key); }, knew = mine ? this.builtOn(c, v.left.filter((m) => m.from === this.outer.iid)) : new Set(), after = (m) => mine && (said(m) || m.kind === 'leave') && m.from !== this.outer.iid && bye(m.g).length > 0 && ((!knew.has(m.mid) && bye(m.g).some((y) => (m.shown ?? m.t) > (y.shown ?? y.t))) || this.cameAfter(at.get(m.g), m, 'late')); v.hid = new Set();
    for (const m of l) { if (after(m)) { v.hid.add(m.mid); continue; } if (m.kind === 'check1' || m.kind === 'check2') v.checks.push(m); if (m.kind === 'call') v.calls.push({ from: m.from, t: m.t, shown: m.shown, mid: m.mid, body: parse(m.body) }); if (!['text', 'file', 'leave', 'next'].includes(m.kind) || (m.kind === 'leave' && first.get(m.from + m.g) !== m)) continue;
      if (m.kind === 'next' && parse(m.body).again) continue;          // said once more in an older generation, only for the order there
      if (m.from !== this.outer.iid && !(m.kind === 'next' && this.same(c, at.get(m.g), parse(m.body), true))) v.count.push(m);
      if (m.kind === 'next' && this.same(c, at.get(m.g), parse(m.body))) continue;          // begun anew with the same people (renew): no news to anybody. A new name has a line of its own
      const mg = at.get(m.g), nx = c.gens.filter((y) => y.head && y.g > mg.g && y.head.t < m.t), top = Math.max(...nx.map((y) => y.g)); m.old = this.cameAfter(mg, m) || (nx.length > 0 && nx.every((y) => y.g < top || !y.head.members.includes(m.from))); v.msgs.push(m); }                      // old: from somebody who had been taken out, by the order at the servers, or by the writer's own time
    // Somebody has come in, by my own comparison of the lists and not by the creator's word: an app that says nothing of it cannot hide it. Told where the new list begins.
    const hs = c.gens.filter((g) => g.head).sort((a, b) => a.g - b.g || a.head.t - b.head.t); if (c.creator !== this.outer.iid) {          // what the group is for, once in the chat for who comes in: by the number of the list I came in by (two devices can add somebody in the same moment), and by that of the first list after the last one that I was taken out of
      const out = Math.max(-1, ...v.next.filter((y) => at.has(y.g) && Array.isArray(y.outs) && y.outs.includes(this.outer.iid)).map((y) => at.get(y.g).g)), again = out < 0 ? undefined : hs.find((y) => y.g > out)?.g;
      for (const n of new Set([at.get(c.first)?.g, again])) { const h = hs.find((y) => y.g === n && y.head.about && !(mine && bye(y.key).length)); if (h) v.msgs.push({ mid: 'about ' + h.key, g: h.key, from: c.creator, t: h.head.t, shown: Math.min(h.head.t, h.at || h.head.t), kind: 'about', body: h.head.about }); }
    }
    for (let i = 1; i < hs.length; i++) { if (mine && bye(hs[i].key).length) continue; const was = new Set(hs[i - 1].head.members), who = hs[i].head.members.filter((x) => !was.has(x)); if (who.length && was.has(this.outer.iid)) v.msgs.push({ mid: 'in ' + hs[i].key, g: hs[i].key, from: c.creator, t: hs[i].head.t, shown: Math.min(hs[i].head.t, hs[i].at || hs[i].head.t), kind: 'in', body: J(who) }); const name = hs[i].head.title; if (name && !hs.some((x) => x.g === hs[i].g - 1 && x.head.title === name) && name !== hs[i - 1].head.title && was.has(this.outer.iid)) v.msgs.push({ mid: 'named ' + hs[i].key, g: hs[i].key, from: c.creator, t: hs[i].head.t, shown: Math.min(hs[i].head.t, hs[i].at || hs[i].head.t), kind: 'named', body: name }); }
    v.calls = callsOf(v.calls.sort((x, y) => x.t - y.t || (x.mid < y.mid ? -1 : 1))); v.open = [...v.calls.values()].filter((k) => !k.over); v.msgs.sort((x, y) => x.shown - y.shown || (x.mid < y.mid ? -1 : 1)); this.views.set(c.cid, v); const none = (m) => m.kind === 'leave' && this.leaveSays(c.cid, m) === null; v.msgs = v.msgs.filter((m) => !none(m)); v.count = v.count.filter((m) => !none(m)); return v;
  }
  newConv(iids, title = '') {
    const no = iids.find((i) => this.isShut(i)); if (no) throw new Error(`You have blocked ${this.nameOf(no)}. To write to them, unblock them first.`);
    title = cut(title);
    const r = P.randomBytes(16), cid = b64u(M.cidOf(this.me.iid, r)); this.gen({ cid, r, g: 1 }, [this.outer.iid, ...iids], title); this.setSelf('accept/' + cid, { yes: true }); return cid;
  }
  gen({ r, g }, members, title, anew) {
    const cards = members.map((i) => (i === this.outer.iid ? M.readCard(this.cardBytes) : this.cardOf(i))); if (cards.some((c) => !c)) throw new Error('A card is missing'); if (cards.length > M.MOST) throw new Error('At most ' + M.MOST + ' members for now');
    const w = this.warmed; delete this.warmed; const ok = w && w.g === g && w.sum === J([title, this.outer.servers]) && w.cid === b64u(M.cidOf(this.me.iid, r)), G = ok ? w.G : P.randomBytes(32); this.used = ok ? { G: b64u(G), keys: w.keys } : null; const servers = this.outer.servers, v = { r: b64u(r), g, G: b64u(G), creator: this.outer.iid, title, servers }, cid = b64u(M.cidOf(this.me.iid, r)), about = this.S.convs[cid] && title ? this.aboutOf(this.S.convs[cid]) : '', before = this.S.convs[cid] ? this.tops(this.S.convs[cid]) : [];
    this.setSelf('conv/' + cid + '/' + b64u(H('gen', G)).slice(0, 22), v); const c = this.S.convs[cid], x = c.gens.find((y) => y.G === v.G), t = c.maxT = Math.max(this.now(), c.maxT + 1);
    const h = M.makeMsg(this.me, this.cap(c, x), { cid: unb64u(cid), g, t, after: [], kind: 'head', body: J(this.listOf(c, x, cards, title, about, before, anew)) });
    x.head = { mid: b64u(h.mid), t, title, about, members: cards.map((k) => b64u(k.iid)), ...x.pre, b: this.post(x.key, h.blob, false, true) }; delete x.pre; x.till = this.today() + M.KEPT;
    const told = new Set((anew ? [] : before).flatMap((y) => y.head.members)); const out = [...told].some((i) => !x.head.members.includes(i)); for (const k of cards) if (!eq(k.iid, this.me.iid)) { const i = b64u(k.iid), needs = !told.has(i) || !!c.missed?.[i]; if (!needs && !(out && k.servers.some((u) => !x.servers.includes(u)))) continue; delete c.missed?.[i]; this.invite(c, x, k, !needs); }          // who is in the generation before finds the key there, in "next"; but not when it is begun anew: its list is gone from the servers, and who has not read it cannot read "next" either
    this.touch(c); this.changed(); this.ensure(); for (const u of this.servers()) this.kick(u); return x;
  }
  /** The head of a conversation: a list of who is there, each with the key and the checksum of their card. The cards lie in a box of their own, which goes on as long as nobody is taken out: whoever has been could
   *  write in the old one. Then the same bytes are laid in a new one, so that nobody who stays has anything to fetch. */
  listOf(c, x, cards, title, about, before, anew) {
    const l = before, now = cards.map((k) => b64u(k.iid)), go = !anew && l.length === 1 && l[0].head.members.every((i) => now.includes(i)) && J(l[0].servers) === J(x.servers) ? l[0].head.kc : null, kc = go || b64u(P.randomBytes(32)), at = {}, out = [];
    for (const [n, k] of cards.entries()) { const was = l.map((y) => y.head.cards[now[n]]).find((y) => y && bh(M.cardBlob(unb64u(y[0]), k.bytes)) === y[1]), key = was ? unb64u(was[0]) : P.randomBytes(32), blob = M.cardBlob(key, k.bytes); at[now[n]] = [b64u(key), bh(blob)]; if (!go || !was || !l[0].head.cards[now[n]]) out.push(blob); }
    x.pre = { kc, cards: at, lack: [] }; const box = this.cardBox(c, { head: { kc }, servers: x.servers }); for (const b of out) this.post(box.key, b, false, true);
    return { box: b64u(this.cap(c, x).addr), title, ...(about ? { about } : {}), kc, by: b64u(this.cardBytes), list: now.map((i) => [i, ...at[i]]) };
  }
  tops(c) { const g = this.current(c)?.g; return c.gens.filter((x) => x.head && x.g === g); }
  settleSoon() { if (!this.settleT) this.settleT = setTimeout(() => { this.settleT = 0; if (this.running) try { this.settle(); } catch (e) { this.log('settle', e.message); } }, 500 + Math.random() * 3000); }
  /** Another device of mine has changed a group. Its list comes now; if it was closed too early, I make it. */
  settleLate() { clearTimeout(this.lateT); this.lateT = setTimeout(() => { if (this.running) this.settleSoon(); }, 6000); this.lateT.unref?.(); }
  /** What only I can put right, worked out from what is there (so it does not matter which of my devices is open, or when): a card that two of my devices made at once; and for each group of mine, who is in it.
   *  That is in the self store, one entry for each person I have added or taken out ("mem/CID/IID"), with the "leave" messages of theirs that it answers; so two devices that change a group at once, even
   *  generations apart, end with both changes. */
  settle() {
    if (this.S.mine2) { const v = M.readCard(this.cardBytes).version; if (v <= this.S.mine2 && v < Number.MAX_SAFE_INTEGER) this.issueCard(); this.S.mine2 = 0; this.changed(); }
    for (const c of Object.values(this.S.convs)) if (c.creator === this.outer.iid) try { this.settleOne(c); } catch (e) { if (e.message === LOCKED) this.sayLocked(); else this.log('settle', c.cid, e.message); }
  }
  mem(c, i) { return this.S.self['mem/' + c.cid + '/' + i]; }
  /** The leaves that are written down with it: none, if what stands there is no list, else they could never be taken out. */
  noted(c, i) { const l = this.mem(c, i)?.v.left; return Array.isArray(l) ? l : []; }
  leaves(c, i) { return this.view(c).left.filter((m) => m.from === i).map((m) => m.mid); }
  /** Those that are not answered yet. Not one from the same list as one that is, or from a list with a lower number: another device of theirs has sent it late, and they may have been taken in again since. (The lists between do not
   *  tell: one without them can have been made because of this very "leave", or by a device of mine that did not know they were in.) */
  leavesNow(c, i) { const done = this.noted(c, i), l = this.view(c).left.filter((m) => m.from === i), no = (m) => c.gens.find((g) => g.key === m.g)?.g ?? -1, had = l.filter((m) => done.includes(m.mid)), top = Math.max(-1, ...had.map(no)); return l.filter((m) => !done.includes(m.mid) && no(m) >= top && !had.some((x) => x.g === m.g)).map((m) => m.mid); }
  setMem(c, i, yes) { this.setSelf('mem/' + c.cid + '/' + i, { in: yes, left: [...new Set([...this.noted(c, i), ...this.leaves(c, i)])].slice(-50) }); }          // also those that another device of mine has read and this one has not
  settleOne(c) {
    const l = this.tops(c); if (!l.length || l.some((g) => g.head.members.some((i) => !this.cardOf(i)))) return; const p = 'mem/' + c.cid + '/', added = this.selfKeys(p).filter((k) => this.S.self[k].v.in).map((k) => k.slice(p.length)), all = [...new Set([...l.flatMap((g) => g.head.members), ...added])];
    let want = all.filter((i) => { if (i === this.outer.iid) return true; const e = this.mem(c, i)?.v; return this.cardOf(i) && (!e || e.in) && !this.leavesNow(c, i).length; });
    if (this.homeRead()) for (const i of all) if (this.mem(c, i)?.v.in !== false && this.leavesNow(c, i).length && i !== this.outer.iid && !this.locked('mem/' + c.cid + '/' + i)) this.setMem(c, i, false);          // who has left is written down as out: a "leave" is gone from the servers after sixty days, and another device of mine may not have read it
    if (want.length > M.MOST) { const t = (i) => (i === this.outer.iid ? -1 : this.mem(c, i)?.t || 0), s = [...want].sort((a, b) => t(a) - t(b) || (a < b ? -1 : 1)), no = s.slice(M.MOST); want = want.filter((i) => !no.includes(i)); for (const i of no) this.setMem(c, i, false); this.alarm(`A group has at most ${M.MOST} members. Left out: ${no.map((i) => this.nameOf(i)).join(', ')}.`); }
    const key = (x) => J([...x].sort()), w = key(want), title = cut(this.S.self['title/' + c.cid]?.v.v ?? this.current(c).head.title); if (l.some((g) => key(g.head.members) !== w || g.head.title !== title || (title && (g.head.about || '') !== this.aboutOf(c))) || this.stray(c)) this.regen(c, want, title);
    const to = this.tops(c)[0], top = to.g, told = new Set(Object.values(c.msgs).filter((m) => m.kind === 'next' && m.from === c.creator && parse(m.body).keys).map((m) => m.g)); for (const x of c.gens) if (x.head && x.g < top && !told.has(x.key)) this.send(c.cid, 'next', this.nextBody(c, x, to, x.head.members.filter((i) => !want.includes(i))), x);          // also in a branch that lost: somebody may see himself as a member there
    this.nameOut(c, want);
  }
  /** Whoever is taken out keeps the key of every generation they were in, not only of the last: so each of those gets a "next" that names them. */
  nameOut(c, want) {
    const top = this.tops(c)[0].g, had = new Map(); for (const m of this.view(c).next) had.set(m.g, [...(had.get(m.g) || []), ...(m.outs || [])]);
    for (const x of c.gens) if (x.head && x.g < top) { const out = x.head.members.filter((i) => !want.includes(i) && !had.get(x.key)?.includes(i)); if (out.length) this.send(c.cid, 'next', J({ g: top, out, again: 1 }), x); }
  }
  /** What my group is for: as I have written it, on any of my devices; else as the list says. A device of mine with an older version makes a list without it, and then the next of mine puts it back (settleOne). */
  aboutOf(c) { return cutAbout(this.S.self['about/' + c.cid]?.v.v ?? this.current(c)?.head.about); }
  nextG(c) { return Math.max(...c.gens.map((x) => x.g)) + 1; }
  /** Whoever my own store says is out gets into no new generation, not for a moment, whatever list it is made from. And its number is above all that I have a key of: one whose list is gone from the servers must not
   *  stand beside it. */
  regen(c, members, title, anew) {
    if (!c.gens.some((g) => this.notOut(g))) delete c.heldMs;          // its own fifteen seconds: not what is left from an earlier list, nor those of an invitation that is stuck
    members = members.filter((i) => i === this.outer.iid || this.mem(c, i)?.v.in !== false); const l = this.tops(c), g = this.nextG(c); if (g > Number.MAX_SAFE_INTEGER) throw new Error(LOCKED);          // nobody could read a higher one
    const to = this.gen({ r: unb64u(c.r), g }, members, title, anew);
    for (const x of l) this.send(c.cid, 'next', this.nextBody(c, x, to, x.head.members.filter((i) => !members.includes(i))), x); this.nameOut(c, members);
  }
  /** base: the list the person saw when they chose; only what they changed in it is changed. about: what the group is for, in the same new list: who comes in reads the new words, and who goes does not. */
  async setMembers(cid, members, title, base, about) {
    if (cutAbout(about) && !(title === undefined ? this.current(this.S.convs[cid])?.head.title : cut(title))) throw new Error('Only a group has a description');
    const c = this.S.convs[cid]; if (c.creator === this.outer.iid && members.length <= M.MOST) await this.warm(c, members, title === undefined ? this.current(c)?.head.title : cut(title)); const g = this.current(c), now = g.head.members; if (c.creator !== this.outer.iid) throw new Error('Only the one who started the group can do that');
    if (!members.includes(this.outer.iid)) throw new Error('You started this group'); base ||= now; const add = members.filter((i) => !base.includes(i)), out = base.filter((i) => !members.includes(i)), want = [...new Set([...now.filter((i) => !out.includes(i)), ...add])];
    if (want.length > M.MOST) throw new Error('At most ' + M.MOST + ' members for now');
    if (g.g >= Number.MAX_SAFE_INTEGER || [...add, ...out].some((i) => this.locked('mem/' + cid + '/' + i)) || (title !== undefined && this.locked('title/' + cid)) || (about !== undefined && this.locked('about/' + cid))) throw new Error(LOCKED);          // else somebody taken out would come back by himself (settleOne)
    for (const i of add) this.setMem(c, i, true); for (const i of out) this.setMem(c, i, false); if (title !== undefined) this.setSelf('title/' + cid, { v: (title = cut(title)) }); if (about !== undefined) this.setSelf('about/' + cid, { v: cutAbout(about) }); this.regen(c, want, title ?? g.head.title);
  }
  /** What the group is for, by the one who started it. Empty: none. */
  setAbout(cid, text) {
    const c = this.S.convs[cid], g = c && this.current(c); if (!g || c.creator !== this.outer.iid) throw new Error('Only the one who started the group can do that'); if (!g.head.title) throw new Error('Only a group has a description');
    if (g.g >= Number.MAX_SAFE_INTEGER || this.locked('about/' + cid)) throw new Error(LOCKED); const v = cutAbout(text); if (v === this.aboutOf(c)) return; this.setSelf('about/' + cid, { v }); this.regen(c, g.head.members, g.head.title);
  }
  /** newKey: I have a contact with their address and another key, and have asked them. seen: the members that were shown when I was asked: a yes does not count for somebody who has come in since. */
  accept(cid, yes, newKey = false, seen = null) {
    const c = this.S.convs[cid], known = !!this.S.self['contact/' + c.creator]; if (yes && !known && !newKey && this.list().find((x) => x.cid === cid)?.twin) throw twin(this.nameOf(c.creator)); const more = yes && seen ? (this.current(c)?.head.members || []).filter((i) => !seen.includes(i)) : []; if (more.length) throw Object.assign(new Error(`Somebody has come in since you were asked: ${more.map((i) => this.nameOf(i)).join(', ')}. Look once more.`), { code: 'more' });
    const had = this.S.self['accept/' + cid]?.v, one = had?.one || had?.was;          // in a no the mark is called `was`: 0.10 writes a yes over a no that has `one`, when a text of that device goes
    this.setSelf('accept/' + cid, { yes: !!yes, ...((yes ? (one && !this.wider(c)) || (!this.current(c) && this.asksFirst(c) && !c.gens.at(-1)?.title) : one) ? { [yes ? 'one' : 'was']: true } : {}) }); if (yes && !known) this.setSelf('contact/' + c.creator, { how: this.asked?.get(c.creator) === 'yes' ? 'lookup' : 'group' }); this.ensure(true);
  }
  /** All conversations, newest first, as the page shows them. */
  list() {
    return Object.values(this.S.convs).map((c) => {
      const g = this.current(c), a = this.S.self['accept/' + c.cid], known = c.creator === this.outer.iid || !!this.S.self['contact/' + c.creator], members = g?.head.members || [c.creator, this.outer.iid], others = members.filter((x) => x !== this.outer.iid);
      const { msgs, count } = this.view(c), title = g?.head.title || c.gens.at(-1)?.title || '';
      const rd = this.S.self['read/' + c.cid]?.v || {}, theirs = msgs.filter((m) => m.from !== this.outer.iid && !MADE.has(m.kind)), isRead = (m) => (m.late && rd.d) || m.shown <= (rd.t || 0), below = theirs.filter(isRead), late = rd.d ? this.perDay((rd.own ? theirs : count).filter(isRead), rd.f).reduce((s, [k, n]) => s + Math.min(n, Math.max(0, n + this.goneOf(c, k, rd.own) - ((rd.own || rd.d)[k] || 0))), 0) : 0, wider = this.wider(c), request = this.asksFirst(c) || wider;
      return { cid: c.cid, creator: c.creator, title, about: (title && g?.head.about) || '', members, others, group: members.length > 2 || !!title, ready: !!g, request, wider, twin: request && this.contacts().some((k) => k.iid !== c.creator && k.name === this.cardOf(c.creator)?.name), like: request ? this.likes(c.creator) : null, twins: this.twins(members), declined: a?.v.yes === false || this.unseen(c) || this.isAway(c, g), known, deleted: !!c.deleted, hushed: this.isHushed(c.cid), msgs, last: msgs.at(-1)?.shown || 0, out: this.out(c) || this.iLeft(c), left: this.iLeft(c), leaving: members.filter((i) => i !== this.outer.iid && i !== c.creator && this.hasLeft(c, i)), theirs: theirs.length, unread: theirs.length - below.length + late, asked: this.away(c), unlisted: c.creator === this.outer.iid && c.gens.length > 1 && this.notOut(g) ? (this.now() - g.at > 2000 ? 'yes' : 'soon') : '', behind: !!g && (c.gens.some((x) => !x.head && x.g > g.g && this.now() - (x.at || 0) > 60_000) || this.view(c).next.some((m) => m.to > g.g && !m.outs?.includes(this.outer.iid) && this.now() - m.t > 60_000)),
        lost: this.missing(c.cid).map(([, by]) => by) };
    }).filter((c) => !c.declined).sort((a, b) => b.last - a.last);
  }
  /** How far a message of mine has come: 0 waiting, 1 on one server, 2 on all. */
  sent(cid, m) { const g = this.S.convs[cid].gens.find((x) => x.key === m.g), b = this.S.boxes[m.g], v = m.h && b?.have[m.h]; return !m.h || v === 1 ? (m.one || this.S.jobs?.some((j) => j.mid === m.mid) ? 1 : 2) : v?.length ? 1 : 0; }
  /** Read: up to a time, and how many of theirs that was. One that comes late, above it, makes the count higher: unread. No clock is compared: my devices' clocks differ.
   *  Counted for each day that the writers stated (d, from day f; what is older in one, "old"): when old messages are deleted, their days fall away, and a late one is seen all the same. */
  perDay(l, f) { const d = new Map(); for (const m of l) { const x = Math.floor(m.t / 86400_000), k = x < f ? 'old' : String(x); d.set(k, (d.get(k) || 0) + 1); } return [...d]; }
  /** How many of a day have been deleted after they were read. own: without the changes of members and name. */
  goneOf(c, k, own) { return (c.went?.[k] || 0) - (own ? c.wentMade?.[k] || 0 : 0); }
  /** Two numbers for each day: `own` counts what can be unread, and counts here. `d` counts the changes of members and name too, as 0.10 does, for a device of mine that still has it; what such a one has written has only `d`. */
  markRead(cid) { const c = this.list().find((x) => x.cid === cid); if (!c?.unread) return; const old = this.S.self['read/' + cid]?.v || {}; const day = this.srvDay() ?? this.own() + 1, top = Math.max(c.last, ...c.msgs.filter((m) => m.late && day !== null && day !== undefined && m.t < (day + 1) * DAY).map((m) => m.t)), same = old.t >= top, f = same && old.d ? old.f : Math.floor(Math.min(c.last, this.now()) / DAY) - 12, s = this.S.convs[cid], sum = (l, was, own) => { const d = Object.fromEntries(this.perDay(l, f)); for (const k of Object.keys(d)) d[k] += this.goneOf(s, k, own); if (same) for (const [k, n] of Object.entries(was || {})) d[k] = Math.max(n, d[k] || 0); return d; };
    this.setSelf('read/' + cid, { t: top, f, d: sum(this.view(s).count, old.d), own: sum(c.msgs.filter((m) => m.from !== this.outer.iid && !MADE.has(m.kind)), old.own, true) }); }          // top: what looks as if it were written later than now, and was not by the server's day, was read all the same: it is this device's clock that is behind, and the others of mine go by the true time

  // ---------- contacts (SPEC 6.2, 6.3) ----------
  /** A contact of mine whose address only looks like this one's: another letter that is drawn the same, or a figure for a letter. */
  likes(iid) { const n = this.cardOf(iid)?.name; if (!n || this.S.self['contact/' + iid]) return null; const k = nameKey(n); return this.contacts().find((x) => x.iid !== iid && x.name !== n && nameKey(x.name) === k)?.name || null; }
  /** A contact by address, if I have exactly one. */
  /** Members with the address of a contact of mine and another key, whom I have not taken as a contact: the creator says that they are that person, and nobody has compared. */
  twins(members) { const l = this.contacts(), mine = new Set(l.map((k) => k.iid)), names = new Set(l.map((k) => k.name)); return members.filter((i) => i !== this.outer.iid && !mine.has(i) && names.has(this.cardOf(i)?.name)); }
  byName(name) { const n = M.normName(name), l = this.contacts().filter((c) => c.name === n); if (l.length > 1) throw new Error(`Two contacts have the address ${n}, with different keys`); return l[0] || null; }
  /** newKey: the person has said yes to another identity with a name that is known already. */
  addContact(card, how, newKey = false) {
    if (eq(card.iid, this.me.iid)) throw new Error('This is your own card');
    const id = b64u(card.iid), old = this.S.self['contact/' + id]?.v, other = !old && this.contacts().find((c) => c.name === card.name);
    if (other && !newKey) throw twin(card.name);
    this.putCard(card.bytes); if (!old || RANK[how] > RANK[old.how]) this.setSelf('contact/' + id, { ...this.wasOf(old), how, at: this.now() }); return id;
  }
  /** By email address, at the directory: {card, checked}. */
  async lookup(name) {
    const n = M.normName(name); if (!this.cardsUrl) throw new Error('No card directory is set'); if (!n.includes('@')) throw new Error('Only email addresses can be looked up. Ask them for their card.');
    let r; try { r = await this.net(this.cardsUrl, 'card', { name: n }); } catch (e) { throw e.code === 'none' ? Object.assign(new Error(`${n} is not in the card directory`), { code: 'none' }) : new Error(e.code === 'net' ? 'The card directory does not answer. Is there a connection to the Internet?' : 'The card directory does not answer: ' + e.message); }
    const c = M.readCard(unb64u(r.card)); if (c.name !== n) throw new Error('the directory gave another card'); return { card: c, checked: r.checked };
  }
  /** Is my own address in the directory, with my newest card? 'yes', 'no', 'other' (somebody else has it), 'none' (my name is no address) or null (not known now). */
  async listed() {
    const n = this.me.name; if (!this.cardsUrl || !n.includes('@')) return this.dir = 'none';
    try { const { card } = await this.lookup(n); if (b64u(card.iid) !== this.outer.iid) this.dir = 'other'; else { this.dir = 'yes'; const mine = M.readCard(this.cardBytes); if (card.version < mine.version) await this.net(this.cardsUrl, 'put', { card: b64u(mine.bytes) }); } } catch (e) { this.dir = e.code === 'none' ? 'no' : this.dir ?? null; }
    this.onchange(); return this.dir;
  }
  /** Only the device that asked can try the code: five tries by anybody who knows my iid would else burn it. */
  /** Which mailed code is ours: from R, so that the owner may type it on another of their devices; never from the device's own secret, which the passcode masks (whoever had both could try passcodes without asking a server). */
  claimKey() { return b64u(P.mac(this.R, 'claim')); }
  async claim() { return this.net(this.cardsUrl, 'claim', { card: b64u(this.cardBytes), k: this.claimKey() }); }
  async confirm(code) { await this.net(this.cardsUrl, 'confirm', { iid: this.outer.iid, code: String(code), k: this.claimKey() }); return this.listed(); }
  /** Somebody I do not know wants to talk: does the directory know them by that address? */
  askKeeps = 3600_000;
  askAbout(iid) { const p = this.asking ||= new Map(); if (!p.has(iid)) p.set(iid, this.askDir(iid).finally(() => p.delete(iid))); return p.get(iid); }
  async askDir(iid) { const m = this.asked ||= new Map(), at = this.askedAt ||= new Map(); if (m.get(iid) && performance.now() - at.get(iid) < this.askKeeps) return m.get(iid); const c = this.cardOf(iid); let v = 'no'; try { v = b64u((await this.lookup(c.name)).card.iid) === iid ? 'yes' : 'other'; } catch (e) { v = e.code === 'none' || !c.name.includes('@') ? 'no' : null; } if (v) { m.set(iid, v); at.set(iid, performance.now()); } else m.delete(iid); this.onchange(); return v; }          // (good for an hour: an app can be open for weeks, and an address can get another owner. Until the new answer has come the old one stays, for it is what stands on the screen, and accept() writes down what was shown)
  contacts() { return this.selfKeys('contact/').map((k) => { const iid = k.slice(8), c = this.cardOf(iid); return c && { iid, name: c.name, display: c.display, ...this.S.self[k].v, code: M.code(c.iid), servers: c.servers }; }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name)); }
  // ---------- calls (docs/protocol.md 9.12): the messages. The sound itself is the page's matter ----------
  /** My clock, put right by my home servers' (askInfo). */
  callClock() { return this.now() - (this.ahead || 0); }
  /** May there be a call here? Only between two, where both have said yes and nobody has left or is shut out. Of the other's yes I know only by something that they have written here (spoke: it has been deleted since): before that a call would ring where nobody hears it. */
  canCall(cid) {
    const c = this.S?.convs[cid], g = c && this.current(c), l = g?.head.members; if (l?.length !== 2 || g.head.title || c.gens.at(-1)?.title || this.S.self['accept/' + cid]?.v.yes === false || this.asksFirst(c) || this.wider(c) || this.unseen(c) || this.isAway(c, g) || this.out(c) || this.iLeft(c)) return false;
    const other = l.find((i) => i !== this.outer.iid); return !this.isShut(other) && (c.creator !== this.outer.iid || !!c.spoke || Object.values(c.msgs).some((m) => m.from === other));
  }
  /** The call that rings or is on in this conversation (calls.mjs), or null. */
  callIn(cid) { const c = this.S?.convs[cid], all = c && this.view(c).open; if (!all?.length || !this.canCall(cid)) return null; const m = this.current(c).head.members, k = callNow(all.filter((x) => m.includes(x.by)), this.outer.iid, this.callClock()); return k && { ...k, cid }; }          // (not from one who was in the list once: they would ring in the name of the other)
  /** A place at a relay: the first of my home servers that has one, and one that was down a moment ago is asked last. -> { at, user, word }, or null: no calls from here. Throws when none of them answers, or when I have had too many from those that have one. not: those whose relay gave no place just now. */
  async callPass(not = [], cid = null) { let heard = false, slow = null; const g = cid && this.current(this.S.convs[cid]), takes = g ? [...g.servers, ...g.head.members.filter((i) => i !== this.outer.iid).flatMap((i) => this.cardOf(i)?.servers || [])] : this.outer.servers, far = (u) => Number(!takes.includes(u)), down = (u) => Number(this.status.get(u) === 'down'), l = this.outer.servers.filter((u) => !not.includes(u)); for (const at of l.sort((a, b) => far(a) - far(b) || down(a) - down(b))) { try { const r = await this.authed(at, 'relay', {}); heard = true; if (r.user && r.word) return { at, user: r.user, word: r.word }; } catch (e) { this.log('relay', at, e.message); if (e.code === 'slow') slow = e; heard ||= e.code !== 'net'; } } if (slow) throw slow; if (!heard && l.length) throw new Error('No answer from your servers.'); return null; }
  /** The relay of an offer (k: from callIn), only if it stands beside a home server of the one who calls, and beside a server that I talk with anyhow: one of my own, or one of this conversation. Their card alone is not enough: whoever calls writes it, and could send me to any address, and see mine. */
  callRelay(k) { const at = k.offer.r.at, card = k.mine ? { servers: this.outer.servers } : this.cardOf(k.by); return card?.servers.includes(at) && [...this.outer.servers, ...(this.current(this.S.convs[k.cid])?.servers || [])].includes(at) ? k.offer.r : null; }
  callStart(cid, w, r) { if (!this.canCall(cid)) throw new Error('No call can be made here'); if (this.callIn(cid)) throw new Error('There is a call here already'); const id = b64u(P.randomBytes(16)); this.callSay(cid, { id, is: 'offer', till: Math.round(this.callClock()) + RINGS, r, w }); return id; }
  /** What the other side would throw away is never sent: else it would ring here and nowhere else. */
  callSay(cid, b) { if (!callOk(b)) throw new Error('This browser gave nothing that a call can be made of'); this.send(cid, 'call', J(b)); }
  callAnswer(cid, id, w) { const k = this.callIn(cid); if (k?.id !== id || k.mine || k.on) throw new Error('The call is over'); this.callSay(cid, { id, is: 'answer', w }); }
  /** No to one that rings, or the end of one that is on; also of one that does not count, because both have called: else it would ring when the other one is over. One that is over needs no word more. */
  callEnd(cid, id, lost = false) { const c = this.S?.convs[cid], k = c && this.view(c).calls.get(id); if (!k || k.over) return false; const mine = k.by === this.outer.iid, is = lost && k.answer ? 'lost' : k.answer || mine ? 'end' : 'no'; this.callSay(cid, { id, is, ...(mine && is === 'end' ? { on: !!k.answer } : {}) }); return true; }
  /** How a call has ended: no, end, lost (the line broke); or null. */
  callOver(cid, id) { const c = this.S?.convs[cid]; return (c && this.view(c).calls.get(id)?.over?.is) || null; }
  /** The one who was asked goes out before the line has opened. If another device of mine has answered too, it may be that one which talks: then without a word. sent: this device has answered. */
  callDrop(cid, id, sent = true) { const c = this.S?.convs[cid], k = c && this.view(c).calls.get(id); return !!k && k.answers <= Number(sent) && this.callEnd(cid, id); }
  /** The numbers of all calls here that I know of, over or not. */
  /** The calls here that nobody took: see calls.mjs. In a group nobody calls. */
  callsMissed(cid) { const c = this.S?.convs[cid], h = c && this.current(c)?.head, m = h?.members; if (m?.length !== 2 || h.title) return [];
    const v = this.view(c), now = this.callClock(); if (!(now >= v.missed?.from && now < v.missed.to)) v.missed = { from: now, to: Math.min(...v.open.map((k) => k.offer.till).filter((t) => t > now)), l: notTaken(new Map([...v.calls].filter(([, k]) => m.includes(k.by))), now) }; return v.missed.l; }          // kept until a message comes or one has rung out: the page asks some times each time it is drawn
  callIds(cid) { const c = this.S?.convs[cid]; return c ? [...this.view(c).calls.keys()] : []; }
  /** Has this conversation been read since this device last had no network? Before that I do not know what my other devices have done. */
  callFresh(cid) { const c = this.S?.convs[cid], g = c && this.current(c); return !!g && this.homeSeen() && this.allRead(g); }
  checkCI(a, b) { return lp('check', unb64u(a), unb64u(b)); }
  /** Starts a check: -> the 4 digits to tell them by another channel. */
  checkStart(cid) {
    const l = this.list().find((c) => c.cid === cid); if (l.members.length !== 2) throw new Error('A check is between two people');
    const to = l.others[0], d = digits(4), run = P.randomBytes(16), y = C.scalar(), Ya = C.share(C.generator(te(d), this.checkCI(this.outer.iid, to), run), y);
    this.setSelf('check/' + b64u(run), { y: b64u(C.scalarBytes(y)), Ya: b64u(Ya), to, cid, at: this.checkAt(cid), dev: this.myDev() }); this.digits = { run: b64u(run), d, cid }; this.send(cid, 'check1', J({ run: b64u(run), Ya: b64u(Ya) })); return d;
  }
  checkTags(run, K, Ya, Yb) { const i = C.isk(run, K, Ya, te('A'), Yb, te('B')); return { A: P.mac(i, 'check A'), B: P.mac(i, 'check B') }; }
  /** What others name and I have not got, after a minute: [the message's id, who named it]. */
  missing(cid) { const c = this.S.convs[cid]; return c.gens.flatMap((x) => Object.entries(x.lost).filter(([id, y]) => !c.msgs[id] && this.now() - y.at > 60_000).map(([id, y]) => [id, y.by])); }
  /** The checks that are over, on all my devices: [run, 'yes' or 'no', with whom, the conversation]. */
  checked() { return this.selfKeys('check/').map((k) => [k.slice(6), this.S.self[k].v]).filter(([, v]) => v.done).map(([run, v]) => [run, v.done, v.to, v.cid]); }
  /** The check that waits for my digits in this conversation, if there is one. */
  checkWaiting(cid) {
    const c = this.S.convs[cid], l = this.view(c).checks, m = l.filter((x) => x.kind === 'check1' && x.from !== this.outer.iid && this.now() - x.t < 86400_000).sort((a, b) => b.t - a.t)[0]; if (!m) return null; const { run } = parse(m.body); if (typeof run !== 'string') return null;
    return l.some((x) => x.kind === 'check2' && parse(x.body).run === run) ? null : { run, m };
  }
  checkAnswer(cid, typed) {
    const w = this.checkWaiting(cid); if (!w) throw new Error('No check is waiting'); const d = String(typed).replace(/\D/g, ''); if (d.length !== 4) throw new Error('Type the 4 digits');
    const { run, Ya } = JSON.parse(w.m.body), r = unb64u(run), y = C.scalar(), Yb = C.share(C.generator(te(d), this.checkCI(w.m.from, this.outer.iid), r), y), t = this.checkTags(r, C.secret(y, unb64u(Ya)), unb64u(Ya), Yb);
    this.setSelf('check/' + run, { A: b64u(t.A), to: w.m.from, cid, at: this.checkAt(cid), dev: this.myDev() }); this.send(cid, 'check2', J({ run, Yb: b64u(Yb), B: b64u(t.B) }));
  }
  onCheck(c, mid, m) {
    if (m.from === this.outer.iid) return; let b, s; try { b = JSON.parse(m.body); s = this.S.self['check/' + b.run]?.v; } catch { return; } if (!s || s.to !== m.from || s.cid !== c.cid || s.done) return;
    if (s.dev && s.dev !== this.myDev()) return;          // the device that shows the digits, or where they were typed, judges, and it alone: a server that shows each of my devices another answer would else have a guess at each
    const last = (A) => { try { this.send(c.cid, 'check3', J({ run: b.run, A: b64u(A) })); } catch (e) { this.log('check3', e.message); } };          // what I found stands, also when I cannot write now (my clock, for one)
    const bad = () => { this.setSelf('check/' + b.run, { ...s, y: null, A: null, done: 'no' }); this.alarm(`The check of ${this.nameOf(m.from)} failed: wrong digits, or somebody is in between. Try once more with new digits.`, 'check/' + m.from); if (m.kind === 'check2') last(P.randomBytes(32)); };          // an answer that is not right, so that the other side hears it too, and does not take silence for a yes
    try {
      if (m.kind === 'check2' && s.y) {
        const r = unb64u(b.run), Ya = unb64u(s.Ya), Yb = unb64u(b.Yb), t = this.checkTags(r, C.secret(C.scalarFrom(unb64u(s.y)), Yb), Ya, Yb); if (!eq(t.B, unb64u(b.B))) return bad();
        this.setSelf('check/' + b.run, { ...s, y: null, done: 'yes' }); this.verified(m.from); last(t.A);
      } else if (m.kind === 'check3' && s.A) { if (!eq(unb64u(s.A), unb64u(b.A))) return bad(); this.setSelf('check/' + b.run, { ...s, A: null, done: 'yes' }); this.verified(m.from); }
    } catch { bad(); }
  }
  /** Later than every check before it, also when the clock has been set back: else an old "did not match" would hide that the new one is right. */
  checkAt(cid) { return this.selfKeys('check/').map((k) => this.S.self[k].v).reduce((t, x) => (x.cid === cid ? Math.max(t, x.at + 1) : t), this.now()); }
  /** How the newest check in this conversation went: 'yes', 'no', '' (going on), or null: there is none. */
  checkSays(cid) { const v = this.selfKeys('check/').map((k) => this.S.self[k].v).filter((x) => x.cid === cid).sort((a, b) => b.at - a.at)[0]; return v ? v.done || '' : null; }
  /** The digits that I have told, for as long as they can be used: the check is the newest one, not done, and not a day old. In memory only. */
  digitsNow(cid) { const l = this.selfKeys('check/').map((k) => [k.slice(6), this.S.self[k].v]).filter(([, x]) => x.cid === cid).sort((a, b) => b[1].at - a[1].at)[0], x = this.digits; return l && x?.cid === cid && l[0] === x.run && !l[1].done && this.now() - l[1].at < 86400_000 ? x.d : null; }
  /** An alarm about a check that failed is over when a later one went well, on whatever device of mine. */
  alarmPast(a) { if (!a.about?.startsWith('check/')) return false; const iid = a.about.slice(6), v = this.S.self['contact/' + iid]?.v, l = this.selfKeys('check/').map((k) => this.S.self[k].v).filter((x) => x.to === iid).sort((x, y) => y.at - x.at)[0]; return l?.done === 'yes' || (v?.how === 'code' && v.at > a.at); }
  verified(iid) { this.setSelf('contact/' + iid, { ...this.wasOf(this.S.self['contact/' + iid]?.v), how: 'digits', at: this.now() }); }

  // ---------- files (SPEC 5.4) ----------
  async sendFile(cid, name, type, bytes, progress = () => {}, sure = () => {}) {
    name = String(name).slice(0, 120); type = String(type || '').slice(0, 80); if (bytes.length > M.MAX_FILE) throw new Error('At most 25 MB for now');
    if (bytes.length <= M.SMALL_FILE) { sure(); return this.send(cid, 'file', J({ name, type, size: bytes.length, data: b64u(bytes) })); }
    // What did not get through is remembered for the day, by its checksum: the key, and which pieces were laid where, not the file. So the same one sent again goes on from there. Taken out while it goes: two at once must not lay their pieces in one box.
    const c = this.S.convs[cid], g = this.current(c); this.listOk(c); const sum = b64u(H('file', bytes)), id = cid + ' ' + sum, begun = this.unsent ||= new Map(), was = begun.get(id); begun.delete(id); const h = was?.day === this.today() ? was : { key: P.randomBytes(32), day: this.today(), at: {} }, { key } = h;
    const up = g.servers.filter((u) => this.status.get(u) === 'up'), n = (u) => h.at[u]?.length || 0, all = up.length ? up : g.servers, l = all.filter((u) => all.every((v) => n(v) <= n(u))), first = l[Math.floor(Math.random() * l.length)];
    let at = first; try { try { await this.upload(first, h, bytes, progress); } catch (e) { at = g.servers.find((u) => u !== first); if (!at) throw e; await this.upload(at, h, bytes, progress); } } catch (e) { if (e.code === 'net') begun.set(id, h); if (begun.size > 20) begun.delete(begun.keys().next().value); throw e; }
    if (this.joined(c, g, this.current(c))) throw Object.assign(new Error('Not sent: more people have come into the chat meanwhile. Send it again if they may have it.'), { code: 'more' }); sure();
    const mid = this.send(cid, 'file', J({ name, type, size: bytes.length, key: b64u(key), sum, at })), other = g.servers.find((u) => u !== at); if (other) { (this.S.jobs ||= []).push({ mid, key: b64u(key), from: at, to: other, n: Math.ceil(bytes.length / M.CHUNK) }); this.must = true; this.changed(); this.work(); } return mid;
  }
  /** Files that are on one server still: carried to the other, piece by piece, also after a restart. */
  async work() {
    if (this.working || !this.running) return; this.working = true;
    try {
      for (const j of [...(this.S.jobs || [])]) {
        if (this.soon(j.next)) continue; const cap = M.fileCaps(unb64u(j.key)), box = this.rd(cap);
        const there = async () => this.ends((await this.net(j.to, 'poll', { wait: 0, boxes: [{ ...box, from: 0 }] })).news);
        try { let i = await there(); while (i < j.n) { const { news } = await this.insist(() => this.net(j.from, 'poll', { wait: 0, boxes: [{ ...box, from: i }] })); if (!news[0]?.blobs.length) throw new Error('the first copy is gone'); const mx = Object.values(this.S.convs).map((c) => c.msgs[j.mid]?.x).find((x) => x !== undefined), k = news[0].days.map((d) => [Math.min(M.LIVES, Math.max(1, d[0], (mx ?? 0) - this.today())), 0]); let q = 0;          // the file is mine: it lives as long as its message, whatever the first server says
          for (const s of news[0].blobs) { const d = [k[q++] ?? [M.LIVES, 0]]; await this.insist(() => this.put(j.to, cap, [s], d)); i++; } if (!this.running) return; } if (await there() < j.n) throw new Error(j.to + ' has not kept the file'); }
        catch (e) { j.t = (j.t || 0) + 1; j.next = this.now() + Math.min(3600_000, 2000 * 2 ** j.t); if (j.t < 200) { this.changed(); continue; } for (const c of Object.values(this.S.convs)) if (c.msgs[j.mid]) { c.msgs[j.mid].one = 1; this.touch(c); } }          // given up: it is on one server, and is not said to be on both
        this.S.jobs = this.S.jobs.filter((x) => x !== j); this.changed();
      }
    } finally { this.working = false; }
  }
  /** How long the box of a file is, by a server's word. */
  ends(news) { const e = news[0]?.end ?? 0; return Number.isSafeInteger(e) && e >= 0 ? e : 0; }
  /** at: for each server the checksums of the pieces that went there, in their order. Written down before a piece goes: when the answer is lost only the server knows if it came, and is asked. */
  async upload(url, { key, at }, bytes, progress = () => {}) {
    const cap = M.fileCaps(key), n = Math.ceil(bytes.length / M.CHUNK);          // each chunk is a blob of a box of its own; its number is in the associated data and in front
    const l = at[url] ||= [], again = l.length > 0, rd = this.rd(cap), wrong = () => new Error('wrong answer from ' + url);
    if (l.length) { const { days } = await this.insist(() => this.net(url, 'days', { ...rd, hashes: l })), k = l.findIndex((_, i) => !days[i]); if (k >= 0) { if (days.slice(k).some(Boolean)) throw wrong(); l.length = k; } }          // one gone from the middle: no piece has its place there any more
    else if (this.ends((await this.insist(() => this.net(url, 'poll', { wait: 0, boxes: [{ ...rd, from: 0 }] }))).news)) throw wrong();          // a new box, and it says that something is in it
    for (let i = l.length; i < n; i++) { const p = M.encryptChunk(key, i, n, bytes.subarray(i * M.CHUNK, (i + 1) * M.CHUNK)), blob = b64u(p); l.push(bh(p)); await this.insist(() => this.put(url, cap, [blob], [[M.LIVES, 0]])); progress((i + 1) / n); }          // the same bytes each time: the server knows a piece that it has
    if (again && this.ends((await this.insist(() => this.net(url, 'poll', { wait: 0, boxes: [{ ...rd, from: n }] }))).news)) throw wrong();          // more than n: a piece that was on its way for a long time came after I had asked: the ones behind it are not in their places
  }
  /** One that was not sent since it had waited for too long goes out as a new message, with the time of today, and the old one is taken away. */
  /** What was not sent can be sent again as it is: a text, and a file that lies in the message itself. (The pieces of a large one are gone.) */
  again(m) { return !!m.unsent && (m.kind === 'text' || (m.kind === 'file' && !!parse(m.body).data)); }
  resend(cid, mid) { const c = this.S.convs[cid], m = c.msgs[mid]; if (!m || !this.again(m)) return; const id = this.send(cid, m.kind, m.body), had = !!c.deleted; this.forget(c, m); c.deleted = had; this.touch(c); return id; }
  async fetchFile(cid, m, progress = () => {}) {
    const f = JSON.parse(m.body); if (f.data !== undefined) return unb64u(f.data); const g = this.S.convs[cid].gens.find((x) => x.key === m.g), key = unb64u(f.key), cap = M.fileCaps(key), n = Math.ceil(f.size / M.CHUNK); let err; if (!(f.size > 0 && f.size <= M.MAX_FILE)) throw new Error('bad size');
    // It goes on where it was: at the other server (piece i is the same there, and one that is not opened by the key is refused), around again as long as it gets further, and when it is asked for once more: one that was broken off is kept for ten minutes.
    const x = this.half?.mid === m.mid ? this.half : { mid: m.mid, out: new Uint8Array(f.size), at: 0, i: 0 }, { out } = x; if (this.half === x) this.half = null;          // (taken out: two at once would write in it)
    for (let was = -1; was < x.i;) { was = x.i; for (const url of [f.at, ...g.servers.filter((u) => u !== f.at)].filter((u) => g.servers.includes(u)).sort((a, b) => (this.status.get(a) === 'down') - (this.status.get(b) === 'down'))) try {
      while (x.i < n) { const { news } = await this.insist(() => this.net(url, 'poll', { wait: 0, boxes: [{ ...this.rd(cap), from: x.i }] })); if (!news.length || !news[0].blobs.length) throw this.today() - Math.floor(m.t / DAY) >= M.LIVES - 1 ? new Error('This file has been deleted. Files are kept for ten days.') : new Error('the file is not (whole) on ' + url); for (const s of news[0].blobs) { if (x.i >= n) break; const p = M.decryptChunk(key, x.i, n, unb64u(s)); if (x.at + p.length > f.size) throw new Error('the file is damaged'); out.set(p, x.at); x.at += p.length; x.i++; progress(x.i / n); } }
      if (x.at !== f.size || b64u(H('file', out)) !== f.sum) { x.at = x.i = 0; throw new Error('the file is damaged'); } return out;          // from the start at the next one
    } catch (e) { err = e; } }
    if (x.i && !this.gone) { this.half = x; clearTimeout(this.halfT); this.halfT = setTimeout(() => { this.half = null; }, 600_000); this.halfT.unref?.(); } throw err;
  }

  // ---------- a new device with 8 digits (SPEC 6.1) ----------
  /** On the old device. ask(label) -> true to add. -> {digits, done: Promise<label>}; stopLink() ends it. One message at each home server; up to 20 answers to it are tried, each worth one guess. */
  async linkStart(ask) {
    this.newDev = null;
    const d = digits(8), run = this.links = { on: true }, sid = P.randomBytes(16), y = C.scalar(), ek = P.kem.keygen(P.randomBytes(32)), Ya = C.share(C.generator(te(d), lp('link', this.me.iid), sid), y), msg = lp('link 1', sid, Ya, ek.publicKey), msg64 = b64u(msg), t0 = this.now();
    const urls = []; let late = null; await this.someDo(this.outer.servers, async (u) => { await this.authed(u, 'slotopen', { msg: msg64 }); urls.push(u); if (!run.on && !this.links) this.authed(u, 'slotclose', {}).catch(() => {}); else late?.(u); });          // one that opens later is listened to as well
    let tries = 0, asking = false, give; const full = () => new Error('Too many wrong tries: start again'), said = new Map(), also = [];
    const one = async (url, i, v) => {
      if (said.has(v)) { const p = said.get(v).then((last) => this.insist(() => this.authed(url, 'slotlast', { msg: msg64, i, last }), 8, true)); p.catch(() => {}); also.push(p); return null; }          // the same answer, by the other server: one try, and one last word for both
      if (asking) return null; if (tries >= 20) throw full();          // twenty in all: two servers are watched at the same time
      let K, dpk, name, id, tell; said.set(v, new Promise((ok) => { tell = ok; })); const say = (last) => { tell(last); return this.insist(() => this.authed(url, 'slotlast', { msg: msg64, i, last }), 8, true); };          // the new device waits for it, and would be in my list and nowhere else
      try {
        const [tag0, Yb, ct, pk, label, tag] = P.unlp(unb64u(v), 6); if (P.str(tag0) !== 'link 2') throw new Error('x'); K = this.linkKey(sid, C.secret(y, Yb), Ya, Yb, P.kem.decaps(ct, ek.secretKey), msg, lp('link 2', Yb, ct, pk, label)); if (!eq(tag, P.mac(K, 'N'))) throw new Error('x');
        name = labelOf(P.str(label), ''); dpk = pk; id = b64u(M.devId(M.pkFrom(pk)));
      } catch { tries++; await say(''); const w = 'Wrong digits were typed on a new device. Was it you? Then type them again: they still work. If it was not you, close the window with the digits, and nothing is added.'; if (!this.onwrong?.(w)) this.alarm(w); if (tries >= 20) give(full()); return null; }
      if (asking) return null; asking = true; if (!(await ask(name))) { await say(''); throw new Error('Not added'); }
      // the servers first, then my list: another open device of mine that read it there would tell the server before me, and stand as the one who added it (3.2)
      this.told(id, 'made').catch(() => {}); await this.someDo(this.outer.servers, (u) => this.signedReq(u, 'add', { pk: b64u(dpk), label: name }), 5000); this.setSelf('dev/' + id, { s: 'added', pk: b64u(dpk), label: name }); this.newDev = id;
      const all = [say(b64u(P.encrypt(kdf(K, 'link last'), lp(this.R, ...this.outer.servers), te('link 3')))), ...also]; await Promise.any(all).catch((e) => { throw e.errors[0]; }); await Promise.race([Promise.allSettled(all), sleep(3000)]); return name;
    };
    const watch = async (url) => { let from = 0, bad = 0; for (;;) { if (!run.on || this.links !== run) throw new Error('Stopped'); if (this.now() - t0 > 600_000) throw new Error('The code is too old: start again'); let a; const t = performance.now(); try { a = (await this.authed(url, 'slotwait', { msg: msg64, from, wait: 20_000 })).answers || []; bad = 0; } catch (e) { if (e.code === 'none' || ++bad > 5) throw e; await sleep(1000); continue; } if (!a.length && performance.now() - t < 1000) await sleep(1000); for (const v of a) { if (from >= 20) throw new Error('wrong answer from ' + url); const n = await one(url, from++, v); if (n) return n; } } };          // (a server that does not wait must not make us spin; and no slot has more than twenty answers, so one that repeats an answer without end is not listened to)
    const done = new Promise((ok, no) => { give = no; let left = 0; late = (u) => { left++; watch(u).then(ok, (e) => { if (asking || --left === 0) no(e); }); }; urls.forEach(late); }).finally(() => { run.on = false; if (this.links === run) this.links = null; if (!this.links) for (const u of urls) this.authed(u, 'slotclose', {}).catch(() => {}); });
    return { digits: d, done };
  }
  stopLink() { if (this.links) this.links.on = false; this.links = null; }
  linkKey(sid, K, Ya, Yb, ss, m1, m2) { return kdf(H(C.isk(sid, K, Ya, te('O'), Yb, te('N')), ss), 'link', H(m1, m2)); }
  /** On the new device. */
  async linkJoin({ name, digits: typed, servers, label, passcode }) {
    const nobody = () => new Error('No device of that name is waiting to add another. Check the name, and choose "Add a device" on the other one.');
    const n = M.normName(name), d = String(typed).replace(/\D/g, ''); if (d.length !== 8) throw new Error('Type the 8 digits'); label = labelOf(label);
    // A home server takes anybody's word for a name, and shows five slots of it: strangers could stand in front. Whose the address is the directory knows, so his slot is asked for first, and by the name only when no server has it.
    const his = n.includes('@') && this.cardsUrl ? await Promise.race([this.lookup(n).then((x) => b64u(x.card.iid), () => null), new Promise((ok) => setTimeout(ok, 5000, null))]) : null, got = []; let all, err, start = null;
    const look = (iid) => new Promise((found) => { all = this.someDo(M.normServers(servers), async (u) => {          // the first that has somebody waiting; one that is silent is waited for only while nobody has
      let o; try { o = (await this.net(u, 'slot', { name: n, ...(iid ? { iid } : {}) })).open; } catch (e) { if (iid && e.code === 'none') return; throw e; } const seen = new Set();
      for (const s of Array.isArray(o) ? o.slice(0, 5) : []) { let k; try { k = b64u(unb64u(s.iid)); P.unlp(unb64u(s.msg), 4); } catch { continue; } if (seen.has(k) || (iid && k !== iid)) continue; seen.add(k); got.push([u, s]); start?.(u, s); } if (got.length) found();
    }, 12_000).catch((e) => { err = e; }).then(found); });
    if (his) await look(his); if (!got.length) { err = null; await look(null); } if (!got.length) throw !err || err.code === 'none' ? nobody() : err;
    // Each answer tells the server whether ONE guess at the digits was right (the tag). More than one identity may use the name, and a server may show a slot that is none: one try for each slot, wherever it lies,
    // and five in all for the same digits, however often somebody presses Add; three of them for what one server shows, so that one that lies leaves room for the true slot at the other. They are tried at the same time, for a false one can say "not yet" as long as it likes. A slot that lies at both servers gets the same answer at both: either may be the one that keeps it back.
    const key = n + ' ' + d, tries = new Map(), end = this.now() + 300_000, run = { over: false }; let open = 0, looking = true, last;
    await Promise.race([all, sleep(700)]);          // so that the answer reaches both servers at once: the other device closes its slot everywhere when one has brought the answer
    const [R, srv, seed, iid] = await new Promise((ok, no) => {
      const done = () => { if (!open && !looking) no(last || new Error('These digits have been tried too often. Close them on the other device, and take new ones.')); };
      start = (u, s) => {
        const id = s.iid + s.msg; if (!tries.has(id)) { const k = answered.get(key) || 0, at = key + ' ' + u, k1 = answered.get(at) || 0; if (k >= 5 || (k1 >= 3 && servers.length > 1)) return; answered.set(key, k + 1); answered.set(at, k1 + 1); try { tries.set(id, this.tryOne(s, d, label, run, end)); } catch (e) { last = e; return; } }
        open++; tries.get(id)(u).then(ok, (e) => { last = e; open--; done(); });
      };
      for (const [u, s] of got) start(u, s); all.then(() => { looking = false; done(); });
    }).finally(() => { run.over = true; });
    await this.enter(R, n, srv, seed, label, iid, passcode); return this;
  }
  /** My answer to one slot. -> asks one server that has it, until the last word comes: [R, servers, my device's seed, iid] */
  tryOne(s, d, label, run, end) {
    const msg = unb64u(s.msg), [tag0, sid, Ya, ek] = P.unlp(msg, 4), not = () => new Error('The other device did not accept: wrong digits, or it said no'); if (P.str(tag0) !== 'link 1' || !P.kemPkOk(ek)) throw new Error('The code is not open');
    const y = C.scalar(), Yb = C.share(C.generator(te(d), lp('link', unb64u(s.iid)), sid), y), { ct, ss } = P.kem.encaps(ek), seed = P.randomBytes(32), ds = P.sig.keygen(seed), body = lp('link 2', Yb, ct, M.pkBytes(ds.publicKey), label), K = this.linkKey(sid, C.secret(y, Ya), Ya, Yb, ss, msg, body);
    const answer = b64u(lp('link 2', Yb, ct, M.pkBytes(ds.publicKey), label, P.mac(K, 'N'))); return async (url) => {
      const { i } = await this.net(url, 'slotanswer', { iid: s.iid, msg: s.msg, answer }); let v; while (v === undefined) {          // not yet; empty: no
        if (run.over || this.now() > end) throw new Error('No answer from the other device'); const t = performance.now(); try { v = (await this.net(url, 'slotwait', { i, iid: s.iid, msg: s.msg, wait: 20_000 })).v; } catch (e) { if (e.code === 'none') throw not(); if (e.code !== 'net') throw e; }
        if (v === undefined && performance.now() - t < 1000) await sleep(1000); }          // the screen went dark, or the net changed, while somebody walked to the other device: asked again, but not without a pause
      if (!v) throw not(); try { const [R, ...l] = P.unlp(P.decrypt(kdf(K, 'link last'), unb64u(v), te('link 3'))); return [R, M.normServers(l.map(P.str)), seed, s.iid]; } catch { throw new Error('The other device did not accept the digits'); }
    };
  }
  async enter(R, name, servers, seed, label, iid, passcode) {
    this.making = true;
    const me = M.identity(R, name); if (b64u(me.iid) !== iid) throw new Error('What came does not fit the identity');
    this.R = R; this.me = me; this.ds = P.sig.keygen(seed); this.S = this.fresh(); this.outer = { v: STORE, iid, name, servers, label, ds: b64u(seed), d: {} };
    let c; await this.someDo(servers, async (u) => { const x = M.readCard(unb64u((await this.net(u, 'card', { iid })).card)); if (b64u(x.iid) !== iid) throw new Error('not the card of this identity'); if (!c || x.version > c.version) c = x; }); this.cardBytes = c.bytes; this.S.home = c.servers;          // where I am now, as this device begins: a paper line may name the servers of long ago
    if (passcode) await this.setPasscode(passcode); await this.begin(false);
  }

  // ---------- paper device (SPEC 8) ----------
  async makePaper() {
    const old = this.oldPapers(), S = P.randomBytes(16), k = M.paperKeys(this.me.name, S, this.N), ds = P.sig.keygen(k.ds), pk = b64u(M.pkBytes(ds.publicKey)); let ok = 0, err;
    const id = this.newPaper = b64u(M.devId(ds.publicKey)); this.told(id, 'made').catch(() => {}); const l = await Promise.allSettled(this.outer.servers.map((u) => this.signedReq(u, 'add', { pk, label: 'Paper device' }))); if (l.every((x) => x.status === 'rejected')) throw l[0].reason;          // the servers first, as with any device
    this.setSelf('dev/' + id, { s: 'added', pk, label: 'Paper device', paper: this.outer.servers }); this.setSelf('kept/' + id, { v: false });
    for (const u of this.outer.servers) try { await this.token(u); await this.signedReq(u, 'add', { pk, label: 'Paper device' }); const { token } = await this.unlockAt(u, ds); await this.net(u, 'half', { token, half: b64u(M.halfFor(this.R, k.d(u))) }); ok++; } catch (e) { err = e; }
    if (!ok) throw err; for (const u of this.outer.servers) await this.askDevs(u).catch(() => {}); if (ok < this.outer.servers.length) this.alarm('The paper device is only on one of your two servers. Make a new one when both are up.');
    for (const x of old) await this.block(x); return M.paperText(this.me.name, S, this.outer.servers);
  }
  /** Somebody has said that the line is saved. All my devices know it. */
  keepPaper(id) { this.setSelf('kept/' + id, { v: true }); }
  /** Where a paper device is kept, in my own words: for telling two of them apart. All my devices show it. It is not in the label, for the servers can read that. */
  notePaper(id, text) { const d = this.devices().find((x) => x.id === id); if (!d?.paper) throw new Error('This is not a paper device'); const v = labelOf(String(text ?? '').trim(), '', NOTE); if (v !== d.note) this.setSelf('note/' + id, { v }); }
  /** What this device is called in the list that all my devices show. */
  async nameDev(label) { const k = 'dev/' + this.myDev(), l = labelOf(String(label).trim(), ''); if (!l) throw new Error('Give the device a name'); this.outer.label = l; await this.saveOuter(); this.setSelf(k, { ...this.S.self[k].v, label: l }); }
  /** Paper devices that no longer work everywhere: their line names servers I have left, or a server has lost their half. */
  oldPapers() { return this.selfKeys('dev/').filter((k) => { const v = this.S.self[k].v; if (v.s !== 'added' || !v.paper) return false; const id = k.slice(4), here = this.outer.servers; return J([...v.paper].sort()) !== J([...here].sort()) || here.some((u) => this.devs?.[u] && !this.devs[u].find((d) => d.dev === id)?.half); }).map((k) => k.slice(4)); }
  async usePaper(text, { label, passcode } = {}) {
    const p = M.paperRead(text), k = M.paperKeys(p.name, p.S, this.N), ds = P.sig.keygen(k.ds), pd = M.devId(ds.publicKey); let err, had;
    try {
      // both servers at once: one of them is enough to come back
      await this.someDo(p.servers, async (url) => { const iid = await this.whose(url, ds), r = await this.unlockAt(url, ds, iid); if (!r.half) throw new Error('this server has no half for the paper device'); const R = M.join(k.d(url), r.half), who = M.identity(R, p.name); if (b64u(who.iid) !== iid) throw new Error('the halves do not fit'); had ||= { iid, R, who }; }, 0);
      const { iid, R, who } = had, seed = P.randomBytes(32), nd = P.sig.keygen(seed), add = { pk: b64u(M.pkBytes(nd.publicKey)), label: labelOf(label) }; label = add.label; const missed = new Map(p.servers.map((u) => [u, 1])); let shut;
      await this.someDo(p.servers, async (u) => { try { await this.signedReq(u, 'add', add, ds, iid, {}, who); missed.delete(u); this.alarms = this.alarms.filter((a) => !a.text.startsWith(`This device is not yet known at ${u}.`)); } catch (e) { if (e.code === 'blocked' && e.proof === b64u(M.proof(who, pd))) shut = e; throw e; } }); if (shut) throw shut;
      for (const u of missed.keys()) this.alarm(`This device is not yet known at ${u}. Open another of your devices, or use the paper device once more, when that server is up.`);
      await this.enter(R, p.name, p.servers, seed, label, iid, passcode); this.keepPaper(b64u(pd)); (this.S.toldBy ||= {})[b64u(pd)] = 1; await this.save(); return this;
    } catch (e) { err = e; if (this.outer) throw e; }
    throw err.code === 'blocked' ? new Error('This paper device is blocked') : err.code === 'nodevice' ? new Error('The servers do not know this paper device') : err;
  }

  // ---------- my card and my servers (SPEC 9) ----------
  async setMine({ display, servers, back }) {
    const old = M.readCard(this.cardBytes).servers, s = servers ? M.normServers(servers) : old, there = await Promise.allSettled(s.filter((u) => !old.includes(u)).map((u) => this.net(u, 'info', {}))), no = there.filter((x) => x.status === 'rejected');
    if (no.length && !(back && (no.length < there.length || there.length < s.length))) throw no[0].reason;
    if (M.readCard(this.cardBytes).version >= Number.MAX_SAFE_INTEGER || (display !== undefined && this.locked('my/display')) || (J(s) !== J(old) && this.locked('my/servers'))) throw new Error(LOCKED);          // before anything is changed
    if (display !== undefined) this.setSelf('my/display', { v: labelOf(display, '', 64) }); if (J(s) !== J(old)) { this.S.home = s; this.setSelf('my/servers', { v: s }); } this.issueCard(); await this.save();          // closed at once, it would ask about its own move
  }
  /** The next version of my card, from what my devices have agreed on in the self store. */
  issueCard() {
    const old = M.readCard(this.cardBytes); if (old.version >= Number.MAX_SAFE_INTEGER) throw new Error(LOCKED);          // the same with the card's version
    const s = this.S.self['my/servers']?.v.v || old.servers, c = M.makeCard(this.me, old.version + 1, this.S.self['my/display']?.v.v ?? old.display, s);
    this.setSelf('card/' + this.outer.iid, { card: b64u(c) });
    for (const u of s) if (this.S.self['old/' + u]) this.setSelf('old/' + u, { s: 'back' }); for (const u of old.servers) if (!s.includes(u)) this.setSelf('old/' + u, { s: 'left', at: this.now() });
    setTimeout(() => this.listed().catch(() => {}), 0);
    for (const x of this.list()) if (x.ready && !x.out && (!x.request || x.wider)) this.send(x.cid, 'card', b64u(c));
  }
}
