// A new device is told on every other one, and a paper line that was used; also when whoever did it says nothing.
import { World, until, tester, sleep } from './world.mjs';
import * as M from '../src/proto.mjs'; import * as P from '../src/prims.mjs';
const T = tester(), A = 'http://127.0.0.1:8096', B = 'http://127.0.0.1:8097', C = 'http://127.0.0.1:8098', D = 'http://127.0.0.1:8099', S = [A, B], { b64u } = P, O = { tendMs: 150 };
const world = (l = S) => { const w = new World(); l.forEach((u) => w.add(u)); return w; };
const mk = (w, o = {}) => w.client({ ...O, ...o }).create({ name: 'anna@ex.se', display: 'Anna', servers: S, label: 'Laptop' });
const link = async (w, a, label, o = {}) => { await sleep(5); const x = w.client({ ...O, ...o }), { digits, done } = await a.linkStart(async () => true); await Promise.all([x.linkJoin({ name: a.me.name, digits, servers: a.outer.servers, label }), done]); return x; };
const said = (c) => c.news().map((x) => x.how + ' ' + x.label).sort().join();
const later = (w, servers = S) => { for (const u of servers) w.s.get(u).sql("UPDATE devs SET added=added-600000, seen=CASE WHEN seen>0 THEN seen-600000 ELSE 0 END").run(); };          // all that is there is ten minutes old

