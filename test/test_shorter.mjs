// Nobody shortens the life of a text at an honest server: not the other server through a reader who copies, not a member who lays it first for one day. node test_shorter.mjs
import { World, until, sleep, tester, texts, call } from './world.mjs'; import * as P from '../src/prims.mjs'; import * as M from '../src/proto.mjs';
const T = tester(), [A, B] = [1, 2].map((i) => 'http://127.0.0.1:931' + i), DAY = 86400_000, today = (c) => Math.floor(c.now() / DAY);
const real = (w, u, op, x) => call(w.s.get(u), op, x, 'here').catch((e) => e);
const row = (w, u, h) => w.s.get(u).sql('SELECT d.x, d.keep, length(d.data)=0 AS gone FROM blobs d WHERE d.hash=?').get(P.unb64u(h));
/** Anna has written while B was away; Bob has read it at A. */
const start = async () => {
  const w = new World(); w.add(A); w.add(B); const l = []; for (const n of ['anna', 'bob']) { const c = w.client({ poll: 200, tendMs: 1e9 }); await c.create({ name: n + '@ex.se', display: n, servers: [A, B], label: 'L' }); l.push(c); }
  const [a, b] = l; a.addContact(M.readCard(b.cardBytes), 'card'); b.addContact(M.readCard(a.cardBytes), 'card'); const cid = a.newConv([b.outer.iid], ''); await until(() => l.every((c) => c.list().find((x) => x.cid === cid)?.ready), 'ready'); await sleep(700);
  w.down.add(B); await sleep(400); a.send(cid, 'text', 'hello'); const m = Object.values(a.S.convs[cid].msgs).find((x) => x.body === 'hello'); await until(() => a.sent(cid, m) === 1, 'at A'); await until(() => texts(b, cid).includes('hello'), 'read'); return { w, a, b, cid, m };
};
await T.test('a reader copies from a server that says one day', async () => {
  const { w, a, b, m } = await start(); a.stop(); w.hook = async (u, op, x) => (u === A && op === 'get' && !x.self ? real(w, u, op, x).then((r) => ({ ...r, days: r.days.map(() => [1, 0]) })) : undefined);
  w.down.clear(); b.wake(); await until(() => row(w, B, m.h), 'copied', 20000); const r = row(w, B, m.h); T.ok(r.x - today(b) === 10 && r.keep === 0, 'the honest server gets all ten days, as a text: ' + (r.x - today(b))); w.stop();
});
await T.test('a member lays it first, for one day', async () => {
  const { w, a, b, cid, m } = await start(), blob = w.s.get(A).sql('SELECT data FROM blobs WHERE hash=?').get(P.unb64u(m.h)).data, c = b.S.convs[cid], cap = b.cap(c, c.gens[0]), lay = (n) => real(w, B, 'append', { rh: P.b64u(cap.rh), wpk: P.b64u(cap.wpk), blobs: [P.b64u(blob)], sigs: [P.b64u(M.signBlob(cap, blob))], days: [[n, 0, P.b64u(M.signDays(cap, blob, n, 0))]] });
  await lay(1); T.ok(row(w, B, m.h).x - today(b) === 1, 'laid for one day'); w.down.clear(); a.wake(); await until(() => row(w, B, m.h).x - today(b) > 1, 'the writer lays it', 25000).catch(() => {}); T.ok(row(w, B, m.h).x - today(b) === 10, 'then the writer\'s ten days count: ' + (row(w, B, m.h).x - today(b)));
  await lay(3); T.ok(row(w, B, m.h).x - today(b) === 10, 'and nobody makes it shorter'); a.stop(); b.stop(); w.pass(12); w.s.get(B).round(); for (let i = 0; i < 30; i++) w.s.get(B).round(true); T.ok(row(w, B, m.h).gone === 1, 'gone after its time'); await lay(10); T.ok(row(w, B, m.h).gone === 1, 'and what is gone stays gone'); w.stop();
});
await T.test('my file, carried from a server that says one day', async () => {
  const { w, a, b, cid } = await start(); w.hook = async (u, op, x) => (u === A && op === 'poll' ? real(w, u, op, x).then((r) => ({ ...r, news: r.news.map((n) => ({ ...n, days: n.days?.map((d) => d && [1, 1]) })) })) : undefined);
  await a.sendFile(cid, 'x.bin', '', new Uint8Array(300_000).fill(7)); const key = Object.values(a.S.convs[cid].msgs).filter((x) => x.kind === 'file').map((x) => JSON.parse(x.body))[0]; T.ok(key.at === A, 'the first copy is at A'); w.down.clear(); a.wake();
  const addr = P.b64u(M.fileCaps(P.unb64u(key.key)).addr), l = () => w.s.get(B).sql('SELECT x, keep FROM blobs WHERE addr=?').all(addr); await until(() => l().length === 2, 'carried', 40000); T.ok(l().every((r) => r.x - today(a) === 10 && r.keep === 0), 'the other server has it for ten days, as a file: ' + l().map((r) => [r.x - today(a), r.keep].join('/'))); w.stop();
});
T.end();
