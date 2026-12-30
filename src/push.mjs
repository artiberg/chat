// Ringing a phone (SPEC 11): the server's part. An empty Web Push to the browser maker's service when a message has come that the device has not read here.
// The push has no content. The device has signed its passes (VAPID) itself: the server has no key for this, and shares none with another server.
import { createPublicKey, verify } from 'node:crypto';
import { need, wideOf } from './server.mjs';
import { b64u, unb64u } from './prims.mjs';
const DAY = 86400_000, LIM = { subs: 5000, strangers: 1000, net: 40, wide: 100, same: 3, boxes: 2000, days: 62, gap: 60_000, late: 2 * 60_000, lates: 5000, hold: 40_000, near: 35_000 };
/** Only the services that browsers use: a device must not be able to make a server call any address it likes. */
// (jmt17.google.com: what the test versions of Chrome are given)
const HOSTS = /^([a-z0-9-]+\.push\.apple\.com|fcm\.googleapis\.com|jmt17\.google\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
export const serviceOk = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && !x.port && !x.username && !x.password && !x.hash && HOSTS.test(x.hostname) && u.length <= 1000; } catch { return false; } };
/** A pass that the push service would take from this server: signed with the subscription's own key (ES256), for that service and for `sub`. Only the device can make one, and one that another server was given does not do here. */
const passOk = ({ exp, jwt }, url, key, sub) => {
  try {
    const [h, c, sig] = jwt.split('.'), o = (x) => JSON.parse(Buffer.from(unb64u(x)).toString()), v = o(c); if (key[0] !== 4 || o(h).alg !== 'ES256' || v.exp !== exp || v.sub !== sub || v.aud !== new URL(url).origin) return false;
    return verify('sha256', Buffer.from(`${h}.${c}`), { key: createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(key.subarray(1, 33)), y: b64u(key.subarray(33)) }, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, unb64u(sig));
  } catch { return false; }
};
const post = async (url, headers) => (await fetch(url, { method: 'POST', headers, redirect: 'manual', signal: AbortSignal.timeout(20_000) })).status;