await T.test('a new device: the others say so, each until it is answered there', async () => {
  const w = world(), a = await mk(w), st = w.store(), ph = await link(w, a, 'Phone', { store: st }); await until(() => ph.devs?.[A]?.length === 2 && ph.devs?.[B]?.length === 2, 'the phone has both lists'); await sleep(400);
  T.ok(said(a) === '' && said(ph) === '', 'neither the one that added it nor the new one asks'); const tab = await link(w, a, 'Tablet'); await until(() => said(ph) === 'new Tablet', 'the phone says it'); T.ok(true, 'the third one says it'); await sleep(400); T.ok(said(a) === '' && said(tab) === '', 'and only that one');
  await ph.save(); ph.stop(); const p2 = w.client({ ...O, store: st }); await p2.open(); await until(() => said(p2) === 'new Tablet', 'after a new start'); T.ok(true, 'it is still there after a new start'); p2.told(p2.news()[0].id); T.ok(said(p2) === '', 'answered'); await p2.save(); p2.stop();
  const p3 = w.client({ ...O, store: st }); await p3.open(); await until(() => p3.devs?.[A] && p3.devs?.[B], 'lists'); await sleep(400); T.ok(said(p3) === '', 'and does not come back'); w.stop();
});
await T.test('a device added at one server only, and never written into my own store', async () => {
  const w = world(), a = await mk(w), ph = await link(w, a, 'Phone'); await until(() => ph.devs?.[B]?.length === 2, 'lists'); await sleep(10);
  const ds = P.sig.keygen(P.randomBytes(32)), id = b64u(M.devId(ds.publicKey)); await a.signedReq(B, 'add', { pk: b64u(M.pkBytes(ds.publicKey)), label: 'Chrome' });          // who has the paper line has all that this takes
  for (const [x, n] of [[a, 'the laptop'], [ph, 'the phone']]) { await until(() => said(x) === 'new Chrome', n); T.ok(x.devices().some((d) => d.id === id && d.unknown && !d.blocked), n + ' says it and has it in its list'); }
  a.setSelf('dev/' + id, { s: 'added', pk: '', label: 'Laptop' }); await sleep(400); T.ok(ph.news().length === 1 && a.news().length === 1, 'what is written into my store afterwards does not take it away');
  await ph.block(id); await until(() => !a.news().length && !ph.news().length, 'gone'); const r = w.s.get(B).sql('SELECT blocked FROM devs WHERE dev=?').get(id); T.ok(r.blocked > 0, 'it can be blocked, and is'); w.stop();
});
await T.test('a device that nobody knows can be blocked, before it is in my store', async () => {
  const w = world(), a = await mk(w); await sleep(10); const ds = P.sig.keygen(P.randomBytes(32)), id = b64u(M.devId(ds.publicKey)); await a.signedReq(A, 'add', { pk: b64u(M.pkBytes(ds.publicKey)), label: 'X' }); await until(() => a.news().length === 1, 'said');
  await a.block(id); T.ok(!a.news().length && w.s.get(A).sql('SELECT blocked FROM devs WHERE dev=?').get(id).blocked > 0 && a.devices().find((d) => d.id === id).blocked, 'blocked'); await T.throws(() => a.signedReq(A, 'devices2', {}, ds), /./, 'its key opens nothing'); w.stop();
});
await T.test('a block that no server hears is no block', async () => {
  const w = world(), a = await mk(w), ph = await link(w, a, 'Phone'), tab = await link(w, a, 'Tablet'), id = tab.myDev(), on = (u) => w.s.get(u).sql('SELECT blocked FROM devs WHERE dev=?').get(id).blocked > 0; await until(() => said(ph) === 'new Tablet' && ph.devs?.[B]?.length === 3, 'said'); w.down.add(A); w.down.add(B);
  T.ok(await ph.block(id) === 0 && said(ph) === 'new Tablet', 'nobody has heard it: 0, and the question stands'); await sleep(400); T.ok(said(ph) === 'new Tablet', 'still'); w.down.clear(); await until(() => on(A) && on(B) && !ph.news().length, 'later', 9000); T.ok(true, 'the servers are back: it is blocked by itself, and the question goes');
  const t2 = await link(w, a, 'Tablet 2'); await until(() => said(ph) === 'new Tablet 2' && ph.devs?.[B]?.length === 4, 'said'); w.down.add(B); T.ok(await ph.block(t2.myDev()) === 1 && !ph.news().length, 'one of two: 1'); w.stop();
});
await T.test('a block that no server heard is pressed when they are back, not left to the tidying every five minutes', async () => {
  const w = world(), a = await mk(w), ph = await link(w, a, 'Phone', { tendMs: undefined }), tab = await link(w, a, 'Tablet'), id = tab.myDev(), on = (u) => w.s.get(u).sql('SELECT blocked FROM devs WHERE dev=?').get(id).blocked > 0; await until(() => said(ph) === 'new Tablet' && ph.devs?.[B]?.length === 3, 'said');
  a.stop(); w.down.add(A); w.down.add(B); T.ok(await ph.block(id) === 0, 'nobody has heard it, and no other device of mine is there'); await sleep(5000); w.down.clear(); let t = 0; while (!(on(A) && on(B)) && t++ < 150) await sleep(100);
  T.ok(on(A) && on(B), 'blocked at both soon after they are back'); await sleep(300); T.ok(!ph.news().length, 'and the question goes'); w.stop();
});
await T.test('the paper line', async () => {
  const w = world(), a = await mk(w), ph = await link(w, a, 'Phone'); await sleep(10); const text = await a.makePaper(); await until(() => said(ph) === 'new Paper device', 'the phone tells of the paper'); await sleep(400); T.ok(said(a) === '', 'made here: not asked here'); ph.told(ph.news()[0].id);
  later(w); await sleep(400); T.ok(said(a) === '' && said(ph) === '', 'nobody has used it');
  const n = w.client(O); await n.usePaper(text, { label: 'New' }); await until(() => said(a) === 'new New,used Paper device' && said(ph) === 'new New,used Paper device', 'both say both'); T.ok(true, 'used: every other device says that, and the new device'); await sleep(400); T.ok(said(n) === '', 'the one that came by it asks nothing');
  for (const x of a.news()) a.told(x.id); T.ok(said(a) === '', 'answered'); await sleep(400); T.ok(said(a) === '', 'and stays so'); w.stop();
});
await T.test('a move to other servers: no device is news, the move is asked about', async () => {
  const w = world([A, B, C, D]), a = await mk(w), ph = await link(w, a, 'Phone'), tab = await link(w, a, 'Tablet'); await until(() => ph.news().length === 1, 'the tablet'); ph.told(ph.news()[0].id); await until(() => [a, ph, tab].every((x) => S.every((u) => x.devs?.[u]?.length === 3)), 'all lists');
  await a.setMine({ servers: [C, D] }); await until(() => [a, ph, tab].every((x) => x.outer.servers[0] === C && [C, D].every((u) => x.devs?.[u]?.length === 3)), 'all have moved', 20000); await sleep(600);
  T.ok([a, ph, tab].every((x) => said(x) === ''), 'no device is news: ' + [a, ph, tab].map(said).join(' / ')); T.ok(!a.moved() && ph.moved()?.to[0] === C && tab.moved(), 'the two that did not move ask about the move');
  const halves = (u) => w.s.get(u).sql('SELECT count(*) AS n FROM devs WHERE half IS NOT NULL').get().n; T.ok(ph.outer.d[A]?.now && tab.outer.d[B]?.now, 'and keep their way back until it is answered'); await ph.movedYes(); await tab.movedYes(); T.ok(!ph.moved() && !tab.moved(), 'answered');
  await until(() => halves(A) === 0 && halves(B) === 0 && [a, ph, tab].every((x) => !x.left().length), 'the old ones are empty', 20000); T.ok(true, 'then the old servers have no half of anybody'); await ph.save(); w.stop();
});
await T.test('who added it: a device that a blocked one has added is said to be so, and never the other way', async () => {
  const w = new World(); [A, B].forEach((u) => w.add(u)); let cut = null, deaf = false; const no = (url) => sleep(5).then(() => { throw Object.assign(new Error('no answer from ' + url), { code: 'net' }); });
  const own = (url, ...r) => (url === cut ? no(url) : w.net(url, ...r)), thief = (url, ...r) => (deaf && url === A ? no(url) : w.net(url, ...r)), mk = (net) => w.client({ net, tendMs: 300 });
  const link = async (from, x, label) => { const { digits, done } = await from.linkStart(async () => true); await Promise.all([x.linkJoin({ name: from.me.name, digits, servers: from.outer.servers, label }), done]); return x; };
  const sa = w.store(), a = await w.client({ net: own, store: sa, tendMs: 300 }).create({ name: 'anna@ex.se', display: 'Anna', servers: S, label: 'Laptop' }); await w.confirm(a);
  const ph = await link(a, mk(own), 'Phone'), tab = await link(ph, mk(own), 'Tablet'), st = await link(a, mk(thief), 'Stolen'), id = (l) => a.devices().find((d) => d.label === l)?.id, asks = (c) => c.news().map((x) => [x.label, x.how, x.by || '']).sort().join(' | ');
  await until(() => a.news().length === 1 && ph.news().length === 1 && tab.news().length === 1, 'asked'); T.ok(asks(a) === 'Tablet,new,' && asks(ph) === 'Stolen,new,', 'nobody is blocked: nothing is said about who added it ' + asks(a) + ' / ' + asks(ph)); await a.told(id('Tablet')); await ph.told(id('Stolen')); await tab.told(id('Stolen'));
  cut = B; deaf = true; await a.block(id('Stolen')); const second = await link(st, mk(thief), 'Second'), third = await link(second, mk(thief), 'Third'); cut = null;
  await until(() => a.news().length === 2 && ph.news().length === 2 && a.news().every((x) => x.by) && ph.news().every((x) => x.by), 'both are asked about').catch(() => {}); T.ok(asks(a) === 'Second,new,Stolen | Third,new,Stolen' && asks(ph) === asks(a), 'what the stolen one added, and what that added: both name the stolen one ' + asks(a) + ' / ' + asks(ph));
  for (const x of a.news()) await a.block(x.id); await until(() => (second.gone || second.lost) && (third.gone || third.lost), 'out'); await until(() => !ph.news().length, 'the phone need not ask').catch(() => {}); T.ok(!a.news().length && !ph.news().length, 'blocked on one, asked on none ' + asks(a) + asks(ph));
  // a device that was mine and answered for; then the one that added it is blocked
  await a.block(id('Phone')); await until(() => a.news().length === 1, 'the tablet again').catch(() => {}); T.ok(asks(a) === 'Tablet,by,Phone', 'the tablet came by the phone: asked once more ' + asks(a)); await sleep(700); T.ok(!tab.news().length && !tab.gone, 'the tablet does not ask about itself, and is not blocked by itself ' + asks(tab));
  await a.told(id('Tablet')); T.ok(!a.news().length, 'answered'); await a.save(); a.stop(); const a2 = w.client({ net: own, store: sa, tendMs: 300 }); await a2.open(); await sleep(900); T.ok(!a2.news().length, 'and stays so ' + asks(a2));
  // the thief lets my own devices do it: only a line in the self store, told to no server. Nobody is named, and the question comes all the same
  const ds = P.sig.keygen(P.randomBytes(32)), pk = M.pkBytes(ds.publicKey), hid = b64u(M.devId(ds.publicKey)); a2.setSelf('dev/' + hid, { s: 'added', pk: b64u(pk), label: 'Hidden' }); await until(() => tab.news().some((x) => x.label === 'Hidden'), 'the tablet asks'); T.ok(!tab.news().find((x) => x.label === 'Hidden').by, 'added by way of my own store: asked about, and nobody is cleared or named'); w.stop();
});
await T.test('who added it, and the paper line, and a move', async () => {
  const asks = (c) => c.news().map((x) => [x.label, x.how, x.by || '']).sort().join(' | ');
  // the paper line was made on a device that is blocked, and then it is used: that it was used is said, and a yes to the other question does not swallow it (Arti)
  const pw = world(), lap = await mk(pw), pho = await link(pw, lap, 'Phone'), text = await pho.makePaper(); await until(() => lap.news().some((x) => x.label === 'Paper device'), 'the paper is news'); for (const x of lap.news()) await lap.told(x.id, x.how); await lap.block(pho.myDev()); await until(() => asks(lap) === 'Paper device,by,Phone', 'by').catch(() => {}); T.ok(asks(lap) === 'Paper device,by,Phone', 'made on the phone: asked about ' + asks(lap));
  for (const s of pw.s.values()) if (s.sql && s.url) s.sql('UPDATE devs SET added=added-600000').run(); await pw.client(O).usePaper(text, { label: 'Thief' }); await until(() => lap.news().some((x) => x.how === 'used'), 'used').catch(() => {}); T.ok(/Paper device,used,Phone/.test(asks(lap)), 'used: that is what is said, and where it was made ' + asks(lap));
  const pid = lap.news().find((x) => x.label === 'Paper device').id; await lap.told(pid, 'by'); await sleep(400); T.ok(lap.news().some((x) => x.id === pid && x.how === 'used'), 'a yes to where it was made is no yes to its use'); await lap.told(pid, 'used'); T.ok(!lap.news().some((x) => x.id === pid), 'a yes to its use is'); pw.stop();
  // with another device of mine open, which reads my list at once and brings the servers in line: the one that added is the one that is written down
  const rw = world(), r1 = await mk(rw), r2 = await link(rw, r1, 'Laptop'); await until(() => r1.level?.size === 2 || r1.running, 'open'); await sleep(500); const r3 = await link(rw, r2, 'Tablet'); await r2.makePaper(); await sleep(900); const wrote = S.flatMap((u) => rw.s.get(u).sql("SELECT who FROM devs WHERE label IN ('Tablet', 'Paper device')").all().map((x) => x.who)); T.ok(wrote.length === 4 && wrote.every((x) => x === r2.myDev()), 'the laptop added a tablet and a paper line while the phone was open: the servers say the laptop ' + wrote.map((x) => (x === r1.myDev() ? 'PHONE' : x === r2.myDev() ? 'laptop' : '?')));
  { const down = r2.net; r2.net = (u, op, ...z) => (op === 'add' ? Promise.reject(Object.assign(new Error('no answer'), { code: 'net' })) : down(u, op, ...z)); const x = rw.client(), { digits, done } = await r2.linkStart(async () => true); await Promise.allSettled([x.linkJoin({ name: 'anna@ex.se', digits, servers: S, label: 'Ghost' }), done]); T.ok(!r2.devices().some((d) => d.label === 'Ghost'), 'a device that no server took does not stay in my list'); } rw.stop();
  // one server names nobody and the other one the thief, a while later: both words count
  const tw = world(), o1 = await mk(tw), o2 = await link(tw, o1, 'Phone'), o3 = await link(tw, o2, 'Tablet'), oid = o3.myDev(); tw.stop(); const st1 = tw.client({ ...O, tendMs: 1e9, store: o1.store }); st1.S = { ...o1.S, from: {} }; st1.outer = o1.outer; st1.devs = {}; const said1 = (u, by) => { st1.devs[u] = [{ dev: oid, label: 'Tablet', by }, { dev: o2.myDev(), label: 'Phone', blocked: 1, by: null }]; st1.cameFrom(u); };
  said1(A, null); const first = st1.cameBy(oid); said1(B, o2.myDev()); T.ok(first === null && st1.cameBy(oid) === 'Phone', 'the first server names nobody, the second the blocked one: it is named ' + [first, st1.cameBy(oid)]); clearTimeout(st1.saveT);
  // the phone moves everybody to other servers, and is blocked after that: the devices it only told the new servers of are not said to come from it
  const mw = world([A, B, C, D]), m1 = await mk(mw), m2 = await link(mw, m1, 'Phone'), m3 = await link(mw, m1, 'Tablet'); await until(() => m2.news().length, 'tablet'); for (const x of m2.news()) await m2.told(x.id, x.how); await m2.setMine({ servers: [C, D] }); await until(() => m1.moved() && m3.moved(), 'moved'); await m1.movedYes(); await m3.movedYes(); await until(() => [C, D].every((u) => (m1.devs[u] || []).length === 3), 'all are there'); for (const x of m1.news()) await m1.told(x.id, x.how); await m1.block(m2.myDev()); await sleep(1200); T.ok(!asks(m1), 'moved by the phone, not added by it: nothing is asked ' + asks(m1)); mw.stop();
});
await T.test('a stolen phone: what one has made oneself afterwards is not said to come from it', async () => {
  const w = world(), old = await mk(w), line = await old.makePaper(), stolen = old.myDev(); await sleep(300); const n = w.client({ ...O }); await n.usePaper(line, { label: 'New phone' }); await sleep(300); later(w);
  await n.block(stolen); await sleep(300); const say = () => n.news().map((x) => [x.label, x.how, x.by].join()).join(' '); T.ok(say() === '', 'the line that I came in by, typed here: ' + say());
  await n.makePaper(); await sleep(500); T.ok(say() === '', 'a line that I make now: ' + say()); await n.makePaper(); await sleep(500); T.ok(say() === '', 'and one more: ' + say());
  const third = await link(w, n, 'Computer'); await sleep(500); T.ok(say() === '', 'a computer that I add: ' + say()); const thief = w.client({ ...O }); await thief.usePaper(line, { label: 'Another' }).catch(() => {}); await sleep(500); T.ok(/Another,new/.test(say()), 'but one that comes by the old line is told of: ' + say()); void third; w.stop();
});
T.end();
