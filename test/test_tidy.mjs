// The self store: what a newer entry has replaced goes (SPEC 7). node test_tidy.mjs [PART...]
import { World, until, sleep, tester } from './world.mjs'; import * as M from '../src/proto.mjs'; import * as P from '../src/prims.mjs';
const T = tester(), [A, B] = [6, 7].map((i) => 'http://127.0.0.1:809' + i), J = JSON.stringify, te = (s) => new TextEncoder().encode(s), worlds = [];
const world = () => { const w = new World(); worlds.push(w); w.add(A); w.add(B); return w; }, mk = async (w, n = 'anna') => { const c = w.client({ poll: 200, tendMs: 1e9 }); await c.create({ name: n + '@ex.se', display: n, servers: [A, B], label: 'L' }); return c; };
const more = async (w, c) => { const paper = await c.makePaper(), n = w.client({ poll: 200, tendMs: 1e9 }); n.off = c.off || 0; n.now = () => Date.now() + n.off; await n.usePaper(paper, { label: 'New' }); await quiet(w, n); return n; };
const rows = (w, u, c) => w.s.get(u).sql("SELECT hash, data FROM blobs WHERE addr=? AND length(data)>0").all('self:' + c.outer.iid), left = (w, u, c) => rows(w, u, c).length;
const entry = (c, data) => { try { return JSON.parse(new TextDecoder().decode(P.unpad(P.decrypt(c.me.self, data, te('self'))))); } catch { return null; } }, keys = (w, u, c) => rows(w, u, c).map((r) => entry(c, r.data)?.k).filter(Boolean).sort();
const quiet = (w, c) => until(() => [A, B].every((u) => c.level?.has(u)) && !Object.keys(c.box('self').todo).length && !Object.keys(c.box('self').part).length && c.srvDay() !== null, 'all is written and read'), view = (c) => J(Object.entries(c.S.self).map(([k, e]) => [k, e.v, e.t]).sort());
const day = (c) => until(() => c.srvDay() === Math.floor(c.now() / 86400_000), 'the day is told'), lay = (c, e, u) => { const b = P.encrypt(c.me.self, P.pad(te(J(e))), te('self')); return c.authed(u, 'selfput', { blobs: [P.b64u(b)] }); };
const PARTS = {
  async plain() {
    const w = world(), a = await mk(w); for (let i = 0; i < 40; i++) a.setSelf('title/x', { v: 'name ' + i }); await quiet(w, a); const was = left(w, A, a), before = view(a);
    T.ok(await a.tidy(true) === 0 && left(w, A, a) === was, 'what was replaced today stays a day: ' + was); w.pass(2); await day(a); const n = await a.tidy(true); T.ok(n === 39 && left(w, A, a) === was - 39 && left(w, B, a) === was - 39, 'two days later the 39 old ones are gone at both: ' + n + ', left ' + left(w, A, a));
    T.ok(view(a) === before, 'nothing changed at the device'); T.ok(await a.tidy(true) === 0, 'a second time there is nothing to do'); const d = await more(w, a); T.ok(d.S.self['title/x'].v.v === 'name 39' && Object.keys(a.S.self).every((k) => d.S.self[k]), 'a new device gets everything');
    a.setSelf('title/x', { v: 'after' }); await until(() => d.S.self['title/x'].v.v === 'after', 'and hears what comes later'); d.setSelf('title/x', { v: 'back' }); await until(() => a.S.self['title/x'].v.v === 'back', 'both ways'); T.ok(true, 'both devices go on hearing each other');
    T.ok(Object.keys(a.box('self').have).length <= Object.keys(a.S.self).length + 4, 'the device forgets the checksums too: ' + Object.keys(a.box('self').have).length);
  },
  async blocked() { // two entries that say "blocked", met in different order: each device must let the same one stay
    const w = world(), a = await mk(w), d = await more(w, a); await quiet(w, a); const s = P.sig.keygen(P.randomBytes(32)), id = P.b64u(M.devId(s.publicKey)), k = 'dev/' + id, pk = P.b64u(M.pkBytes(s.publicKey)), t = Date.now();
    a.pollMs = d.pollMs = 200; a.stop(); d.stop(); const x = { k, v: { s: 'blocked', pk, label: 'one' }, t }, y = { k, v: { s: 'blocked', pk, label: 'two' }, t: t + 5 }, z = { k, v: { s: 'added', pk, label: 'three' }, t: t + 9 }; a.applySelf(x, 'h1'); d.applySelf(y, 'h2'); T.ok(a.S.self[k].v.label !== d.S.self[k].v.label, 'the two devices stand by different ones'); delete a.S.self[k]; delete d.S.self[k];
    for (const e of [x, y, z]) for (const u of [A, B]) await lay(a, e, u); a.start(); d.start(); await until(() => a.S.self[k] && d.S.self[k], 'both have it'); a.S.self[k].v.label = 'one'; w.pass(2); await day(a); await day(d); await quiet(w, a); await quiet(w, d); await Promise.all([a.tidy(true), d.tidy(true)]); await a.tidy(true); await d.tidy(true);
    const l = rows(w, A, a).map((r) => entry(a, r.data)).filter((e) => e?.k === k); T.ok(l.length === 1 && l[0].v.s === 'blocked' && l[0].v.label === 'two', 'one is left, and it says blocked: ' + l.map((e) => e.v.s + ' ' + e.v.label)); T.ok(left(w, A, a) === left(w, B, a), 'the same at both servers');
  },
  async order() { // the rule itself: no circle, no difference by who comes first, and never against applySelf
    const w = world(), a = await mk(w), pk = P.b64u(M.pkBytes(a.ds.publicKey)), id = P.b64u(M.devId(a.ds.publicKey)), cards = [1, 2, 3].map((v) => P.b64u(M.makeCard(a.me, v, 'x' + v, [A, B]))), other = P.b64u(M.makeCard(a.me, 2, 'fork', [A, B])); let bad = 0, n = 0;
    const pool = { ['dev/' + id]: ['added', 'blocked'].flatMap((s) => ['p', 'q'].map((label) => ({ s, pk, label }))), ['card/' + a.outer.iid]: [...cards, other].map((card) => ({ card })), 'contact/x': ['group', 'card', 'lookup', 'digits', 'what'].map((how) => ({ how })), 'title/x': [{ v: 'one' }, { v: 'two' }] };
    for (const [k, vs] of Object.entries(pool)) { const l = vs.flatMap((v, i) => [3, 4].map((t) => a.fits({ k, v, t }) && { k, v, t, h: 'h' + i + t })); for (const x of l) for (const y of l) if (x !== y) { n++; if (a.stays(x, y) !== a.stays(y, x)) bad++; for (const z of l) if (z !== x && z !== y && a.stays(x, y) === x && a.stays(y, z) === y && a.stays(x, z) !== x) bad++; } }
    T.ok(bad === 0, 'the same whichever comes first, and no circle: ' + n + ' pairs'); a.stop(); a.outer.iid = 'nobody'; bad = 0;
    for (let i = 0; i < 400; i++) for (const [k, vs] of Object.entries(pool)) { if (k.startsWith('card/')) continue; delete a.S.self[k]; const l = Array.from({ length: 4 }, (_, j) => ({ k, v: vs[Math.random() * vs.length | 0], t: 1 + (Math.random() * 3 | 0), h: 'h' + j })); for (const e of l) a.applySelf({ k: e.k, v: e.v, t: e.t }, e.h); const top = l.filter((e) => !l.some((x) => x !== e && a.stays(x, e) === x)); const me = a.S.self[k]; if (k !== 'contact/x' ? !top.some((e) => e.h === me.h || (k.startsWith('dev/') && e.v.s === 'blocked' && me.v.s === 'blocked')) : l.every((e) => e.v.how !== 'what') && !top.some((e) => e.h === me.h)) bad++; }
    T.ok(bad === 0, 'what stays is what the devices use');
  },
  async half() { // one server lacks the newer entry, or is down
    const w = world(), a = await mk(w); await quiet(w, a); a.stop(); await lay(a, { k: 'title/x', v: { v: 'old' }, t: Date.now() }, A); await lay(a, { k: 'title/x', v: { v: 'old' }, t: Date.now() }, B); await lay(a, { k: 'title/x', v: { v: 'new' }, t: Date.now() + 5 }, A); a.copyWait = [1e9, 1e9]; a.start(); await until(() => a.S.self['title/x']?.v.v === 'new' && a.level?.has(B), 'read'); w.pass(2); await day(a);
    await a.tidy(true); T.ok(keys(w, A, a).filter((k) => k === 'title/x').length === 2, 'the newer one lies at one server only: the old one stays at both'); w.down.add(B); await until(() => a.status.get(B) === 'down', 'down'); a.setSelf('title/x', { v: 'newest' }); w.pass(2); T.ok(await a.tidy(true) === undefined, 'and with one server down nothing is tidied'); w.down.delete(B); a.copyWait = [50, 100]; a.due?.clear(); a.wake?.(); await quiet(w, a); w.pass(2); await day(a); await a.tidy(true); T.ok([A, B].every((u) => keys(w, u, a).filter((k) => k === 'title/x').length === 1), 'when it is up again and has it, one is left at each');
  },
  async thief() { // somebody with a token names what is not replaced
    const w = world(), a = await mk(w); a.setSelf('title/x', { v: 'mine' }); await quiet(w, a); const h = rows(w, A, a).map((r) => [P.b64u(r.hash), entry(a, r.data)?.k]), l = h.filter(([, k]) => k === 'title/x').map(([x]) => x); for (const u of [A, B]) await a.authed(u, 'selfdrop', { hashes: l }); T.ok(!keys(w, A, a).includes('title/x'), 'a device can name anything (it can write over it as well)');
    await a.tidy(true); await quiet(w, a); T.ok([A, B].every((u) => keys(w, u, a).includes('title/x')), 'a device that knows it lays it again'); const d = await more(w, a); T.ok(d.S.self['title/x']?.v.v === 'mine', 'and a new device gets it');
    const b = await mk(w, 'bob'), r = rows(w, A, a)[0]; const z = await b.authed(A, 'selfdrop', { hashes: [P.b64u(r.hash)] }); T.ok(z.n === 0 && rows(w, A, a).some((x) => P.b64u(x.hash) === P.b64u(r.hash)), 'nobody can name what is in the store of another'); await T.throws(() => w.net(A, 'selfdrop', { hashes: l }), /token|session|unlock/i, 'and not without a token');
  },
  async newest() { // the thief names only the newest, and leaves the one before: 'blocked' goes, 'added' stays; the same with a check of a contact and with a name
    const w = world(), a = await mk(w), s = P.sig.keygen(P.randomBytes(32)), pk = P.b64u(M.pkBytes(s.publicKey)), k = 'dev/' + P.b64u(M.devId(s.publicKey)); a.setSelf(k, { s: 'added', pk, label: 'thief' }); a.setSelf('contact/x', { how: 'group' }); a.setSelf('title/x', { v: 'old' }); await quiet(w, a); a.setSelf(k, { s: 'blocked', pk, label: 'thief' }); a.setSelf('contact/x', { how: 'digits' }); a.setSelf('title/x', { v: 'new' }); await quiet(w, a);
    const good = (e) => e && (e.v.s === 'blocked' || e.v.how === 'digits' || e.v.v === 'new'), l = rows(w, A, a).filter((r) => good(entry(a, r.data))).map((r) => P.b64u(r.hash)); T.ok(l.length === 3, 'three are named'); for (const u of [A, B]) await a.authed(u, 'selfdrop', { hashes: l }); w.pass(2); await day(a); await a.tidy(true); await quiet(w, a);
    for (const u of [A, B]) T.ok(rows(w, u, a).filter((r) => good(entry(a, r.data))).length === 3, 'the device that knows them lays all three again: ' + rows(w, u, a).filter((r) => good(entry(a, r.data))).length); const d = await more(w, a); T.ok(d.S.self[k]?.v.s === 'blocked' && d.S.self['contact/x']?.v.how === 'digits' && d.S.self['title/x']?.v.v === 'new', `a new device sees: ${d.S.self[k]?.v.s}, ${d.S.self['contact/x']?.v.how}, ${d.S.self['title/x']?.v.v}`);
    const n = left(w, A, a); await a.tidy(true); await quiet(w, a); T.ok(left(w, A, a) <= n, 'and it is not laid once more each week: ' + n + ', ' + left(w, A, a));
  },
  async setback() { // a server is set back to a copy from before
    const w = world(), a = await mk(w); for (let i = 0; i < 5; i++) a.setSelf('title/x', { v: 'n' + i }); await quiet(w, a); const s = w.s.get(A), copy = s.sql('SELECT * FROM blobs').all(), box = s.sql('SELECT * FROM boxes').all(); a.setSelf('title/x', { v: 'last' }); await quiet(w, a); w.pass(2); await day(a); await a.tidy(true);
    s.sql('DELETE FROM blobs').run(); s.sql('DELETE FROM boxes').run(); for (const r of copy) s.sql('INSERT INTO blobs VALUES(?,?,?,?,?,?,?)').run(r.addr, r.pos, r.hash, r.at, r.x, r.keep, r.data); for (const r of box) s.sql('INSERT INTO boxes(addr,n) VALUES(?,?)').run(r.addr, r.n);
    const d = await more(w, a); await until(() => d.S.self['title/x']?.v.v === 'last', 'the newest wins'); await quiet(w, a); w.pass(2); await day(a); await a.tidy(true); T.ok([A, B].every((u) => keys(w, u, a).filter((k) => k === 'title/x').length === 1) && a.S.self['title/x'].v.v === 'last', 'old entries that come back go again, and the newest is at both');
  },
  async stories() { // random: three devices, servers down now and then, time goes, tidied in any order. A new device must get the same as if nothing had ever gone
    let gone = 0, wrong = 0, most = 0; const N = Number(process.env.N || 12);
    for (let q = 0; q < N; q++) {
      const w = world(), a = await mk(w), l = [a, await more(w, a), await more(w, a)], all = new Map(), R = (n) => Math.random() * n | 0, note = (c) => { const f = c.post.bind(c); c.post = (key, blob, ...x) => { const h = f(key, blob, ...x); if (key === 'self') all.set(h, entry(c, blob)); return h; }; }; l.forEach(note); for (const u of [A, B]) for (const r of rows(w, u, a)) all.set(P.b64u(r.hash), entry(a, r.data));
      const pk = P.b64u(M.pkBytes(P.sig.keygen(P.randomBytes(32)).publicKey)), dev = 'dev/' + P.b64u(M.devId(M.pkFrom(P.unb64u(pk))));
      for (let i = 0; i < 40; i++) {
        const c = l[R(3)], x = R(12); try {
          if (x < 5) c.setSelf('title/' + 'xyz'[R(3)], { v: q + '.' + i }); else if (x === 5) c.setSelf('contact/p', { how: ['group', 'card', 'lookup', 'code', 'digits'][R(5)] }); else if (x === 6) c.setSelf(dev, { s: R(3) ? 'added' : 'blocked', pk, label: 'd' + i }); else if (x === 7) w.pass(1 + R(2)); else if (x === 8) { w.down.add([A, B][R(2)]); setTimeout(() => w.down.clear(), 150); } else gone += (await c.tidy(true)) || 0;
        } catch (e) { if (!/no answer/.test(e.message)) throw e; } if (!R(4)) await sleep(R(60));
      }
      w.down.clear(); for (const c of l) c.wake?.(); for (const c of l) await quiet(w, c); w.pass(2); for (const c of l) await day(c); for (const c of l) { gone += (await c.tidy(true)) || 0; await quiet(w, c); }
      const want = {}; for (const [h, e] of all) if (e && l[0].fits(e)) { const x = { ...e, h }, y = want[e.k]; want[e.k] = y ? l[0].stays(x, y) || y : x; } const d = await more(w, a);
      for (const [k, e] of Object.entries(want)) if (/^(title|contact|dev)/.test(k) && (J(d.S.self[k]?.v) !== J(e.v) || l.some((c) => J(c.S.self[k]?.v) !== J(e.v)) && !(e.v.s === 'blocked' && l.every((c) => c.S.self[k].v.s === 'blocked')))) { wrong++; console.log('   ', q, k, J(e.v).slice(0, 80), '| new:', J(d.S.self[k]?.v)?.slice(0, 80)); }
      for (const u of [A, B]) { const n = {}; for (const k of keys(w, u, a)) if (/^(title|contact|dev)/.test(k)) most = Math.max(most, n[k] = (n[k] || 0) + 1); } w.stop();
    }
    T.ok(wrong === 0, N + ' stories: a new device gets what it would have got, ' + gone + ' old entries gone'); T.ok(most <= 2, 'and hardly anything old is left: at most ' + most + ' with one name');
  },
  async before() { // a server that does not know it
    const w = world(), a = await mk(w); for (let i = 0; i < 3; i++) a.setSelf('title/x', { v: 'n' + i }); await quiet(w, a); w.pass(2); await day(a); w.hook = (u, op) => (op === 'selfdrop' ? Object.assign(new Error('unknown operation'), { code: 'bad' }) : undefined); const n = left(w, A, a), v = view(a); await a.tidy(true); T.ok(left(w, A, a) === n && view(a) === v, 'a server from before: nothing happens, nothing breaks'); w.hook = null; T.ok(await a.tidy(true) === 2, 'and later it goes');
  },
};
for (const n of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(PARTS)) try { console.log('--', n); await PARTS[n](); } catch (e) { T.ok(false, n + ': ' + e.stack.split('\n').slice(0, 3).join(' ')); }
for (const w of worlds) w.stop(); T.end?.(); process.exit(process.exitCode || 0);
