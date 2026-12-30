// The card directory (SPEC 6.4): email address -> card. An address gets in by a code mailed to it. sendMail(to, subject, text) comes from outside.
import { NAME } from './brand/name.mjs';
import { DatabaseSync } from 'node:sqlite';
import * as P from './prims.mjs';
import * as M from './proto.mjs';
import { No, need, fits, read, allowed, netOf, wideOf } from './server.mjs';
import { VERSION } from './wire.mjs';
import { CARDS } from './ops.mjs';
const { b64u, H, eq } = P, HOUR = 3600_000, ASKS = 1000;
import { isEmail } from './proto.mjs';
const digits = (n) => { let s = ''; while (s.length < n) { const x = P.randomBytes(1)[0]; if (x < 250) s += x % 10; } return s; };

export class Cards {
  /** demo: for addresses under .example, which nobody owns, the code is in the answer instead of a mail. */
  constructor(path, url, { sendMail, now = Date.now, demo = false, only = null }) {
    this.only = only;
    this.url = M.normCards(url); this.sendMail = sendMail; this.now = now; this.demo = demo; this.open = new Map(); this.sent = [];
    this.db = new DatabaseSync(path); this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS cards(name TEXT PRIMARY KEY, iid TEXT, ver INTEGER, card BLOB, checked INTEGER);');
  }
  close() { this.db.close(); }
  row(name) { return this.db.prepare('SELECT * FROM cards WHERE name=?').get(name); }
  store(c, checked) { this.db.prepare('INSERT INTO cards VALUES(?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET iid=excluded.iid, ver=excluded.ver, card=excluded.card, checked=excluded.checked').run(c.name, b64u(c.iid), c.version, c.bytes, checked); }
  handle(op, b, from) { try { return Promise.resolve(this.call(op, b, from)); } catch (e) { return Promise.reject(e); } }          // as in server.mjs: who waits (for a mail) must not hold the whole request
  call(op, b, from) { fits(CARDS, op, b); return Cards.OPS[op].call(this, b, from); }
  /** Anybody may ask who has an address, but not go through a list of a million: so many an hour from one network address, and from one /48 of IPv6. */
  asked(from) { const h = Math.floor(this.now() / HOUR), wide = wideOf(from), l = [[netOf(from), ASKS], ...(wide ? [[wide, 4 * ASKS]] : [])]; if (this.asksAt !== h) { this.asksAt = h; this.asks = new Map(); } need(l.every(([k, most]) => (this.asks.get(k) || 0) < most), 'too many questions from here, wait an hour', 'slow'); for (const [k] of l) this.asks.set(k, (this.asks.get(k) || 0) + 1); }
  static table = CARDS;
  async mailCode(name, code, at) {
    try { await this.sendMail(name, `Your code for ${NAME}`, `Somebody, probably you, wants to use ${name} in ${NAME}.\n\nThe code is ${code}. Type it in ${NAME}, where you asked for it. It works for one hour.\n\nIf it was not you, do nothing: without the code nobody gets the address. Give the code to nobody.\n`); return {}; }
    catch { this.open.delete(at); throw new No('mail', 'the mail could not be sent'); }
  }
  static OPS = {
    info() { return { artichatCards: 1, url: this.url, low: VERSION, high: VERSION }; },
    card(b, from) { const name = read(M.normName, b.name); this.asked(from); const r = this.row(name); need(r, 'nobody with that address here', 'none'); return { card: r.card, checked: r.checked }; },
    /** A newer card of the identity that is here already: no mail. */
    put(b) { const c = read(M.readCard, b.card), r = this.row(c.name); need(r && r.iid === b64u(c.iid), 'this identity is not here', 'none'); if (c.version > r.ver) this.store(c, r.checked); return {}; },
    claim(b, from) {
      const wide = wideOf(from); from = netOf(from);
      const c = read(M.readCard, b.card); need(isEmail(c.name), 'the name is not an email address'); allowed(c.name, this.only); const t = this.now();
      this.sent = this.sent.filter((x) => t - x.t < HOUR); need(this.sent.filter((x) => x.name === c.name).length < 3 && this.sent.filter((x) => x.from === from).length < 20 && (!wide || this.sent.filter((x) => x.wide === wide).length < 50) && this.sent.length < 200, 'too many codes were sent, wait an hour', 'slow');
      for (const [k, o] of this.open) if (t - o.t > HOUR) this.open.delete(k);
      const code = digits(8); this.sent.push({ t, name: c.name, from, wide }); const at = b64u(c.iid) + ' ' + b64u(b.k); this.open.set(at, { t, code, tries: 0, card: c });          // the card is public: whoever asks with it gets a code of their own, and takes nobody else's away
      if (this.demo && c.name.endsWith('.example')) return { demo: code };
      return this.mailCode(c.name, code, at);
    },
    /** The code that was mailed: from now on the address leads to this card. Another identity that had it is replaced: whoever reads the mail decides. */
    confirm(b) {
      const at = b64u(b.iid) + ' ' + b64u(b.k), o = this.open.get(at); need(o && this.now() - o.t < HOUR && o.tries < 5, 'the code is too old, or was tried too often: ask for a new one', 'old'); o.tries++;
      need(eq(H('code', b.code.replace(/\D/g, '')), H('code', o.code)), 'wrong code', 'code'); this.open.delete(at); const r = this.row(o.card.name); const newer = r && r.iid === b64u(o.card.iid) && r.ver > o.card.version; this.store(newer ? read(M.readCard, r.card) : o.card, this.now()); return {};          // a newer card of the same identity stays, but the mail was proven now
    },
  };
}
