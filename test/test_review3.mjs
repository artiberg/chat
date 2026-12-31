// What the second code review found, each as a test.
import * as X from './reviewers.mjs'; import { tester, call } from './world.mjs'; const T = tester(), { M, P, A, B, S, C3, D4, until, sleep, texts, pair, mk, link, world, yes } = X, id = P.b64u;
const cut = (c) => { const n = c.net; c.net = async () => { throw Object.assign(new Error('x'), { code: 'net' }); }; return () => { c.net = n; }; };
const names = (c, cid) => c.list().find((x) => x.cid === cid).members.map((i) => (i === c.outer.iid ? 'me' : c.nameOf(i).split('@')[0])).sort().join();
const group = async (w, ...who) => { const a = await mk(w, 'anna@ex.se'), o = {}, ids = {}; for (const n of who) { o[n] = await mk(w, n + '@ex.se'); w.know(a, o[n]); ids[n] = a.addContact((await a.lookup(n + '@ex.se')).card, 'lookup'); } return { a, o, ids }; };
await T.test('2, 3: the guard', async () => {
  const w = world(), a = await mk(w, 'anna@ex.se'), s = w.s.get(A), q = (dev, ip) => call(s, 'whose', { dev, c: P.b64u(P.randomBytes(32)), sig: P.b64u(P.randomBytes(3373)) }, ip).then(() => 'TOLD', (e) => (e.code === 'again' ? 'ok' : e.code)), mine = id(M.devId(a.ds.publicKey)), r = () => id(P.randomBytes(32)), one = r();
  for (let i = 0; i < 99; i++) await q(one, 'x'); T.ok(await q(r(), 'x') === 'nodevice', 'one device that asks 99 times counts once'); s.hit('x', mine); for (let i = 0; i < 100; i++) await q(r(), 'x'); T.ok(await q(mine, 'x') === 'ok', 'after 100 guesses a known device still gets in'); for (let i = 0; i < 300; i++) await q(r(), 'x'); T.ok(await q(mine, 'x') === 'ok' && await q(r(), 'x') === 'slow', 'after 300 only one that has opened from there: a web page there cannot shut the owner out'); for (let i = 0; i < 300; i++) await q(r(), 'y'); T.ok(await q(mine, 'y') === 'slow', 'from another address with 300 wrong ones not that one either');
  for (let i = 0; i < 40; i++) await q(r(), `2001:db8:1:2:${i}::1`); T.ok(await q(r(), '2001:db8:1:2:ffff::9') === 'slow' && await q(r(), '2001:db8:1:3::9') === 'nodevice', 'IPv6: a home counts as one address'); w.stop();
});
await T.test('4: taken out on one device, two other changes on another', async () => {
  const w = world(), { a, o, ids } = await group(w, 'bob', 'cia', 'dan', 'eva'), cid = a.newConv([ids.bob, ids.cia], 'G'); await yes(o.bob, cid); await yes(o.cia, cid); const ph = await link(w, a, 'Phone'); await until(() => ph.list()[0]?.ready && ph.contacts().length === 4, 'phone');
  const back = cut(a); await a.setMembers(cid, a.list()[0].members.filter((i) => i !== ids.bob)); await ph.setMembers(cid, [...ph.list()[0].members, ids.dan]); await ph.setMembers(cid, [...ph.list()[0].members, ids.eva]); back();
  await until(() => names(a, cid) === 'cia,dan,eva,me' && names(ph, cid) === 'cia,dan,eva,me', 'all changes', 30000); T.ok(true, 'all three changes are kept'); a.send(cid, 'text', 'without Bob'); await sleep(1500); T.ok(!texts(o.bob, cid).includes('without Bob'), 'Bob reads no more');
  await a.setMembers(cid, [...a.list()[0].members, ids.bob]); await until(() => names(ph, cid) === 'bob,cia,dan,eva,me', 'back'); await sleep(4500); T.ok(names(a, cid) === 'bob,cia,dan,eva,me', 'added again, he stays'); const g = Math.max(...a.S.convs[cid].gens.map((x) => x.g)); await sleep(4500); T.ok(Math.max(...a.S.convs[cid].gens.map((x) => x.g)) === g, 'and nothing goes on by itself'); w.stop();
});
await T.test('10: "leave" with clocks that differ', async () => {
  const w = world(), { a, o, ids } = await group(w, 'bob', 'cia', 'dan'); o.bob.now = () => Date.now() - 120_000; o.cia.now = () => Date.now() + 300_000; const cid = a.newConv(Object.values(ids), 'G'); for (const n of ['bob', 'cia', 'dan']) await yes(o[n], cid);
  o.bob.send(cid, 'leave', ''); o.cia.send(cid, 'leave', ''); await until(() => names(a, cid) === 'dan,me', 'both out', 20000); T.ok(true, 'both have left'); await a.setMembers(cid, [...a.list()[0].members, ids.cia]); await sleep(5000); T.ok(names(a, cid) === 'cia,dan,me', 'the one ahead can be added again'); w.stop();
});
await T.test('the member list was open while somebody left', async () => { const w = world(), { a, o, ids } = await group(w, 'bob', 'cia', 'dan'), cid = a.newConv([ids.bob, ids.cia], 'G'); await yes(o.bob, cid); await yes(o.cia, cid); const seen = a.list()[0].members; o.bob.send(cid, 'leave', ''); await until(() => names(a, cid) === 'cia,me', 'left', 15000); await a.setMembers(cid, [...seen, ids.dan], undefined, seen); T.ok(names(a, cid) === 'cia,dan,me', 'Bob does not come back'); w.stop(); });
await T.test('5: a request over the limit waits', async () => {
  const w = world(), b = await mk(w, 'bob@ex.se'), bc = M.readCard(b.cardBytes), put = async (n) => { const mal = M.identity(P.randomBytes(32), n), mc = M.makeCard(mal, 1, n, S); for (let i = 0; i < 5; i++) await w.net(A, 'ticket', { iid: b.outer.iid, blob: id(M.makeTicket(mal, mc, { r: P.randomBytes(16), g: 1, G: P.randomBytes(32), title: '', servers: S }, bc)) }); };
  for (let i = 0; i < 10; i++) await put(`m${i}@ex.se`); await until(() => b.list().length === 50, 'fifty'); const a = await mk(w, 'anna@ex.se'), cid = a.newConv([a.addContact(bc, 'card')]); await until(() => b.alarms.some((x) => /More requests/.test(x.text)), 'told'); T.ok(b.list().length === 50, 'fifty are shown, and it is said');
  b.accept(b.list()[0].cid, false); await until(() => b.list().some((x) => x.cid === cid), 'the next one', 15000); T.ok(true, 'one declined, and the real one comes'); w.stop();
});
await T.test('7: written before a move was heard of', async () => {
  const w = world([A, B, C3, D4]), a = await mk(w, 'anna@ex.se'), bob = await mk(w, 'bob@ex.se'), ph = await link(w, a, 'Phone'); await sleep(500); const back = cut(ph); ph.addContact(M.readCard(bob.cardBytes), 'card'); await a.setMine({ servers: [C3, D4] }); await until(() => a.status.get(C3) === 'up', 'moved'); await sleep(500); back(); await until(() => a.contacts().length === 1, 'the contact', 30000); T.ok(true, 'it comes to the others'); w.stop();
});
await T.test('8: one new server is not enough', async () => {
  const w = world([A, B, C3, D4]), a = await mk(w, 'anna@ex.se'); let on = true; w.hook = (u, op) => { if (on && u === D4 && op !== 'info') throw Object.assign(new Error('x'), { code: 'net' }); }; const go = a.setMine({ servers: [C3, D4] }); await go; await until(() => a.outer.d[C3]?.now, 'a half at C', 15000); await sleep(500); T.ok(a.outer.d[A] && a.outer.d[B], 'the old halves are still here'); on = false; await until(() => !a.outer.d[A] && !a.outer.d[B] && a.outer.d[D4]?.now, 'later', 40000); T.ok(true, 'and go when both are there'); w.stop();
});
await T.test('9: read on the phone, the laptop opened later', async () => {
  const w = world(), { a, b, cid } = await pair(w), ph = await link(w, a, 'Phone'); await until(() => ph.list()[0]?.ready, 'phone'); await a.save(); a.stop(); for (const t of ['1', '2', '3']) b.send(cid, 'text', t); await until(() => ph.list()[0].unread === 3, 'three'); ph.markRead(cid); await sleep(500);
  const a2 = w.client({ store: a.store }); await a2.open(); await until(() => texts(a2, cid).length === 3, 'there'); await sleep(300); T.ok(a2.list()[0].unread === 0, 'nothing unread'); b.send(cid, 'text', '4'); await until(() => a2.list()[0].unread === 1, 'one'); T.ok(true, 'a new one is'); w.stop();
});
await T.test('11: news from one server do not disturb the others', async () => {
  const w = world([A, B, C3, D4]), a = await mk(w, 'anna@ex.se'), b = await mk(w, 'bob@ex.se'), m = await mk(w, 'mal@ex.se', { servers: [C3, D4] }); const cm = m.newConv([m.addContact((await m.lookup('bob@ex.se')).card, 'lookup')]); await yes(b, cm); const cid = a.newConv([a.addContact(M.readCard(b.cardBytes), 'card')]); await yes(b, cid);
  w.hook = async (u, op) => { if (op === 'poll' && S.includes(u)) await sleep(80); }; let on = true; (async () => { while (on) { m.send(cm, 'text', 'x'); await sleep(40); } })(); await sleep(500); a.send(cid, 'text', 'hej'); await until(() => texts(b, cid).includes('hej'), 'it comes', 6000); on = false; T.ok(true, 'a message comes though another talks without end'); w.stop();
});
await T.test('14: one server cannot make a device erase itself', async () => {
  const w = world(), a = await mk(w, 'anna@ex.se'); await a.save(); a.stop(); w.add(B); w.hook = (u, op) => { if (u === A && op === 'unlock') throw Object.assign(new Error('this device is blocked'), { code: 'blocked', proof: null }); }; const c = w.client({ store: a.store }); await c.open().then(() => T.ok(false, 'opened?'), () => {}); T.ok(a.store.m.size > 0, 'one says blocked, one is empty: nothing erased');
  w.hook = null; const o = w.client(); await o.create({ name: 'ett@ex.se', display: 'E', servers: [A], label: 'x' }); await o.isBlocked(A, null).catch(() => {}); T.ok(!o.lost && o.store.m.size > 0, 'nor by the word of an only server'); w.stop();
});
await T.test('21: a ticket goes when my other devices can know of it', async () => {
  const w = world(), b = await mk(w, 'bob@ex.se'), a = await mk(w, 'anna@ex.se'); let on = true; const n = () => S.reduce((x, u) => x + w.s.get(u).sql("SELECT count(*) AS n FROM blobs WHERE addr LIKE 'inbox:%'").get().n, 0); const net = b.net; b.net = async (u, op, ...x) => { if (on && op === 'selfput') throw Object.assign(new Error('x'), { code: 'net' }); return net(u, op, ...x); }; a.newConv([a.addContact(M.readCard(b.cardBytes), 'card')]);
  await until(() => b.list().length === 1, 'the request'); await sleep(3000); T.ok(n() === 2, 'not before'); on = false; await until(() => n() === 0, 'gone', 30000); T.ok(true, 'and then it does'); w.stop();
});
await T.test('23, 24: a wrong clock is told; "next" from a member', async () => {
  const w = world(), a = await w.client({ now: () => Date.now() - 1200_000 }).create({ name: 'sen@ex.se', servers: S, label: 'x' }); await until(() => a.alarms.some((x) => /20 minutes behind/.test(x.text)), 'told'); T.ok(true, 'a clock 20 minutes behind is told');
  const { a: c, b, cid } = await pair(w); b.send(cid, 'next', JSON.stringify({ g: 9, out: [c.outer.iid] })); b.send(cid, 'text', 'x'); await until(() => texts(c, cid).length === 1, 'x'); T.ok(!c.list()[0].out && c.list()[0].msgs.length === 1, 'nothing is shown of a "next" from somebody else'); w.stop();
});
T.end();