export class Rings {
  constructor(server, { send = post, gap = LIM.gap, retry = 60_000, hold = LIM.hold } = {}) {
    Object.assign(this, { s: server, send, gap, retry, hold, st: new Map(), late: new Map() });
    server.db.exec(`CREATE TABLE IF NOT EXISTS subs(id TEXT PRIMARY KEY, iid TEXT, dev TEXT, url TEXT, key TEXT, passes TEXT, till INTEGER, at INTEGER, gone INTEGER, told INTEGER);
      CREATE TABLE IF NOT EXISTS subbox(id TEXT, addr TEXT, wait INTEGER, once INTEGER, PRIMARY KEY(id, addr)); CREATE INDEX IF NOT EXISTS subaddr ON subbox(addr); CREATE INDEX IF NOT EXISTS suburl ON subs(url);`);
  }
  of(id) { let r = this.st.get(id); if (!r) this.st.set(id, r = { want: new Map(), read: new Map(), told: new Map(), near: 0, last: 0, timer: null, tries: 0 }); return r; }
  has(id) { return !!this.s.sql('SELECT 1 FROM subs WHERE id=?').get(id); }
  known(id) { return !!this.s.sql('SELECT 1 FROM subs WHERE id=? AND gone IS NULL').get(id); }
  /** Subscriptions whose last pass has run out. */
  sweep() { for (const r of this.s.sql('SELECT id FROM subs WHERE till<?').all(this.s.now())) this.off(r.id); }
  /** With `add`, another device of the same person speaks: what it lists comes on top. Without passes the old ones stay. */
  on(b, ip) {
    const id = b64u(b.id), key = b64u(b.key), now = this.s.now(); need(serviceOk(b.url), 'not a push service that is known here'); const t = b.token ? this.s.token(b) : null, dev = t ? (b.dev ? b64u(b.dev) : t.dev) : null;
    if (t) need(this.s.sql('SELECT 1 FROM devs WHERE iid=? AND dev=? AND blocked=0').get(t.iid, dev), 'no such device', 'nodevice');
    if (now - (this.swept || 0) > DAY / 24) { this.swept = now; this.sweep(); } const old = this.s.sql('SELECT * FROM subs WHERE id=?').get(id); if (old?.gone && old.url === b.url) return { gone: true };
    const told = b.t; if (t && b.add && this.s.sql('SELECT 1 FROM subs WHERE iid=? AND dev=? AND id<>? AND told>?').get(t.iid, dev, id, told)) return {};          // a device that has slept speaks of an older subscription
    let { passes, till } = old && old.url === b.url && old.key === key ? old : {}; if (!b.passes) need(passes, 'the passes too', 'passes'); else {
      need(b.passes.length && b.passes.every((p) => p.exp * 1000 < now + LIM.days * DAY && /^[\w-]+\.[\w-]+\.[\w-]{86}$/.test(p.jwt)), 'bad passes');
      till = Math.max(...b.passes.map((p) => p.exp)) * 1000; need(till > now, 'bad passes'); passes = JSON.stringify(b.passes.map((p) => ({ exp: p.exp, jwt: p.jwt }))); this.s.room(ip, passes.length);
    }
    const l = b.boxes.map((x) => { need(!x.self, 'bad box'); return [this.s.where({ ...x, token: b.token }), Math.min(120_000, x.wait || 0), x.once || x.inbox ? 1 : 0]; }); this.s.room(ip, l.length * 100);
    const had = new Set(this.s.sql('SELECT addr FROM subbox WHERE id=?').all(id).map((r) => r.addr)), n = (w, ...a) => this.s.sql('SELECT count(*) AS n FROM subs' + w).get(...a).n; need(!b.add || new Set([...had, ...l.map((x) => x[0])]).size <= 2 * LIM.boxes, 'bad list');
    const gone = (b.drop || []).filter((x) => !x.self && !x.inbox).map((x) => this.s.where(x));          // what is not to ring any more on a device that sleeps: another of them says so
    if (!old && !t) { need(l.length, 'no box is named'); const wide = wideOf(ip), from = [[this.s.from(ip), LIM.net], ...(wide ? [[wide, LIM.wide]] : [])], day = this.s.today(); if (this.netDay !== day) { this.netDay = day; this.nets = new Map(); } need(from.every(([k, most]) => (this.nets.get(k) || 0) < most), 'too many from here today', 'slow'); for (const [k] of from) this.nets.set(k, (this.nets.get(k) || 0) + 1); }
    if (b.passes && !t) need(passOk(b.passes[0], b.url, b.key, this.s.url), 'the first pass is not signed with this key, for this server');
    if (!old) { need(n('') < LIM.subs && (t || n(' WHERE iid IS NULL') < LIM.strangers), 'the server is full', 'full'); need(t || n(' WHERE url=? AND key=? AND iid IS NULL AND gone IS NULL', b.url, key) < LIM.same, 'three for this subscription already', 'full'); }          // the new one is refused and no old one ends. Every server that rings a device knows its address, but only the device can sign for its key: so nobody else takes its three places, and an address with another key is refused by the push service
    this.s.tx(() => {
      if (t) for (const r of this.s.sql('SELECT id FROM subs WHERE iid=? AND dev=? AND id<>?').all(t.iid, dev, id)) this.off(r.id);          // one for each device
      this.s.sql('INSERT OR REPLACE INTO subs(id, iid, dev, url, key, passes, till, at, told) VALUES(?,?,?,?,?,?,?,?,?)').run(id, t?.iid ?? old?.iid ?? null, dev ?? old?.dev ?? null, b.url, key, passes, till, now, told);
      if (!b.add) this.s.sql('DELETE FROM subbox WHERE id=?').run(id); for (const a of gone) this.s.sql('DELETE FROM subbox WHERE id=? AND addr=?').run(id, a); for (const [a, w, o] of l) this.s.sql('INSERT OR REPLACE INTO subbox VALUES(?,?,?,?)').run(id, a, w, o);
    });
    // A conversation is new to the device a moment before it is told here: what came in between rings now. (Not when ringing is turned on: then all of them are new here.)
    if (had.size) for (const [a, w, o] of l) { const m = had.has(a) ? null : this.late.get(a); if (m && Date.now() - m.t < LIM.late) this.want(id, w, o, a, m.pos, m.mute); }
    return {};
  }
  off(id) { this.quiet(id); this.st.delete(id); this.s.sql('DELETE FROM subbox WHERE id=?').run(id); this.s.sql('DELETE FROM subs WHERE id=?').run(id); return {}; }
  /** The service does not know the subscription any more. That is remembered, or my other devices would bring it back. */
  gone(id) { this.quiet(id); this.s.sql('DELETE FROM subbox WHERE id=?').run(id); this.s.sql("UPDATE subs SET gone=1, passes='[]' WHERE id=?").run(id); }
  offDev(iid, dev) { for (const r of this.s.sql('SELECT id FROM subs WHERE iid=? AND dev=?').all(iid, dev)) this.off(r.id); }
  /** A message has come at `pos` in a box. The devices in `mute` are the writer's own. */
  ring(addr, pos, mute = []) {
    this.late.delete(addr); this.late.set(addr, { pos, mute, t: Date.now() }); if (this.late.size > LIM.lates) this.late.delete(this.late.keys().next().value);
    for (const { id, wait, once } of this.s.sql('SELECT id, wait, once FROM subbox WHERE addr=?').all(addr)) this.want(id, wait, once, addr, pos, mute);
  }
  /** Something about the person's devices, not in a box: all of them ring but these; the second server as much later as for a request. */
  ringDevs(iid, but) { for (const r of this.s.sql('SELECT id, dev, wait FROM subs JOIN subbox USING(id) WHERE iid=? AND addr=? AND gone IS NULL').all(iid, 'inbox:' + iid)) if (!but.includes(r.dev)) this.want(r.id, r.wait, 0, 'devs', Date.now(), []); }
  /** once: anybody can write in an inbox, and somebody taken out in an old part of a conversation. It rings one time, and then not before the device has read it. */
  want(id, wait, once, addr, pos, mute) {
    const r = this.of(id); if (mute.includes(id) || (r.read.get(addr) || 0) > pos || (once && r.told.has(addr))) return;
    r.want.set(addr, pos + 1); this.plan(id, r, Math.max(0, r.last + this.gap - Date.now()) + wait + (r.near > Date.now() ? this.hold : 0));
  }
  plan(id, r, ms) { const at = Date.now() + ms; if (r.timer) { if (r.at <= at) return; clearTimeout(r.timer); } r.at = at; r.timer = setTimeout(() => { r.timer = null; this.fire(id, r).catch((e) => console.error('push', e.message)); }, ms); r.timer.unref?.(); }
  quiet(id) { const r = this.st.get(id); if (r) { clearTimeout(r.timer); r.timer = null; r.want.clear(); r.tries = 0; } }
  /** A device of the person has read these boxes [address, up to where], with the person looking. ids: the names of all their devices here. -> the names that are not known. */
  read(ids, l) {
    return [...new Set(ids)].filter((id) => {          // each once, and nothing is looked up when no box is read: a request of a thousand bytes must not hold up the server
      if (!this.known(id)) return true; if (!l.length) return false; const mine = new Set(this.s.sql('SELECT addr FROM subbox WHERE id=?').all(id).map((r) => r.addr)), r = this.of(id);
      for (let [addr, from] of l) {
        if (!mine.has(addr) && !this.late.has(addr)) continue;
        if (r.told.has(addr) || r.want.has(addr) || addr.startsWith('inbox:')) from = this.s.sql('SELECT min(pos) AS n FROM blobs WHERE addr=? AND pos>=? AND length(data)>0').get(addr, from).n ?? Math.max(from, this.s.sql('SELECT n FROM boxes WHERE addr=?').get(addr)?.n ?? 0);          // what another device has taken out of the inbox is read too
        if (from > (r.read.get(addr) || 0)) r.last = 0;          // somebody has read since the last ring: the pause between rings is for those who have not
        r.read.set(addr, from); if (r.told.get(addr) <= from) r.told.delete(addr); if (r.want.get(addr) <= from) { r.want.delete(addr); if (!r.want.size) this.quiet(id); }
      }
    });
  }
  /** Somebody may be at another of their devices: these wait a while longer, for a touch there. -> the names that are not known. */
  nearby(ids) { return ids.filter((id) => { if (!this.known(id)) return true; this.of(id).near = Date.now() + LIM.near; }); }
  /** The device has shown a notification, whoever rang it. */
  rung(id) { if (!this.has(id)) return {}; this.quiet(id); this.of(id).last = Date.now(); return {}; }
  async fire(id, r) {
    const x = this.s.up && r.want.size ? this.s.sql('SELECT url, key, passes FROM subs WHERE id=?').get(id) : null; if (!x) return;
    const now = this.s.now() / 1000, p = JSON.parse(x.passes).find((y) => y.exp > now + 60 && y.exp < now + 86_000); if (!p) return this.quiet(id);          // the device has not been here for too long
    r.last = Date.now(); const want = new Map(r.want); let code = 0; try { code = await this.send(x.url, { TTL: '86400', Urgency: 'high', Topic: 'new', Authorization: `vapid t=${p.jwt}, k=${x.key}` }); } catch { /* the service does not answer */ }
    if (!this.s.up) return; if (code === 404 || code === 410) return this.gone(id);
    if (code >= 200 && code < 300) { for (const [a, n] of want) { if ((r.read.get(a) || 0) < n) r.told.set(a, n); if (r.want.get(a) === n) r.want.delete(a); } r.tries = 0; return; }
    console.error('push', new URL(x.url).hostname, code); if ((code === 0 || code === 429 || code >= 500) && ++r.tries < 4) this.plan(id, r, this.retry * r.tries); else this.quiet(id);
  }
  close() { for (const r of this.st.values()) clearTimeout(r.timer); }
}
