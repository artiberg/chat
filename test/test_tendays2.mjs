// Ten days, what broke it: a wrong clock when the app opens, a server that never comes back, two devices of the creator at once, heads from an older page. node test_tendays2.mjs [PART...]
import { World, until, sleep, tester, texts } from './world.mjs'; import * as M from '../src/proto.mjs'; import * as P from '../src/prims.mjs';
const T = tester(), [A, B] = [6, 7].map((i) => 'http://127.0.0.1:809' + i), form = 3, worlds = [];
async function start(names = ['anna', 'bob'], title = '') {
  const w = new World(); worlds.push(w); w.add(A); w.add(B); const mk = async (n) => { const c = w.client({ poll: 200, tendMs: 1e9 }); await c.create({ name: n + '@ex.se', display: n, servers: [A, B], label: 'L' }); return c; }, l = await Promise.all(names.map(mk));
  w.know(...l); const cid = l[0].newConv(l.slice(1).map((c) => c.outer.iid), title); for (const c of l.slice(1)) { await until(() => c.list().length, 'asked'); await c.accept(cid, true); await until(() => c.list()[0].ready, 'ready'); } return { w, cid, l };
}
const both = (w, cid, n) => until(() => [A, B].every((u) => w.talk(u) === n), n + ' blobs at both'), alive = (w, u) => w.talk(u);
const see = (c, cid, ...want) => until(() => texts(c, cid).join('|') === want.join('|'), 'texts ' + want.join('|') + ' not ' + texts(c, cid).join('|')), days = (c, n) => until(() => c.srvDay() === Math.floor((Date.now() + n * 86400_000) / 86400_000), 'the day is told'), lost = (c) => c.list()[0].lost.length, wait = async () => { const t = performance.now(); for (let i = 0; i < 14; i++) await sleep(50); await sleep(3 * (performance.now() - t - 700)); };
const newDevice = async (w, c) => { const paper = await c.makePaper(), n = w.client({ poll: 200, tendMs: 1e9 }); n.off = c.off || 0; n.now = () => Date.now() + n.off; await n.usePaper(paper, { label: 'New' }); return n; };

const PARTS = {
  async jump() { // written without a network; the app is closed; when it opens again its clock is wrong, and the first server has not answered yet
    for (const d of [30, -30]) { const { w, cid, l: [a, b] } = await start(); await both(w, cid, 1); w.down.add(A); w.down.add(B); a.send(cid, 'text', 'wait for me'); await sleep(300); await a.save(); a.stop(); w.down.clear(); const n = w.client({ store: a.store, poll: 200, tendMs: 1e9 }); n.off = d * 86400_000; n.now = () => Date.now() + n.off; await n.open(); await sleep(1500); const m = n.list()[0].msgs.find((x) => x.body === 'wait for me'); T.ok(texts(b, cid).join() === 'wait for me' && !m?.unsent, `clock ${d} days wrong at the start: what was written an hour ago is sent. Bob: ${texts(b, cid)}; unsent: ${m?.unsent}`); }
  },
  async phantom() { // a text that nobody has read here goes after its ten days: it does not count as an unread one of that day for ever (a random walk found it, 28 Dec)
    const { w, cid, l: [a, b, c, d] } = await start(['anna', 'bob', 'cia', 'dan']); d.send(cid, 'leave', ''); await until(() => b.list()[0]?.members.length === 3 && b.list()[0].unread, 'Bob hears it'); await wait(); b.markRead(cid); const n = b.list()[0].theirs; T.ok(n > 0 && b.list()[0].unread === 0, 'read: ' + n + ' line that stays');
    a.send(cid, 'text', 'never read'); await see(b, cid, 'never read'); T.ok(b.list()[0].unread === 1, 'one unread'); for (const k of [6, 6]) { w.pass(k); await wait(); } await until(() => texts(b, cid).length === 0, 'it is gone'); T.ok(b.list()[0].theirs === n && b.list()[0].unread === 0, 'and nothing is unread: ' + b.list()[0].unread);
    a.send(cid, 'text', 'read'); a.send(cid, 'text', 'read too'); await until(() => b.list()[0].unread === 2, 'two'); b.markRead(cid); for (const k of [6, 6]) { w.pass(k); await wait(); } await until(() => texts(b, cid).length === 0, 'gone too'); T.ok(b.list()[0].unread === 0, 'nor when read ones go: ' + b.list()[0].unread);
  },
  async onedown() { // one of the two servers never comes back; the app is opened each week
    const { w, cid, l: [a, b] } = await start(); await both(w, cid, 1); w.down.add(B); for (let i = 1; i <= 10; i++) { w.pass(7); await days(a, 7 * i); await a.renew(true).catch(() => {}); } T.ok(alive(w, A) >= 1, 'after 70 days with one server the head is still at the other: ' + alive(w, A));
  },
  async twins() { // 70 quiet days; both of the creator's devices are opened at the same moment
    const { w, cid, l: [a, b] } = await start(['anna', 'bob'], 'G'); await both(w, cid, 1); const p = await newDevice(w, a); await until(() => p.list()[0]?.ready, 'phone'); w.pass(70); for (const c of [a, p, b]) await days(c, 70); await sleep(300); await Promise.all([a.renew(true), p.renew(true)]); await sleep(3000); const cur = (c) => c.current(c.S.convs[cid]).key, gens = (c) => c.S.convs[cid].gens.length;
    T.ok(new Set([a, p, b].map(cur)).size === 1, `all three are in the same generation (${[a, p, b].map(gens)} generations)`); a.send(cid, 'text', 'from a'); await sleep(900); p.send(cid, 'text', 'from p'); await sleep(900); b.send(cid, 'text', 'from b'); await sleep(900); T.ok([a, p, b].every((c) => [...texts(c, cid)].sort().join() === 'from a,from b,from p'), 'and read each other: ' + [a, p, b].map((c) => texts(c, cid).join('+')).join(' | ')); await Promise.all([a.renew(true), p.renew(true)]); await sleep(800); T.ok(gens(a) <= 3, 'and it rests: ' + gens(a));
  },
  async upgrade() { // heads that an older page has read: their blob is not noted. Both devices of the creator start with the new page at once
    const { w, cid, l: [a, b] } = await start(['anna', 'bob'], 'G'); await both(w, cid, 1); const p = await newDevice(w, a); await until(() => p.list()[0]?.ready, 'phone'); a.send(cid, 'text', 'before'); await see(p, cid, 'before'); await see(b, cid, 'before'); for (const c of [a, p, b]) for (const g of c.S.convs[cid].gens) delete g.head.b;
    await Promise.all([a.renew(true), p.renew(true), b.renew(true)]); await sleep(3000); const cur = (c) => c.current(c.S.convs[cid]).key; T.ok(new Set([a, p, b].map(cur)).size === 1, 'the same generation: ' + [a, p, b].map((c) => c.S.convs[cid].gens.length)); a.send(cid, 'text', 'after'); await sleep(900); b.send(cid, 'text', 'too'); await sleep(900); T.ok([a, p, b].every((c) => texts(c, cid).join() === 'before,after,too'), 'nothing is lost: ' + [a, p, b].map((c) => texts(c, cid).join('+')).join(' | '));
  },
};
const want = process.argv.slice(2); await Promise.all(Object.entries(PARTS).filter(([k]) => !want.length || want.includes(k)).map(async ([k, f]) => { try { await f(); } catch (e) { T.ok(false, k + ': ' + e.message); } })); for (const w of worlds) w.stop(); T.end();
