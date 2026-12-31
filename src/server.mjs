// A home server of Arti Berg Chat (SPEC 3.1, 4): stores what it gets, knows no other server. Server(path, url).handle(op, body) -> answer; serve() puts HTTP around it.
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import { statfsSync } from 'node:fs';
import { createPublicKey, verify, createHmac } from 'node:crypto';
import * as P from './prims.mjs';
import * as M from './proto.mjs';
import { Rings } from './push.mjs';
import { encode, decode } from './binson.mjs';
import { TYPE, VERSION, DEPTH } from './wire.mjs';
import { HOME } from './ops.mjs';
const { b64u, unb64u, H, lp, eq, hex } = P;
/** What each blob counts beside its bytes, in how much one answer holds: else somebody lays so many small ones in a box that nobody can read the answer (wire.mjs, VALUES). */
/** The form of the database, in the file itself: one of another form is refused at the start, for it would be read and written into the wrong places without a word. */
const NONE = new Uint8Array(0), FORM = 10, EACH = 200, CHAL = 120_000;
const DAY = 86400_000, LIM = { inboxN: 500, devs: 64, batch: 1_000_000, slotMs: 600_000, tokenMs: DAY, inboxMs: 400 * DAY, answers: 20, sameNet: 5, netSlots: 20, tries: 10, wait: 3600_000, wrong: 30, again: 2000, boxes: 100_000, boxesWide: 200_000, boxesAll: 500_000, loose: 10_000, looseWide: 50_000, looseAll: 250_000, devRows: 500, dayBytes: 1e9, dayWide: 4e9, dayLittle: 1e6, floor: 2e9, relayS: 180, passes: 20, passesFrom: 40 };
export class No extends Error { constructor(code, msg, more) { super(msg); this.code = code; this.more = more; } }
export const need = (c, msg, code = 'bad') => { if (!c) throw new No(code, msg); };
/** What somebody has sent, read by f: a card, a key, a name that is none is their mistake, and not a surprise for the log. */
export const read = (f, x) => { try { return f(x); } catch (e) { throw new No('bad', e.message); } };
/** A request that does not fit the table (ops.mjs) is not done at all. */
export const fits = (table, op, b) => { need(Object.hasOwn(table, op), 'unknown operation', 'none'); const w = table[op].q(b); need(!w, 'the request' + w, 'field'); };

