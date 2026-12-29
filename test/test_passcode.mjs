// The masked record (SPEC 3): no two versions of it may show which passcode is right. node test_passcode.mjs
import * as P from '../src/prims.mjs'; import * as M from '../src/proto.mjs'; import { World, until, sleep } from './world.mjs';
const { b64u, unb64u, kdf, lp } = P, S = ['http://127.0.0.1:8096', 'http://127.0.0.1:8097'], N = ['http://127.0.0.1:8098', 'http://127.0.0.1:8099']; let n = 0, bad = 0; const ok = (c, t) => { n++; if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', t); };
const world = () => { const w = new World(); [...S, ...N].forEach((u) => w.add(u)); return w; };
/** A store that keeps every version of the record, as a row of backups would. */
const kept = (w) => { const st = w.store(), all = [], set = st.set.bind(st); st.set = async (k, v) => { if (k === 'outer' && v) all.push(v); return set(k, v); }; st.all = all; return st; };
/** Every form of every secret in these versions; what a guess makes of each; the guess is shown right when two different forms give the same. */
const shows = (c, versions, code) => {
  const seen = new Map(); for (const v of versions) { const o = JSON.parse(v), key = P.passKey(code, unb64u(o.salt), c.N), l = c.unmask(o, key, new Map()); const put = (f, s) => { if (f) (seen.get(s) || seen.set(s, new Set()).get(s)).add(f); };
    put(o.ds, l.ds); for (const u in o.d) for (const k of ['now', 'next']) put(o.d[u][k], l.d[u][k]); }
  return [...seen.values()].some((f) => f.size > 1);
};
{ const w = world(), st = kept(w), a = await w.client({ store: st }).create({ name: 'anna@ex.se', display: 'Anna', servers: S, passcode: '1234' }); await until(() => S.every((u) => a.outer.d[u]?.now), 'shares'); await a.save();
  for (let i = 0; i < 3; i++) await a.saveOuter(); await a.setMine({ servers: N }); await until(() => N.every((u) => a.outer.d[u]?.now), 'moved', 15000); await a.setPasscode('1234'); a.stop();
  const b = w.client({ store: st }); await b.open('1234'); ok(b.running, 'opened with the passcode'); for (const u of N) await b.authed(u, 'half', { half: b64u(P.randomBytes(32)) }); b.stop(); const c = w.client({ store: st }); await c.open('1234').catch(() => {}); c.stop(); 
  const all = st.all; ok(all.length >= 8 && all.every((v) => JSON.parse(v).salt), `${all.length} versions, all masked`); ok(all.some((v) => Object.values(JSON.parse(v).d).some((d) => d.next)) && all.some((v) => Object.values(JSON.parse(v).d).some((d) => d.now)), 'with shares on their way and in place');
  ok(!shows(a, all, '1234'), 'the right passcode shows nothing in all versions together'); ok(new Set(all.map((v) => JSON.parse(v).ds)).size === 1, 'the device\'s seed has one form only');
  const forms = new Set(all.flatMap((v) => { const o = JSON.parse(v); return [o.ds, ...Object.values(o.d).flatMap((d) => [d.now, d.next])].filter(Boolean); })); ok(new Set([...forms].map((f) => f.split('.')[0])).size === forms.size, 'and no key stream is used for two secrets'); w.stop(); }
{ const w = world(), st = kept(w), a = await w.client({ store: st }).create({ name: 'bo@ex.se', display: 'Bo', servers: S, passcode: '1234' }); await until(() => S.every((u) => a.outer.d[u]?.now), 'shares'); await a.save(); const o = a.outer, { salt, key } = a.pass; a.stop();
  const c = w.client({ store: st }); await c.open('1234'); ok(c.running && c.outer.ds === o.ds, 'it opens'); ok(!('salt' in c.outer), 'nothing of the mask is left in what is open'); c.stop();
  ok(await w.client({ store: st }).open('9999').then(() => false, (e) => e.code === 'passcode'), 'a wrong one: said by the servers only');
  const d = w.client({ store: st }); await d.open('1234'); await d.setPasscode('5678'); d.stop(); const e = w.client({ store: st }); await e.open('5678'); ok(e.running, 'a new passcode'); await e.setPasscode(''); e.stop(); const f = w.client({ store: st }); await f.open(); ok(f.running && !JSON.parse(st.m.get('outer')).salt, 'and none'); f.stop(); w.stop(); }
console.log(`${n - bad} of ${n} ok`); process.exit(bad ? 1 : 0);
