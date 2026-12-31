// Servers in memory, clients on them; servers can be down, slow, reset to an old copy, or changed by a test (hook).
import { p256 } from '@noble/curves/nist.js'; import { Server } from '../src/server.mjs';
import { Cards } from '../src/cards.mjs';
import { Client } from '../src/client.mjs'; import { edge, up } from '../src/edge.mjs'; import { direct } from './direct.mjs'; import { encode } from '../src/binson.mjs'; import { b64u } from '../src/prims.mjs'; import { refusal } from '../src/says.mjs'; import { readCard } from '../src/proto.mjs';
/** One request to a server in memory, as it goes over the net: through the edge, the bytes and the table. ids are text, as inside the app. */
export const call = (s, op, body, ip = 'here') => edge((u, o, b) => direct(s, o, b, ip), s instanceof Cards ? s.url : undefined)(s.url, op, body);
/** The args of a signed request, as they are signed: bytes, here as text. */
export const argsOf = (o) => b64u(encode(up(o)));
/** An error's word as the app and the command get it: through says.mjs, where one that has no sentence becomes 'refused'. */
const heard = (op, e) => { if (e.code && e.code !== 'net') [e.code] = refusal(op, e.code); return e; };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const CARDS = 'http://127.0.0.1:8095';
export class World {
  constructor() { this.s = new Map(); this.down = new Set(); this.hook = null; this.clients = []; this.skew = 0; this.mails = []; this.s.set(CARDS, new Cards(':memory:', CARDS, { sendMail: async (to, subject, text) => { if (this.nomail) throw new Error('x'); this.mails.push([to, /\d{8}/.exec(text)[0]]); } })); this.verbose = process.argv.includes('-v'); }
  /** Time goes on for everybody: n days, or for the ones named (servers by address, clients). */
  pass(n, ...who) { const l = who.length ? who.map((x) => this.s.get(x) || x) : [...this.s.values(), ...this.clients]; for (const x of l) { x.off = (x.off || 0) + n * 86400_000; x.now = () => Date.now() + x.off; x.sweep?.(); } }
  add(url) { this.s.set(url, new Server(':memory:', url)); return url; }
  net = async (url, op, body, { signal } = {}) => {
    const s = this.s.get(url); if (!s || this.down.has(url)) { await sleep(5); throw Object.assign(new Error('no answer from ' + url), { code: 'net' }); }
    const sent = structuredClone(body); if (this.hook) { const r = await this.hook(url, op, sent); if (r !== undefined) { if (r instanceof Error) throw heard(op, r); return structuredClone(r); } }
    const p = call(s, op, body, this.ip).catch((e) => { throw heard(op, e); });
    const r = await (signal ? Promise.race([p, new Promise((_, no) => { if (signal.aborted) no(new Error('aborted')); signal.addEventListener('abort', () => no(new Error('aborted'))); })]) : p);
    if (this.down.has(url)) throw Object.assign(new Error('no answer from ' + url), { code: 'net' }); return r;
  };
  async confirm(c) { await c.claim(); return c.confirm(this.mails.at(-1)[1]); }
  /** How many blobs of conversations a server has (not the self stores, the inboxes, or the cards). */
  talk(url) { const no = new Set(this.clients.flatMap((c) => [...c.gidx].filter(([, [, g]]) => g.cards).map(([k, [v, g]]) => Buffer.from(c.cap(v, g).addr).toString('base64url')))); return this.s.get(url).sql("SELECT addr FROM blobs WHERE addr NOT LIKE '%:%' AND length(data)>0").all().filter((r) => !no.has(r.addr)).length; }
  store() { const m = new Map(); return { m, get: async (k) => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); }, many: async (l) => { for (const [k, v] of l) m.set(k, v); }, keys: async (p) => [...m.keys()].filter((k) => k.startsWith(p)), clear: async () => m.clear() }; }
  client(o = {}) { const c = new Client({ net: this.net, cards: CARDS, store: o.store || this.store(), scryptN: 2 ** 10, copyWait: [50, 300], poll: 400, log: (...a) => { if (this.verbose) console.log('   ', ...a); }, ...o }); this.clients.push(c); return c; }
  /** They are contacts of each other, as after a look-up on both sides: a group from somebody who is none waits at the server. */
  know(...l) { for (const c of l) for (const d of l) if (c !== d) c.addContact(readCard(d.cardBytes), 'lookup'); }
  stop() { for (const c of this.clients) { c.stop(); clearTimeout(c.saveT); } }
}
export async function until(f, what, ms = 8000) { const t = Date.now(); for (;;) { let v; try { v = await f(); } catch { v = false; } if (v) return v; if (Date.now() - t > ms) throw new Error('waited in vain: ' + what); await sleep(20); } }
export function tester() { let bad = 0, n = 0; return { ok(c, w) { n++; if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', w); }, async throws(f, re, w) { try { await f(); this.ok(false, w + ' (nothing thrown)'); } catch (e) { this.ok(re.test(e.message), w + (re.test(e.message) ? '' : ': ' + e.message)); } }, async test(name, f) { console.log('- ' + name); try { await f(); } catch (e) { this.ok(false, name + ': ' + (e.stack || e)); } }, end() { console.log(`${n - bad} of ${n} ok`); process.exit(bad ? 1 : 0); } }; }
export const texts = (c, cid) => (c.list().find((x) => x.cid === cid)?.msgs || []).filter((m) => m.kind === 'text').map((m) => m.body);
/** What a device gives a server that is not its home, to be rung: an address at the push service, its key, and one pass that the service would take. */
export const subOf = (url, server, exp = Math.floor(Date.now() / 1000) + 40_000, sk = p256.utils.randomSecretKey()) => { const s = [{ typ: 'JWT', alg: 'ES256' }, { aud: new URL(url).origin, exp, sub: server }].map((x) => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.'); return { url, key: p256.getPublicKey(sk, false), t: 0, passes: [{ exp, jwt: s + '.' + Buffer.from(p256.sign(Buffer.from(s), sk)).toString('base64url') }] }; };