export class Server {
  constructor(path, url, { now = Date.now, only = null, push = {}, relay = '' } = {}) {
    this.relayWord = relay; this.passes = new Map();
    this.only = only; this.url = M.normServer(url); this.now = now; this.waiters = new Set(); this.slotters = new Set(); this.tokens = new Map(); this.ckey = P.randomBytes(32); this.used = new Map(); this.high = 0; this.slots = new Map(); this.up = true; this.path = path; this.wrong = new Map(); this.known = new Map(); this.day = new Map(); this.disk = { at: 0, ok: true };
    const db = this.db = new DatabaseSync(path), form = db.prepare('PRAGMA user_version').get().user_version, empty = !db.prepare('SELECT 1 FROM sqlite_master').get(); if (!empty && form !== FORM) { db.close(); throw new Error(`${path} has the form ${form}, and this server writes ${FORM}: it is from another version, and is not touched`); }
    db.exec(`PRAGMA user_version=${FORM}`);
    db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS ids(iid TEXT PRIMARY KEY, name TEXT, pk BLOB, card BLOB, ver INTEGER);
      CREATE TABLE IF NOT EXISTS devs(iid TEXT, dev TEXT, pk BLOB, label TEXT, half BLOB, added INTEGER, seen INTEGER, blocked INTEGER, proof BLOB, word BLOB, who TEXT, PRIMARY KEY(iid, dev));
      CREATE TABLE IF NOT EXISTS tags(iid TEXT, tag TEXT, dev TEXT, n INTEGER, at INTEGER, n1 INTEGER, at1 INTEGER, PRIMARY KEY(iid, tag)); CREATE UNIQUE INDEX IF NOT EXISTS tagdev ON tags(iid, dev); CREATE INDEX IF NOT EXISTS tagsdev ON tags(dev);
      CREATE TABLE IF NOT EXISTS boxes(addr TEXT PRIMARY KEY, n INTEGER);
      CREATE TABLE IF NOT EXISTS blobs(addr TEXT, pos INTEGER, hash BLOB, at INTEGER, x INTEGER, keep INTEGER, data BLOB, PRIMARY KEY(addr, pos));
      CREATE INDEX IF NOT EXISTS byday ON blobs(x) WHERE length(data)>0; CREATE TABLE IF NOT EXISTS facts(k TEXT PRIMARY KEY, v);
      CREATE INDEX IF NOT EXISTS byname ON ids(name); CREATE INDEX IF NOT EXISTS bydev ON devs(dev);
      CREATE UNIQUE INDEX IF NOT EXISTS blobhash ON blobs(addr, hash); CREATE INDEX IF NOT EXISTS blobleft ON blobs(addr, pos) WHERE length(data)>0;`);
    this.q = new Map(); this.secret = P.randomBytes(32); this.waits = new Map(); this.waiting = 0; this.loose = 0; this.rings = new Rings(this, push); this.round(); this.sweepT = setInterval(() => { try { this.round(true); } catch (e) { console.error('sweep', e.message); } }, 3600_000); this.sweepT.unref?.();
  }
  sql(s) { let q = this.q.get(s); if (!q) this.q.set(s, q = this.db.prepare(s)); return q; }
  tx(f) { this.db.exec('BEGIN IMMEDIATE'); try { const r = f(); this.db.exec('COMMIT'); return r; } catch (e) { this.db.exec('ROLLBACK'); throw e; } }
  close() { this.up = false; clearInterval(this.sweepT); this.rings.close(); for (const w of [...this.waiters, ...this.slotters]) w(); this.db.close(); }
  /** Something has come to a box: only who waits for that box looks, and at that box only. Without a name: everybody looks at everything (a device was blocked, the server stops, a slot). */
  wake(addr) { for (const w of [...this.waiters]) if (w.at.has(addr)) w(addr); }
  /** Not everybody who waits is woken for what concerns one: each of them would look in all of its boxes, and one small request would hold up the server for seconds. */
  wakeOf(iid, dev) { for (const w of [...this.waiters]) if (w.iid === iid && w.dev === dev) w(); }
  /** (a minute more than a slot is open: who waits for a last word may still fetch it) */
  oldSlots() { for (const [k, s] of this.slots) if (this.now() - s.at > LIM.slotMs + 60_000) this.slots.delete(k); }
  wakeSlot(iid) { for (const w of [...this.slotters]) if (w.iid === iid) w(); }

  // ---- who asks ----
  /** A passcode can be guessed only by asking a server about a device (SPEC 3). Counted for each address and day: DIFFERENT unknown devices (one that asks again and again is one). After 30, only devices that
   *  have opened from there before get an answer; so it is after 2,000 questions in all, too. */
  from(ip) { return netOf(ip); }
  /** A device with a tag is as unknown as any other to whoever comes without it, and not only in the answer: its id is changed into one that nobody has before anything is looked up, so that the same things are done, and counted, as for
   *  an id that is not here. Else the TIME of the answer told them apart, and the same question can be asked a thousand times. */
  alias(dev) { const other = b64u(P.mac(this.secret, 'alias', dev)), { n } = this.sql("SELECT coalesce((SELECT dev FROM tags WHERE dev >= ?1 ORDER BY dev LIMIT 1), '') = ?1 AS n").get(dev); return n ? other : dev; }          // the nearest one, so that a row is read whether it is here or not: a count took 0.3 µs longer for one that is (tools/time-passcode.mjs)
  guard(ip, dev) {
    ip = this.from(ip); const w = this.wrong.get(ip); if (!w) return; if (this.now() - w.at > DAY) { this.wrong.delete(ip); return; }
    // who has opened from there is let in all the same: a web page can make its visitors' browsers ask for three hundred others. 
    if ((w.ids.size >= LIM.wrong || w.n >= LIM.again) && !this.known.get(ip)?.has(dev)) throw new No('slow', 'too many tries from here, wait a day');
  }
  miss(ip, dev) { ip = this.from(ip); if (this.wrong.size > 50_000) this.wrong.clear(); const w = this.wrong.get(ip) || { ids: new Set(), n: 0, at: this.now() }; w.ids.add(dev); w.n++; this.wrong.set(ip, w); }
  hit(ip, dev) { ip = this.from(ip); if (this.known.size > 50_000) this.known.clear(); if (!this.known.has(ip)) this.known.set(ip, new Set()); const s = this.known.get(ip); if (s.size < 1000) s.add(dev); }
  /** Room: so many bytes a day from one address, and from one /48 of IPv6, and never the last of the disk. */
  room(ip, n) {
    const wide = wideOf(ip), own = this.from(ip), t = this.now(), d = Math.floor(t / DAY); if (this.dayNo !== d) { this.dayNo = d; this.day.clear(); }
    const full = !!wide && (this.day.get(wide) || 0) + n > LIM.dayWide, l = [[own, LIM.dayBytes], ...(wide ? [[wide, full ? 2 * LIM.dayWide : LIM.dayWide]] : []), ...(full ? [['little ' + own, LIM.dayLittle]] : [])];          // a /48 can be many customers of one operator: when some have used its day up, each of the others still has a little, enough for texts, counted from then on
    need(l.every(([k, most]) => (this.day.get(k) || 0) + n <= most), 'too much for one day from here', 'full'); for (const [k] of l) this.day.set(k, (this.day.get(k) || 0) + n);
    if (t - this.disk.at > 60_000 && this.path !== ':memory:') { try { const s = statfsSync(this.path); this.disk = { at: t, ok: s.bavail * s.bsize > LIM.floor }; } catch { this.disk = { at: t, ok: true }; } } need(this.disk.ok, 'the server is full', 'full');
  }
  /** A device has a random name of its own, its TAG, that lies in clear beside its masked key: so the server knows WHICH device somebody tries passcodes for, from however many addresses. Ten wrong ones are free; then there is
   *  a wait, an hour at first and twice as long for each one more, a day at most, and while it lasts nobody is told whether a passcode is right. Never for good: it may be the owner's only device. An open device
   *  shows with the identity's signature that it needs no passcode: who has a copy of it cannot keep it out. */
  tried(t, dev, sure, near) {          // `sure` is worked out for everybody, before anything is compared: what only the right device gets to is an answer. NEAR: the device has opened from this address before; counted apart, so that somebody elsewhere with a copy does not make the owner wait at home
    const gone = !!this.sql('SELECT blocked FROM devs WHERE iid=? AND dev=?').get(t.iid, t.dev)?.blocked, no = (code, msg, more) => (gone ? new No('blocked', 'this device is blocked') : new No(code, msg, more));          // a blocked one is told so, whatever the passcode; the word that proves it only to the right one, and that is counted too: it would show the passcode, and the owner may have it on other devices
    const k = near ? '1' : '', n = t['n' + k], now = this.now(); let at = t['at' + k]; const put = (n, x) => this.sql(`UPDATE tags SET n${k}=?, at${k}=? WHERE iid=? AND tag=?`).run(n, x, t.iid, t.tag);
    if (at > now + 60_000) put(n, at = now);          // the server's clock was ahead: a wait counts from now
    // `sure` first: without the identity's signature nothing is compared with the right id during a wait, so the time of the answer cannot tell
    const till = n < LIM.tries ? 0 : at + Math.min(DAY, LIM.wait * 2 ** Math.min(20, n - LIM.tries)); if (now < till && !(sure && dev === t.dev)) throw no('wait', 'too many wrong passcodes on this device', { left: till - now });
    if (dev !== t.dev) { put(n + 1, now); throw no('nodevice', 'this server does not know the device'); }
  }
  wordOf(d) { return d.word ? { word: d.word, pk: this.sql('SELECT pk FROM ids WHERE iid=?').get(d.iid).pk } : {}; }
  /** Only a device with a passcode has one: there is nothing to guess about the others. It is told at the first opening after the device has written it down. A device that has one is unknown to whoever asks without it, or with another: so the answer is the same for a right passcode as for a wrong one. */
  tagOf(iid, dev) { return this.sql('SELECT * FROM tags WHERE iid=? AND dev=?').get(iid, dev); }
  isOwner(op, b, iid, dev) { if (!b.isig) return false; const r = this.sql('SELECT pk FROM ids WHERE iid=?').get(b64u(iid)); return !!r && M.verify(M.pkFrom(r.pk), 'owner', lp(this.url, b.c, op, iid, dev, b.args), b.isig); }
  /** A challenge is the time, 8 random bytes and a mac. Nothing is kept of one that is given out: else whoever asks for ten thousand of them takes everybody else's away, and nobody could open a device, or block one. */
  mint() { const c = new Uint8Array(32); new DataView(c.buffer).setBigUint64(0, BigInt(Math.floor(this.now()))); c.set(P.randomBytes(8), 8); c.set(this.cmac(c), 16); return c; }
  /** (When the clock has been set back by more than a minute, all that were given out before are unknown: else a used one, forgotten since, would be fresh once more. Whoever waits with one asks again, as after a start.) */
  cmac(c) { const now = this.now(); if (now < this.high - 60_000) { this.ckey = P.randomBytes(32); this.used.clear(); this.high = now; } this.high = Math.max(this.high, now); return P.mac(this.ckey, 'challenge', c.subarray(0, 16)).subarray(0, 16); }
  at(c) { return Number(new DataView(c.buffer, c.byteOffset, 8).getBigUint64(0)); }
  fresh(c) { const age = this.now() - this.at(c); need(eq(c.subarray(16), this.cmac(c)) && age >= 0 && age < CHAL && !this.used.has(b64u(c)), 'the challenge is too old', 'again'); }
  /** Used: from when the signature was right. (Kept for twice as long as it holds, and also when the clock has been set back since: a challenge from before would else be good once more when its time comes again.) */
  use(c) { for (const [k, t] of this.used) { const age = this.now() - t; if (age < 0) continue; if (age < 2 * CHAL) break; this.used.delete(k); }          // (a time ahead: the clock was set back, and that challenge will be fresh once more)
    this.used.set(b64u(c), this.now()); }
  /** A request signed by a device: {iid, dev, c, args (the bytes of a Binson object), sig, tag}. -> [args, the device's row]. The signature covers this server's address. */
  signed(op, b, pk, ip) {
    const { c } = b; this.fresh(c);
    const { iid, dev } = b, tag = b.tag ? b64u(b.tag) : null, t1 = !pk && tag && this.sql('SELECT * FROM tags WHERE iid=? AND tag=?').get(b64u(iid), tag);
    const sure = !pk && this.isOwner(op, b, iid, dev), id = pk || t1 || sure ? b64u(dev) : this.alias(b64u(dev)), near = !!t1 && !!this.known.get(this.from(ip))?.has(t1.dev); if (t1) this.tried(t1, b64u(dev), sure, near); else if (!pk && !sure) this.guard(ip, id); const row = pk ? null : this.sql('SELECT * FROM devs WHERE iid=? AND dev=?').get(b64u(iid), id); if (row) row.near = near;
    if (!pk && !row) { const there = this.sql('SELECT 1 FROM ids WHERE iid=?').get(b64u(iid)); if (there && !sure) this.miss(ip, id); throw new No(there ? 'nodevice' : 'noid', 'this server does not know the device'); }
    if (row?.blocked) throw new No('blocked', 'this device is blocked', { ...(row.proof ? { proof: row.proof } : {}), ...(M.verify(M.pkFrom(row.pk), 'request', lp(this.url, c, op, iid, dev, b.args), b.sig) ? this.wordOf(row) : {}) });
    need(M.verify(pk || M.pkFrom(row.pk), 'request', lp(this.url, c, op, iid, dev, b.args), b.sig), 'bad signature', 'sig'); this.use(c); if (!pk) this.hit(ip, b64u(dev));
    let a; try { a = decode(b.args, { depth: 3, values: 1000 }); } catch { throw new No('bad', 'bad args'); } const w = HOME[op].args(a); need(!w, 'args' + w, 'field');
    return [a, row, b64u(iid), b64u(dev)];
  }
  /** What changes who has access needs the identity's signature too: a device's key alone (a store that was stolen and never opened) shuts nobody out. -> as signed() */
  owned(op, b, ip) {
    const r = this.signed(op, b, null, ip), [, , iid, dev] = r;
    need(this.isOwner(op, b, unb64u(iid), unb64u(dev)), 'bad signature', 'sig'); return r;
  }
  token(b) {
    const t = b.token && this.tokens.get(b64u(b.token)); need(t && this.now() - t.at < LIM.tokenMs, 'no session', 'session');
    const row = this.sql('SELECT blocked, proof FROM devs WHERE iid=? AND dev=?').get(t.iid, t.dev);
    if (!row || row.blocked) throw new No('blocked', 'this device is blocked', row?.proof ? { proof: row.proof } : {});
    return t;
  }
  session(iid, dev) { const k = P.randomBytes(32); this.tokens.set(b64u(k), { iid, dev, at: this.now() }); this.sql('UPDATE devs SET seen=? WHERE iid=? AND dev=?').run(this.now(), iid, dev); return k; }
  insertDev(iid, pk, label, who = null) {
    const k = read(M.pkFrom, pk), dev = b64u(M.devId(k)), had = this.sql('SELECT blocked FROM devs WHERE iid=? AND dev=?').get(iid, dev); if (had) { need(!had.blocked, 'this device is blocked here'); return dev; }          // never as if it had been let in
    need(this.sql('SELECT count(*) AS n FROM devs WHERE iid=? AND blocked=0').get(iid).n < LIM.devs, 'too many devices');
    this.sql('INSERT INTO devs(iid, dev, pk, label, added, seen, blocked, who) VALUES(?,?,?,?,?,0,0,?)').run(iid, dev, pk, label, this.now(), who); return dev;
  }

  // ---- how long (SPEC 4.2) ----
  today() { return Math.floor(this.now() / DAY); }
  /** What has had its last day is overwritten and emptied. Its place and its checksum stay: so nobody has to read from the start, and the other server's copy is known as one that is gone. */
  sweep(most = Infinity) {
    const t = this.today(); let n = 0; while (n < most) {
      const l = this.sql('SELECT addr, pos FROM blobs WHERE x<? AND length(data)>0 LIMIT 200').all(t); if (!l.length) break; n += l.length;
      this.tx(() => { for (const r of l) { this.sql("UPDATE blobs SET data=x'', at=0 WHERE addr=? AND pos=?").run(r.addr, r.pos); } });
    }
    if (n) this.trim(); return n;
  }
  /** What has been deleted leaves the journal too. */
  trim() { this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); }
  /** Each hour, and at the start. A day that is more than two later than at the last round: the server has been off, or its clock has just been set wrong, and that would delete what people have not read. It
   *  cannot know which, so it says so and deletes nothing for 24 rounds, hours that it has been running, also over a restart. A clock that goes back again ends the wait. */
  round(hour) {
    const t = this.today(), f = this.sql("SELECT v FROM facts WHERE k='round'").get(), [d, n] = f ? JSON.parse(f.v) : [t, 0], by = t - d, wait = by > 2 ? 24 : by < -2 ? 0 : Math.max(0, n - (hour ? 1 : 0));
    this.sql("INSERT OR REPLACE INTO facts VALUES('round', ?)").run(JSON.stringify([t, wait])); if (Math.abs(by) > 2) console.error(`the clock has gone ${Math.abs(by)} days ${by > 0 ? 'ahead' : 'back'} since the last round${by > 0 ? ': nothing is deleted for 24 hours. Is it right?' : ''}`);
    for (const [k, x] of this.tokens) if (this.now() - x.at > LIM.tokenMs) this.tokens.delete(k); for (const [k, l] of this.passes) if (l.every((x) => this.now() - x >= 3600_000)) this.passes.delete(k); this.oldSlots(); if (hour) this.trim(); if (wait) return 0;
    const gone = this.sweep(4000); if (gone >= 4000) setTimeout(() => { try { if (this.up) this.round(); } catch (e) { console.error('sweep', e.message); } }, 200).unref?.(); return gone;          // much at once: in parts, and who asks for something meanwhile gets an answer
  }
  /** [left, keep] as asked for -> [last day, keep] here. */
  until([left, keep]) { return [this.today() + Math.min(left, keep ? M.KEPT : M.LIVES), keep]; }
  /** The same blob once more, and signed as one that is kept: it gets the later day; and if it was gone it comes back, in a new place at the end, where also those find it who have read past the old one: a
   *  conversation can be quiet for longer than that. That goes for one laid here as a text too: else a member could lay the head first, as a text for one day, and nobody could ever lay it again. A member can
   *  keep somebody's text longer by it, but could always encrypt it once more. What has no day (my self store, the inbox) stays as it is. -> true: to be put in as new */
  again(addr, pos, day) {
    if (!day) return false; const d = this.sql('SELECT x, keep, length(data)=0 AS gone FROM blobs WHERE addr=? AND pos=?').get(addr, pos); const [x] = this.until(day);
    // A text laid again as a text, while it is here: the later day too. Else whoever lays it first, for one day, takes the writer's ten days from it. What is gone stays gone.
    if (!day[1]) { if (!d.gone && !d.keep && x > d.x) this.sql('UPDATE blobs SET x=? WHERE addr=? AND pos=?').run(x, addr, pos); return false; }
    if (d.gone) { this.sql('DELETE FROM blobs WHERE addr=? AND pos=?').run(addr, pos); return true; }
    if (x > d.x || !d.keep) this.sql('UPDATE blobs SET x=?, keep=1 WHERE addr=? AND pos=?').run(Math.max(x, d.x), addr, pos); return false;
  }

  // ---- blobs ----
  put(addr, data, day) {
    const h = P.H('blob', data), had = this.sql('SELECT pos FROM blobs WHERE addr=? AND hash=?').get(addr, h);
    if (had && !this.again(addr, had.pos, day)) return had.pos;
    const n = this.sql('SELECT n FROM boxes WHERE addr=?').get(addr)?.n ?? 0;
    this.sql('INSERT INTO blobs(addr, pos, hash, at, x, keep, data) VALUES(?,?,?,?,?,?,?)').run(addr, n, h, this.now(), ...(day ? this.until(day) : [null, null]), data); this.sql('INSERT INTO boxes(addr,n) VALUES(?,?) ON CONFLICT(addr) DO UPDATE SET n=excluded.n').run(addr, n + 1);
    return n;
  }
  read(addr, from, room, part = Infinity) {
    // What is gone is passed over, and the box ends at the last one that is left: a reader stands at a blob that it has had, and is never told of an empty place.
    const out = [], days = [], t = this.today(), n = this.sql('SELECT n FROM boxes WHERE addr=?').get(addr)?.n ?? 0, top = this.sql('SELECT pos FROM blobs WHERE addr=? AND pos>=? AND length(data)>0 ORDER BY pos DESC LIMIT 1').get(addr, from)?.pos, end = top === undefined ? Math.min(from, n) : top + 1; let pos = from;
    for (const r of this.sql('SELECT pos, data, x, keep FROM blobs WHERE addr=? AND pos>=? AND length(data)>0 ORDER BY pos').iterate(addr, from)) {
      const cost = r.data.length + EACH; if (out.length && Math.min(room.n, part) < cost) break;
      room.n -= cost; part -= cost; out.push(r.data); days.push(r.x === null ? [] : [Math.max(0, r.x - t), r.keep]); pos = r.pos + 1; if (Math.min(room.n, part) <= 0) break;
    }
    return { blobs: out, days, next: out.length ? pos : Math.min(from, n), end };
  }

  // ---- operations ----
  /** Not an async function, and none below it gets the whole request if it waits: a function that waits keeps all it was given, and a request can be a megabyte of anything (thirty when it has been read). */
  handle(op, b, ip = 'here') { try { return Promise.resolve(this.call(op, b, ip)); } catch (e) { return Promise.reject(e); } }
  call(op, b, ip) {
    fits(HOME, op, b); return Server.OPS[op].call(this, b, ip);
  }
  static table = HOME;
  static OPS = {
    info() { return { artichat: 1, url: this.url, now: this.now(), low: VERSION, high: VERSION, ...(this.relayWord ? { calls: true } : {}) }; },
    challenge() { return { c: this.mint() }; },
    register(b, ip) {
      const c = read(M.readCard, b.card), iid = b64u(c.iid), pk = b.dpk;
      const [a, , i2] = this.signed('register', b, read(M.pkFrom, pk), ip); need(i2 === iid, 'wrong identity'); need(eq(b.dev, M.devId(read(M.pkFrom, pk))), 'the device is not the one of that key'); allowed(c.name, this.only); this.room(ip, c.bytes.length + 2000);
      need(M.verify(c.pk, 'register', lp(this.url, b.c, pk, b.card), b.isig), 'bad signature', 'sig');
      return this.tx(() => {
        need(!this.sql('SELECT 1 FROM ids WHERE iid=?').get(iid), 'the identity is here already', 'known');
        this.sql('INSERT INTO ids VALUES(?,?,?,?,?)').run(iid, c.name, M.pkBytes(c.pk), c.bytes, c.version);
        const dev = this.insertDev(iid, pk, a.label); return { token: this.session(iid, dev) };
      });
    },
    unlock(b, ip) {
      const [a, row, iid, dev] = this.signed('unlock', b, null, ip), { E } = a; need(P.kemPkOk(E), 'bad key');
      const t = this.tagOf(iid, dev), k = row.near ? '1' : '', wrong = t?.['n' + k] || 0, tag = a.tag ? b64u(a.tag) : null; need(!tag || !this.sql('SELECT 1 FROM tags WHERE iid=? AND tag=? AND dev<>?').get(iid, tag, dev), 'another device has this tag'); if (wrong) this.sql(`UPDATE tags SET n${k}=0 WHERE iid=? AND dev=?`).run(iid, dev);          // its own side only: else each opening at home gives somebody elsewhere ten new ones
      if (tag && t?.tag !== tag && (!t || this.isOwner('unlock', b, unb64u(iid), unb64u(dev)))) this.tx(() => { this.sql('DELETE FROM tags WHERE iid=? AND dev=?').run(iid, dev); this.sql('INSERT INTO tags VALUES(?,?,?,0,0,0,0)').run(iid, tag, dev); });          // a new passcode, a new tag: a copy of the device from before is a stranger from now on
      return { token: this.session(iid, dev), ...(row.half ? { half: M.encryptTo(E, 'half', row.half) } : {}), ...(wrong ? { wrong } : {}), ...(tag && this.tagOf(iid, dev)?.tag === tag ? { tagged: true } : {}) };
    },
    half(b) { const t = this.token(b); this.sql('UPDATE devs SET half=? WHERE iid=? AND dev=?').run(b.half, t.iid, t.dev); return {}; },
    /** Who added it is kept. Whoever told this server is
     *  written down, also one that says it only brings the server in line: a thief would say that too. The other devices are rung: who adds one without the owner says so to nobody. */
    add(b, ip) { const [a, , iid, me] = this.owned('add', b, ip), { pk } = a, n = () => this.sql('SELECT count(*) AS n FROM devs WHERE iid=?').get(iid).n, was = n(); need(was < LIM.devRows, 'too many devices, with those that are blocked'); this.room(ip, pk.length + 4000); const dev = this.tx(() => { return this.insertDev(iid, pk, a.label, me); }); if (n() > was) this.rings.ringDevs(iid, [me, dev]); return { dev: unb64u(dev) }; },
    block(b, ip) {
      const [a, , iid, me] = this.owned('block', b, ip), dev = b64u(a.dev); need(dev !== me, 'a device cannot block itself');
      const pr = a.proof;
      const w = a.word; need(M.verify(M.pkFrom(this.sql('SELECT pk FROM ids WHERE iid=?').get(iid).pk), 'blocked', lp(unb64u(iid), unb64u(dev)), w), 'bad signature', 'sig');
      const n = this.sql('UPDATE devs SET blocked=?, half=NULL, proof=?, word=? WHERE iid=? AND dev=? AND blocked=0').run(this.now(), pr, w, iid, dev).changes;
      for (const [k, t] of this.tokens) if (t.iid === iid && t.dev === dev) this.tokens.delete(k); this.rings.offDev(iid, dev); const s = this.slots.get(iid); if (s?.dev === dev) { s.shut = true; this.wakeSlot(iid); }          // nor does it add another one
      if (n) { this.wakeOf(iid, dev); this.trim(); } return { blocked: n };
    },
    /** After a move to other servers: the halves of these devices are not needed here any more. */
    drop(b, ip) {
      const [a, , iid] = this.owned('drop', b, ip);
      for (const d of a.devs) this.sql('UPDATE devs SET half=NULL WHERE iid=? AND dev=?').run(iid, b64u(d)); this.trim(); return {};
    },
    devices(b) { const t = this.token(b); return { devices: this.sql('SELECT d.dev, label, added, seen, blocked, half IS NOT NULL AS half, who AS by, CASE WHEN t.at > ?2 THEN t.n ELSE 0 END + CASE WHEN t.at1 > ?2 THEN t.n1 ELSE 0 END AS wrong FROM devs d LEFT JOIN tags t ON t.iid=d.iid AND t.dev=d.dev WHERE d.iid=?1').all(t.iid, this.now() - 2 * DAY).map(({ dev, half, by, ...r }) => ({ ...r, dev: unb64u(dev), half: !!half, ...(by ? { by: unb64u(by) } : {}) })) }; },
    putcard(b) {
      const t = this.token(b), c = read(M.readCard, b.card); need(b64u(c.iid) === t.iid, 'not your card');
      return { stored: this.sql('UPDATE ids SET card=?, ver=? WHERE iid=? AND ver<?').run(c.bytes, c.version, t.iid, c.version).changes };
    },
    card(b) {
      const r = this.sql('SELECT card FROM ids WHERE iid=?').get(b64u(b.iid)); need(r, 'nobody here', 'none'); return { card: r.card };      // by identity only: who has which name is the directory's to say (cards.mjs)
    },
    /** Whose device this is: a paper device knows its own key and nothing else. Only the device itself is told: the other servers of a conversation see the names of devices (`mute`), and must not learn from us who that is.
     *  Whoever has seen its public key, the other home server above all, can add it to an identity of their own; but only the device itself can lay a half. So the identity with a half comes first. */
    whose(b, ip) { const dev = this.alias(b64u(b.dev)); this.guard(ip, dev); const r = this.sql('SELECT iid, pk FROM devs WHERE dev=? ORDER BY half IS NULL, rowid LIMIT 1').get(dev); if (!r) this.miss(ip, dev); need(r, 'this server does not know the device', 'nodevice');
      const { c } = b; this.fresh(c);
      need(M.verify(M.pkFrom(r.pk), 'whose', lp(this.url, c, b.dev), b.sig), 'bad signature', 'sig'); this.use(c); return { iid: unb64u(r.iid) }; },
    ticket(b, ip) {
      const iid = b64u(b.iid), { blob } = b, row = this.sql('SELECT card FROM ids WHERE iid=?').get(iid); need(row, 'nobody here', 'none');
      if (!M.readCard(row.card).servers.includes(this.url)) return { moved: row.card };       // they have left this server: the sender goes on with the new card
      const addr = 'inbox:' + iid; this.sql('DELETE FROM blobs WHERE addr=? AND at<?').run(addr, this.now() - LIM.inboxMs);
      need(this.sql('SELECT count(*) AS n FROM blobs WHERE addr=?').get(addr).n < LIM.inboxN, 'the inbox is full', 'full');
      this.room(ip, blob.length); const at = this.tx(() => this.put(addr, blob)); this.wake(addr); if (!b.quiet) this.rings.ring(addr, at); return {};
    },
    ticketdone(b) { const t = this.token(b); this.sql('DELETE FROM blobs WHERE addr=? AND hash=?').run('inbox:' + t.iid, b.hash); return {}; },
    selfput(b, ip) { const t = this.token(b); return this.append('self:' + t.iid, b.blobs, ip); },
    /** SPEC 7: my device names what newer entries have replaced. It is emptied; place and checksum stay, so it is not told of and cannot be laid again. */
    selfdrop(b) {
      const t = this.token(b); let n = 0;
      this.tx(() => { for (const h of b.hashes) n += Number(this.sql("UPDATE blobs SET data=x'', at=0 WHERE addr=? AND hash=? AND length(data)>0").run('self:' + t.iid, h).changes); }); if (n) this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); return { n };
    },
    append(b, ip) {
      const { wpk, days } = b, addr = M.boxAddr(b.rh, wpk), key = edKey(wpk); need(b.sigs.length === b.blobs.length && days.length === b.blobs.length, 'bad list');
      const r = this.append(b64u(addr), b.blobs, ip, (x, i) => { need(signedBy(key, M.slip(addr, x), b.sigs[i]), 'not signed for this box', 'sig'); need(signedBy(key, M.slipDays(addr, x, days[i][0], days[i][1]), days[i][2]), 'not signed for this box', 'sig'); }, days);
      if (b.ring) this.rings.ring(b64u(addr), Math.max(...r.at), (b.mute || []).map(b64u)); return r;
    },
    get(b) {
      const addr = this.where(b), out = [], days = [], t = this.today(); let room = LIM.batch;
      for (const h of b.hashes) { const r = this.sql('SELECT data, x, keep FROM blobs WHERE addr=? AND hash=? AND length(data)>0').get(addr, h); if (!r) continue; if (out.length && (room -= r.data.length) < 0) break; out.push(r.data); days.push(r.x === null ? [] : [Math.max(0, r.x - t), r.keep]); }
      return { blobs: out, days };
    },
    /** How long these have left here; null: not here. */
    days(b) {
      const addr = this.where(b), t = this.today();
      return { days: b.hashes.map((h) => { const r = this.sql('SELECT x, keep FROM blobs WHERE addr=? AND hash=? AND length(data)>0').get(addr, h); return r && r.x !== null ? [Math.max(0, r.x - t), r.keep] : []; }) };
    },
    // SPEC 11: a device that wants to be rung; one that does not any more; and one that has shown a notification.
    pushon(b, ip) { return this.rings.on(b, ip); },
    pushoff(b) { return this.rings.off(b64u(b.id)); },
    rung(b) { return this.rings.rung(b64u(b.id)); },
    poll(b, ip) {
      const seen = (b.seen || []).map(b64u), near = (b.near || []).map(b64u), lost = [...(seen.length ? this.rings.read(seen, b.boxes.filter((x) => !x.self).map((x) => [this.where({ ...x, token: b.token }), x.from])) : []), ...this.rings.nearby(near)];
      // (what is kept while it waits: not the request, but some 430 bytes for each box)
      return this.waitFor({ token: b.token, wait: b.wait, boxes: b.boxes.map((x) => ({ self: !!x.self, inbox: !!x.inbox, addr: x.self || x.inbox ? null : this.where(x), from: x.from, last: x.last })) }, ip, lost.length ? { norings: lost.map(unb64u) } : {});
    },
    // A slot: the old device's message, and the answers to it (a stranger may answer too, so there is room for some), each with the old device's last word.
    slotopen(b, ip) {
      const t = this.token(b), net = this.from(ip); this.oldSlots(); let n = 0, all = 0; for (const [k, s] of this.slots) if (s.net === net && k !== t.iid) { all++; if (!s.shut) n++; } need(n < LIM.netSlots && all < 5 * LIM.netSlots, 'too many codes are open from here', 'slow');          // each can hold some hundred thousand bytes in memory, and an identity costs nothing
      this.slots.set(t.iid, { at: this.now(), msg: b.msg, name: this.sql('SELECT name FROM ids WHERE iid=?').get(t.iid).name, net, dev: t.dev, answers: [], shut: false }); return {};
    },
    /** iid: only this one's, as the directory says whose the name is. Anybody can register here with it: so five by chance, and whoever asks again gets to see the right one. */
    slot(b) {
      const name = read(M.normName, b.name), only = b.iid && b64u(b.iid), l = [...this.slots].map(([iid, s]) => ({ iid, s, by: Math.random() })).filter(({ iid, s }) => s.name === name && (!only || iid === only) && !s.shut && this.now() - s.at < LIM.slotMs).sort((x, y) => x.by - y.by).slice(0, 5);
      need(l.length, 'no device is waiting to add another', 'none'); return { open: l.map(({ iid, s }) => ({ iid: unb64u(iid), msg: s.msg })) };          // the name is not proven here: the digits decide which one is right
    },
    slotanswer(b, ip) {
      const s = this.slots.get(b64u(b.iid)); need(s && eq(s.msg, b.msg) && !s.shut && this.now() - s.at < LIM.slotMs && s.answers.length < LIM.answers, 'the code is not open any more', 'none'); const net = this.from(ip); need(s.answers.filter((x) => x.net === net).length < LIM.sameNet, 'too many answers from here', 'slow');          // a stranger may answer too, but does not take all the places from one address
      s.answers.push({ v: b.answer, net, last: null }); this.wakeSlot(b64u(b.iid)); return { i: s.answers.length - 1 };
    },
    /** The old device waits for answers after `from`; the new one (i) for the last word on its own. */
    async slotwait(b, ip) {
      const fin = b.i !== undefined; need(!fin || b.iid, 'whose code'); const iid = fin ? b64u(b.iid) : this.token(b).iid, end = performance.now() + Math.min(25_000, b.wait), up = this.seat(ip, 1, b.wait, !fin);
      try { for (;;) {
        const s = this.slots.get(iid); need(s && eq(s.msg, b.msg) && this.now() - s.at < LIM.slotMs + 60_000, 'the code is not open any more', 'none');
        const r = fin ? s.answers[b.i]?.last : s.shut ? [] : s.answers.slice(b.from || 0).map((x) => x.v); if (fin && !r) need(!s.shut, 'the code is not open any more', 'none');
        const left = end - performance.now(); if ((fin ? r : r.length) || left <= 0 || !this.up) return fin ? (r ? { v: r } : {}) : { answers: r };
        await new Promise((ok) => { const t = setTimeout(go, left), me = this; function go() { clearTimeout(t); me.slotters.delete(go); ok(); } go.iid = iid; this.slotters.add(go); });
      } } finally { up(); }
    },
    slotlast(b) { const s = this.slots.get(this.token(b).iid); need(s && eq(s.msg, b.msg) && s.answers[b.i], 'the code is not open any more', 'none'); s.answers[b.i].last = b.last; this.wakeSlot(this.token(b).iid); return {}; },
    /** A pass for the relay (TURN) beside this server, for one call: the relay knows the same secret, and refuses a pass when its time is out. It says nothing of who has it: the relay is not to know. Counted for each identity and for each network address, for an hour: one person can make many identities, and the relay has only so many places. */
    relay(b, ip) { const { iid } = this.token(b), now = this.now(); if (!this.relayWord) return {}; const had = (k) => (this.passes.get(k) || []).filter((t) => now - t < 3600_000), l = [[iid, LIM.passes], ['from ' + this.from(ip), LIM.passesFrom]].map(([k, most]) => [k, had(k), most]); if (l.some(([, x, most]) => x.length >= most)) throw new No('slow', 'too many calls, wait a while'); if (this.passes.size > 50_000) this.passes.clear(); for (const [k, x] of l) this.passes.set(k, [...x, now]); const user = `${Math.floor(this.now() / 1000) + LIM.relayS}:${b64u(P.randomBytes(9))}`; return { user, word: createHmac('sha1', this.relayWord).update(user).digest('base64'), left: LIM.relayS }; },
    slotclose(b) { const { iid } = this.token(b), s = this.slots.get(iid); if (s) { s.shut = true; for (const x of s.answers) x.v = NONE; this.wakeSlot(iid); } return {}; },
  };
  /** Room for one who waits, from one address and in all. Those without a session, who can be anybody, have at most half of it: they do not keep the others out. -> what is called when it is over */
  seat(ip, many, wait, session) {
    const loose = session ? 0 : many, wide = wideOf(ip), p = loose ? '?' : '', l = [[p + this.from(ip), loose ? LIM.loose : LIM.boxes], ...(wide ? [[p + wide, loose ? LIM.looseWide : LIM.boxesWide]] : [])], add = (n) => { for (const [k] of l) { const x = (this.waits.get(k) || 0) + n; if (x) this.waits.set(k, x); else this.waits.delete(k); } this.waiting += n; this.loose += loose ? n : 0; };
    if (wait > 0) need(l.every(([k, most]) => (this.waits.get(k) || 0) + many <= most) && this.waiting + many <= LIM.boxesAll && this.loose + loose <= LIM.looseAll, 'too many wait from here', 'slow'); add(many);
    return () => add(-many);
  }
  async waitFor(b, ip, more) {
    const end = performance.now() + Math.min(25_000, b.wait);          // not by the clock, which may be set back meanwhile
    // It stays among those who wait until it answers, and gathers the names of the boxes that something has come to: those are looked at, and not two thousand others each time.
    let got = null, call = () => {}; const at = new Set(), w = (addr) => { if (addr === undefined) got = null; else got?.add(addr); call(); }; w.at = at; ({ iid: w.iid, dev: w.dev } = (b.token && this.tokens.get(b64u(b.token))) || {}); const up = this.seat(ip, b.boxes.length + 1, b.wait, !!w.iid); this.waiters.add(w);
    try { for (;;) {
      const out = [], room = { n: LIM.batch }, now = new Set(), only = got; got = new Set();
      // One box with much in it does not hold up the others: each gets an eighth of the answer first, from another box on each time, and what is left goes to those that have more. (My own two come before all.)
      const all = [...b.boxes.entries()], first = all.filter(([, x]) => x.self || x.inbox), rest = all.filter(([, x]) => !x.self && !x.inbox), k = Math.floor(Math.random() * rest.length);
      for (const [i, x] of [...first, ...rest.slice(k), ...rest.slice(0, k)]) {
        if (only && !only.has(x.addr)) continue;
        const { from } = x;
        // a server set back to an old copy: the reader names the last blob it has from here; another one in that place, and it reads from the start
        const addr = x.addr = x.self || x.inbox ? this.where({ ...x, token: b.token }) : x.addr; if (now.has(addr)) continue; now.add(addr); at.add(addr);          // the same box twice: once is enough
        let start = from;
        if (from > 0 && x.last && !x.inbox) { const l = this.sql('SELECT hash FROM blobs WHERE addr=? AND pos=?').get(addr, from - 1); if (!l || !eq(l.hash, x.last)) start = 0; }
        if (from > (this.sql('SELECT n FROM boxes WHERE addr=?').get(addr)?.n ?? 0)) start = 0;
        const r = this.read(addr, start, room, LIM.batch / 8);
        if (r.blobs.length || r.next !== from) out.push({ i, ...r, from: start }); if (room.n <= 0) break;
      }
      for (const o of out) if (room.n > 0 && o.blobs.length && o.next < o.end) { const r = this.read(b.boxes[o.i].addr, o.next, room); o.blobs.push(...r.blobs); o.days.push(...r.days); o.next = r.next; }
      out.sort((x, y) => x.i - y.i);
      const left = end - performance.now(); if (out.length || left <= 0 || !this.up) return { news: out, day: this.today(), ...more };
      if (got && !got.size) await new Promise((ok) => { const t = setTimeout(call = () => { clearTimeout(t); call = () => {}; ok(); }, left); });
    } } finally { this.waiters.delete(w); up(); }
  }
  where(x) {
    if (x.self) return 'self:' + this.token(x).iid;
    if (x.inbox) return 'inbox:' + this.token(x).iid;
    return b64u(M.boxAddr(M.readHash(x.rcap), x.wpk));
  }
  append(addr, blobs, ip, check = () => {}, days) {
    need(blobs.length, 'bad list'); const l = blobs; this.room(ip, l.reduce((n, x) => n + x.length + 400, 0)); l.forEach(check);          // with what the row and its indexes take; counted before the signatures are looked at, for that is the work
    const at = this.tx(() => l.map((x, i) => this.put(addr, x, days?.[i]))); this.wake(addr); return { at };
  }
}

/** Ed25519 by Node itself: more than ten times faster than in the page, for a server checks what everybody writes. */
const edKey = (pk) => createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), pk]), format: 'der', type: 'spki' }), signedBy = (key, m, sig) => { try { return verify(null, m, key, sig); } catch { return false; } };
/** A closed trial: only names at these mail domains. (The home server takes the name's word for it; the directory has mailed a code there.) */
/** Where a request comes from, as we count it: a home has a whole /64 of IPv6 addresses. */
export function netOf(ip) {
  const s = String(ip).replace(/^::ffff:(?=\d+\.)/i, '').split('%')[0]; if (!s.includes(':')) return s; const [a, b] = s.split('::').map((x) => (x ? x.split(':') : []));          // IPv6: the first four groups, "::" written out; a home has all the rest
  return (b ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b] : a).slice(0, 4).map((x) => parseInt(x, 16) || 0).join(':');
}
/** The next step out: the /48 that a provider gives one customer, 65,536 such homes. What is there for everybody is counted by this too, with room for some homes and not for all. null: IPv4, where the address is all we have. */
export function wideOf(ip) { const n = netOf(ip); return n.includes(':') ? n.split(':').slice(0, 3).join(':') + '/48' : null; }
export function allowed(name, only) { need(!only?.length || only.some((d) => (d.includes('@') ? name === d : name.endsWith('@' + d))), 'only invited addresses for now', 'only'); }          // a list of addresses, or of domains; the refusal does not say which
export const onlyEnv = () => (process.env.ARTICHAT_ONLY || '').split(/[\s,]+/).filter(Boolean);
/** What tells one version of the page from another: the checksums of script and style, which stand in its own security policy. An open page asks with HEAD, and compares with its own. */
export const pageMark = (html) => [...String(html).slice(0, 5000).matchAll(/'sha256-([\w+/=]+)'/g)].map((m) => m[1]).join(' ');
export function serve(server, port, host = '127.0.0.1', page = null, files = {}, proxied = !!process.env.ARTICHAT_PROXIED) {
  const h = createServer((req, res) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', 'cache-control': 'no-store' };
    // The bytes first: what cannot be written is then an error of its own, and never the end of the process, nor half an answer.
    const say = (code, o) => { if (res.headersSent) return; let t; try { t = encode(o, { depth: DEPTH, size: 20e6, values: 1e6 }); } catch (e) { console.error('cannot be written:', e.message); code = 500; t = encode({ error: 'broken', message: 'the server could not write its answer' }); } res.writeHead(code, { ...cors, 'content-type': TYPE, 'x-content-type-options': 'nosniff' }); res.end(t); };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    if ((req.method === 'GET' || req.method === 'HEAD') && page && (req.url === '/' || req.url === '/chat.html')) { let html; try { html = page(); } catch (e) { console.error('page', e.message); return say(500, { error: 'page', message: 'the page is missing here' }); } res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-page': pageMark(html), 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': "frame-ancestors 'none'", 'x-frame-options': 'DENY' }); return res.end(html); }
    if ((req.method === 'GET' || req.method === 'HEAD') && Object.hasOwn(files, req.url)) { const [type, data] = files[req.url]; res.writeHead(200, { 'content-type': type, 'cache-control': 'max-age=86400', 'x-content-type-options': 'nosniff' }); return res.end(data); }
    const m = /^\/v(\d{1,9})\/([a-z]{1,20})$/.exec(req.url || ''); if (req.method !== 'POST' || !m) return say(404, { error: 'none', message: 'not here' });
    if (Number(m[1]) !== VERSION) return say(400, { error: 'version', message: 'this server speaks another version', low: VERSION, high: VERSION });
    const { table } = server.constructor, max = Object.hasOwn(table, m[2]) ? table[m[2]] : null; if (!max) return say(404, { error: 'none', message: 'unknown operation' });
    const ip = (proxied && String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim()) || req.socket.remoteAddress;      // proxied: the last hop is our own proxy's word
    let n = 0, over = null; const parts = [];
    // Too large: that is said at once, and what still comes is thrown away for a second. A connection cut with bytes unread takes the answer with it, before a sender who is busy has read it.
    req.on('data', (d) => { n += d.length; if (over) return; if (n <= max.size) return parts.push(d); parts.length = 0; say(413, { error: 'bad', message: 'too large' }); over = setTimeout(() => req.destroy(), 1000); });
    req.on('close', () => clearTimeout(over));
    req.on('end', async () => {
      if (over) return;
      const run = () => server.handle(m[2], decode(Buffer.concat(parts.splice(0)), { depth: DEPTH, size: max.size, values: max.values }), ip);          // here, so that nothing of the request is kept while the answer is waited for
      try { say(200, await run()); }
      catch (e) { if (e instanceof No) say(e.code === 'none' ? 404 : 400, { error: e.code, message: e.message, ...(e.more || {}) }); else if (/^Binson: /.test(e?.message)) say(400, { error: 'bad', message: 'bad request' }); else { console.error(m[2], e?.message); say(500, { error: 'broken', message: 'something is wrong at the server, try again later' }); } }          // a mishap of its own is not the request's fault: 'bad' would lay a message aside
    });
  });
  h.requestTimeout = 60_000; h.keepAliveTimeout = 65_000;
  return new Promise((ok) => h.listen(port, host, () => ok(h)));
}
