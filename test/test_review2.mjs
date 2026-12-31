// What code review 2 found, each as a test.
import * as X from './reviewers.mjs'; import { tester, call } from './world.mjs'; const T = tester(); const { M, P, A, B, S, C3, D4, until, sleep, texts, pair, mk, link, world, yes } = X, id = P.b64u;
const bodyIn = async (x, cid, who, kind, body) => { const c = x.S.convs[cid], cap = x.cap(c, c.gens[0]); await x.put(A, cap, [id(M.makeMsg(who, cap, { cid: P.unb64u(cid), g: 1, t: Date.now(), after: [], kind, body, form: c.gens[0].head?.form }).blob)]); };
await T.test('1: bodies that are not what they say', async () => {
  const w = world(), { a, b, cid } = await pair(w); for (const [k, v] of [['check1', 'x'], ['check1', '{"run":1}'], ['file', 'null'], ['file', '{}'], ['file', '{"name":"a","type":"","size":1,"data":5}'], ['file', '{"name":"a","type":"","size":-1,"key":"x"}'], ['next', '{"g":2,"out":7}'], ['next', '[]'], ['card', 'x'], ['head', '{}'], ['text', ''], ['other', 'x'], ['toString', 'x']]) await bodyIn(b, cid, b.me, k, v).catch(() => {});
  b.send(cid, 'text', 'after'); await until(() => texts(a, cid).includes('after'), 'after'); await sleep(300); T.ok(a.list()[0].msgs.length === 1, 'only the good one is there'); const c = w.client({ store: a.store }); await a.save(); a.stop(); await c.open(); T.ok(c.list()[0].msgs.length === 1, 'also after a restart'); w.stop();
});
await T.test('2, 7: guessing a passcode; nobody else is locked out', async () => {
  const w = world(), a = await mk(w, 'anna@ex.se'), s = w.s.get(A), q = (dev, ip) => call(s, 'whose', { dev, c: P.b64u(P.randomBytes(32)), sig: P.b64u(P.randomBytes(3373)) }, ip).then(() => 'TOLD', (e) => (e.code === 'again' ? 'ok' : e.code)), mine = id(M.devId(a.ds.publicKey));
  T.ok(await q(mine, 'x') === 'ok', 'an honest question'); for (let i = 0; i < 30; i++) await q(id(P.randomBytes(32)), 'x'); T.ok(await q(id(P.randomBytes(32)), 'x') === 'slow', 'the 31st guess gets no answer'); T.ok(await q(mine, 'x') === 'slow', 'nor does a right one: the answer tells nothing'); T.ok(await q(mine, 'y') === 'ok', 'another address is not touched');
  s.hit('x', mine); T.ok(await q(mine, 'x') === 'ok', 'a device that has opened from there before still does'); w.stop();
});
await T.test('whose device it is: told only to the device itself', async () => {
  const w = world(), a = await mk(w, 'anna@ex.se'), e = await mk(w, 'eve@ex.se'), code = (p) => p.then(() => 'TOLD', (x) => x.code), dev = M.devId(a.ds.publicKey), ask = async (u, sk, at = u, c) => { c ||= (await w.net(u, 'challenge', {})).c; return [c, id(M.sign(sk, 'whose', P.lp(at, P.unb64u(c), dev)))]; }, put = (u, [c, sig]) => w.net(u, 'whose', { dev: id(dev), c, sig });
  T.ok(await a.whose(A, a.ds) === a.outer.iid, 'the device itself is told'); T.ok(await code(w.net(A, 'whose', { dev: id(dev), c: P.b64u(P.randomBytes(32)), sig: P.b64u(P.randomBytes(3373)) })) === 'again', 'who only has seen its name is not'); T.ok(await code(put(A, await ask(A, e.ds.secretKey))) === 'sig', 'nor with a key of their own');
  T.ok(await code(put(A, await ask(A, a.ds.secretKey, B))) === 'sig', 'nor with what the device signed for another server'); const once = await ask(A, a.ds.secretKey); T.ok((await put(A, once)).iid === a.outer.iid && await code(put(A, once)) === 'again', 'and what was signed once is good once'); w.stop();
});
await T.test('3: both servers changed, and the new ones gone before a half is there', async () => {
  const w = world([A, B, C3, D4]), a = await mk(w, 'anna@ex.se'); w.hook = (u, op) => { if ((u === C3 || u === D4) && op === 'half') throw Object.assign(new Error('no answer'), { code: 'net' }); };
  await a.setMine({ servers: [C3, D4] }).catch(() => {}); await a.save(); a.stop(); w.hook = null; const b = w.client({ store: a.store }); await b.open(); T.ok(b.outer.servers.includes(C3), 'it opens, and has the new servers'); await until(() => Object.keys(b.outer.d).sort().join() === [C3, D4].join(), 'old halves are forgotten when the new are there', 15000); T.ok(true, 'old halves go when the new are there'); w.stop();
});
await T.test('5, 8: tickets from strangers', async () => {
  const w = world([A, B, C3]), { a, b, cid } = await pair(w), bc = M.readCard(b.cardBytes); let calls = 0; w.hook = (u) => { if (u === C3) calls++; };
  const mal = M.identity(P.randomBytes(32), 'mal@ex.se'), mc = M.makeCard(mal, 1, 'Mal', S), t = (m, c) => id(M.makeTicket(m, c, { r: P.randomBytes(16), g: 1, G: P.randomBytes(32), title: '', servers: [C3] }, bc)); for (let i = 0; i < 12; i++) await w.net(A, 'ticket', { iid: b.outer.iid, blob: t(mal, mc) });
  await until(() => b.list().length === 6, 'five'); await sleep(500); T.ok(b.list().length === 6, 'five from one person, no more'); T.ok(calls === 0, 'their server hears nothing before a yes'); for (const x of b.list()) if (x.request) b.accept(x.cid, false); await sleep(400); T.ok(calls === 0, 'nor after a no'); a.send(cid, 'text', 'there?'); await until(() => texts(b, cid).length === 1, 'x'); T.ok(true, 'and friends come through'); w.stop();
});
await T.test('8: a card that names a service on this machine', async () => { const w = world(), b = await mk(w, 'bob@ex.se'); b.outer.servers = ['https://one.example', 'https://two.example']; T.ok(!b.callable('http://127.0.0.1:631') && b.callable('https://x.example'), 'http is refused when my own servers are https'); b.outer.servers = S; w.stop(); });
await T.test('10: a full inbox', async () => {
  const w = world(), { a, b, cid } = await pair(w), c = await mk(w, 'cia@ex.se'); await sleep(300); await b.save(); b.stop(); for (const u of S) for (let i = 0; i < 500; i++) await w.net(u, 'ticket', { iid: b.outer.iid, blob: id(P.randomBytes(40)) }); a.addContact((await a.lookup('cia@ex.se')).card, 'lookup'); await a.setMembers(cid, [a.outer.iid, b.outer.iid, c.outer.iid], 'three');
  await sleep(3000); T.ok(!a.alarms.length, 'who is in already needs no invitation, so nothing is stuck'); a.send(cid, 'text', 'all three'); const b2 = w.client({ store: b.store }); await b2.open(); await until(() => texts(b2, cid).includes('all three'), 'the invitation comes later', 40000); T.ok(b2.list()[0].members.length === 3, 'the invitation comes when there is room'); w.stop();
});
await T.test('11, 22: "leave" in the older generation', async () => {
  const w = world(), a = await mk(w, 'anna@ex.se'), o = {}, ids = []; for (const n of ['bob', 'cia', 'dan']) { o[n] = await mk(w, n + '@ex.se'); w.know(a, o[n]); ids.push(a.addContact((await a.lookup(n + '@ex.se')).card, 'lookup')); } const cid = a.newConv(ids.slice(0, 2), 'G'); await yes(o.bob, cid); await yes(o.cia, cid);
  const net = o.bob.net; o.bob.net = async () => { throw Object.assign(new Error('x'), { code: 'net' }); }; o.bob.send(cid, 'leave', ''); await a.setMembers(cid, [a.outer.iid, ...ids]); await sleep(300); o.bob.net = net; await until(() => a.list()[0].members.length === 3, 'taken out', 40000); T.ok(!a.list()[0].members.includes(o.bob.outer.iid), 'who has left is taken out');
  await a.setMembers(cid, [...a.list()[0].members, o.bob.outer.iid]); await sleep(5000); T.ok(a.list()[0].members.length === 4, 'and can be added again'); w.stop();
});
await T.test('13: erased is erased', async () => {
  const w = world(), a = await mk(w, 'anna@ex.se', { tendMs: 500 }), st = w.store(); w.down.add(B); await a.tend(B).catch(() => {}); const ph = await link(w, a, 'Phone', { store: st }); await sleep(300); w.hook = async (u, op) => { if (u === B && op === 'half') await sleep(1200); }; w.down.delete(B); await until(() => ph.outer.d[B]?.next, 'half way', 30000);
  await a.block(id(M.devId(ph.ds.publicKey))); await until(() => ph.lost?.blocked, 'blocked', 20000); await sleep(2000); T.ok(st.m.size === 0 && !ph.R && !ph.me, 'nothing comes back to the disk or stays in memory'); w.stop();
});
await T.test('14: noise that a server puts in is not carried on', async () => {
  const w = world(), { a, b, cid } = await pair(w), c = a.S.convs[cid], addr = id(a.cap(c, c.gens[0]).addr), n = (u) => w.s.get(u).sql('SELECT n FROM boxes WHERE addr=?').get(addr).n; await sleep(800); const was = n(B); for (let i = 0; i < 9; i++) w.s.get(A).put(addr, P.randomBytes(i === 4 ? 10 : 300)); w.s.get(A).wake(); await sleep(3000); T.ok(n(B) === was, 'nothing of it at the other server'); await bodyIn(b, cid, b.me, 'text', 'only at A'); await until(() => n(B) > was, 'copied', 15000); T.ok(true, 'a real message is still carried'); w.stop();
});
await T.test('17: a paper device that a server has lost', async () => { const w = world(), a = await mk(w, 'anna@ex.se', { tendMs: 300 }); await a.makePaper(); T.ok(a.oldPapers().length === 0, 'a new one is good'); await sleep(300); w.add(A); await until(() => a.oldPapers().length === 1, 'told', 20000); T.ok(true, 'told when its half is gone'); w.stop(); });
await T.test('19: the second copy of a file, after a restart', async () => {
  const w = world(), { a, b, cid } = await pair(w); w.down.add(B); await until(() => a.status.get(B) === 'down', 'down', 20000); const mid = await a.sendFile(cid, 'x.bin', '', P.concatBytes(...Array.from({ length: 6 }, () => P.randomBytes(50_000)))); await sleep(300); T.ok(a.S.jobs.length === 1, 'noted'); await a.save(); a.stop(); w.down.delete(B);
  const a2 = w.client({ store: a.store }); await a2.open(); await until(() => !a2.S.jobs.length, 'copied', 30000); w.down.add(A); const m = await until(() => b.list()[0].msgs.find((x) => x.mid === mid), 'the message', 20000); T.ok((await b.fetchFile(cid, m)).length === 300_000, 'fetched from the second server alone'); w.stop();
});
await T.test('22: a message that comes late is unread', async () => {
  const w = world(), a = await mk(w, 'anna@ex.se'), ids = [], o = {}; for (const n of ['bob', 'cia']) { o[n] = await mk(w, n + '@ex.se'); w.know(a, o[n]); ids.push(a.addContact((await a.lookup(n + '@ex.se')).card, 'lookup')); } const cid = a.newConv(ids, 'G'); await yes(o.bob, cid); await yes(o.cia, cid);
  const net = o.cia.net; o.cia.net = async () => { throw Object.assign(new Error('x'), { code: 'net' }); }; o.cia.send(cid, 'text', 'early'); await sleep(200); o.bob.send(cid, 'text', 'late'); await until(() => texts(a, cid).length === 1, 'x'); a.markRead(cid); T.ok(a.list()[0].unread === 0, 'read'); o.cia.net = net; await until(() => texts(a, cid).length === 2, 'x', 20000); T.ok(a.list()[0].unread === 1, 'the late one is unread, though it stands above'); w.stop();
});
await T.test('read on a device whose clock is behind', async () => {
  const w = world(), { a, b, cid } = await pair(w), a2 = await link(w, a, 'Phone'); await until(() => a2.list()[0]?.ready, 'there'); a2.now = () => Date.now() - 90_000; b.send(cid, 'text', 'hej'); await until(() => texts(a, cid).length === 1 && texts(a2, cid).length === 1, 'x'); T.ok(a.list()[0].unread === 1, 'unread'); a2.markRead(cid); await until(() => a.list()[0].unread === 0, 'read here too'); T.ok(true, 'read on one device is read on the other'); w.stop();
});
T.end();
