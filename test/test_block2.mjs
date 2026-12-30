// Blocking a person, the hard cases: what a sender can make up, a new device that does not know what I wrote long ago, a phone that sleeps, groups that are mine, people who ask again and again. (The plain ones: test_block.)
import { World, until, tester, texts, sleep } from './world.mjs'; import { Server } from '../src/server.mjs'; import * as M from '../src/proto.mjs'; import * as P from '../src/prims.mjs'; const T = tester();
const setup = (servers = ['http://127.0.0.1:22496', 'http://127.0.0.1:22497']) => {
  const w = new World(), S = servers.map((u) => w.add(u)); const mk = async (n, o = {}, srv = S) => { const c = w.client(o); await c.create({ name: n + '@ex.se', display: n, servers: srv, label: 'one' }); await w.confirm(c); return c; }, know = async (a, ...l) => { for (const b of l) a.addContact((await a.lookup(b.me.name)).card, 'lookup'); };
  const link = async (a, label = 'two', o = {}) => { const t = w.client(o), d = await a.linkStart(async () => true); await t.linkJoin({ name: a.me.name, digits: d.digits, servers: a.outer.servers, label }); return t; }; return { w, S, mk, know, link };
};
const id = (c) => c.outer.iid, has = (c, cid) => c.list().find((x) => x.cid === cid && !x.declined), I = id;
await T.test('a group where I have never written, and a message that says that there was more', async () => {
const { w, mk, know } = setup(), anna = await mk('anna'), eve = await mk('eve'), carl = await mk('carl'); for (const [a, b] of [[anna, eve], [eve, anna], [eve, carl], [anna, carl], [carl, anna], [carl, eve]]) await know(a, b);
const mark = (cid, body) => { const c = eve.S.convs[cid], g = eve.current(c), t = Date.now(), m = M.makeMsg(eve.me, eve.cap(c, g), { cid: P.unb64u(cid), g: g.g, t, after: [P.randomBytes(32)], times: [t - 12 * 86400_000], kind: 'text', body }); eve.post(g.key, m.blob, true, false); };

  const plain = eve.newConv([id(anna), id(carl)], 'Plain'), trick = eve.newConv([id(anna), id(carl)], 'Trick'); eve.send(plain, 'text', 'x'); mark(trick, 'marked'); await until(() => texts(anna, plain).length && texts(anna, trick).includes('marked'), 'both');
  T.ok(![plain, trick].some((x) => Object.values(anna.S.convs[x].msgs).some((m) => m.from === id(anna))), 'I have never written in either');
  anna.shun(id(eve), true); await sleep(500); T.ok(!has(anna, plain), 'blocked: the honest group is gone'); T.ok(!has(anna, trick), 'and so is the marked one');
  await eve.setMembers(trick, [id(eve), id(anna), id(carl)], 'you cannot get rid of me'); await sleep(300); eve.send(trick, 'text', 'still here'); await until(() => texts(anna, trick).includes('still here'), 'x', 3000).catch(() => {});
  T.ok(!texts(anna, trick).includes('still here'), 'what she writes after the block does not reach me: ' + JSON.stringify([has(anna, trick)?.title, ...texts(anna, trick)]));

w.stop();
});
await T.test('what I wrote to her, that had not left when I blocked her', async () => {
  const { w, mk, know } = setup(), anna = await mk('anna'), eve = await mk('eve'); await know(anna, eve); await know(eve, anna); const cid = eve.newConv([id(anna)], ''); await until(() => anna.list().find((x) => x.cid === cid)?.ready, 'open'); anna.send(cid, 'text', 'before'); await until(() => texts(eve, cid).includes('before'), 'before');
  const net = anna.net; let down = true; anna.net = async (u, op, b, ...z) => { if (down && op === 'append' && b.rh) throw Object.assign(new Error('no answer'), { code: 'net' }); return net.call(anna, u, op, b, ...z); };
  anna.send(cid, 'text', 'forgive me'); await sleep(300); anna.shun(id(eve), true); await sleep(300); down = false; anna.wake(); await sleep(3000); T.ok(!texts(eve, cid).includes('forgive me'), 'blocked: it does not go');
  anna.shun(id(eve), false); anna.wake(); await until(() => texts(eve, cid).includes('forgive me'), 'x', 9000).catch(() => {}); T.ok(texts(eve, cid).includes('forgive me'), 'let in again: it goes'); w.stop();
});
await T.test('the limit of twenty holds for those too', async () => {
const { w, mk, know } = setup(), anna = await mk('anna'), eve = await mk('eve'), carl = await mk('carl'); for (const [a, b] of [[anna, eve], [eve, anna], [eve, carl], [anna, carl], [carl, anna], [carl, eve]]) await know(a, b);
const mark = (cid, body) => { const c = eve.S.convs[cid], g = eve.current(c), t = Date.now(), m = M.makeMsg(eve.me, eve.cap(c, g), { cid: P.unb64u(cid), g: g.g, t, after: [P.randomBytes(32)], times: [t - 12 * 86400_000], kind: 'text', body }); eve.post(g.key, m.blob, true, false); };

  const n = 60, l = []; for (let i = 0; i < n; i++) { const x = eve.newConv([id(anna)], ''); l.push(x); if (true) mark(x, 'hi'); else eve.send(x, 'text', 'hi'); if (i % 10 === 9) await until(() => l.every((y) => anna.S.convs[y]?.deleted), 'read', true ? 8000 : 1500).catch(() => {}); }
  await sleep(1500); const got = l.map((x) => has(anna, x)).filter(Boolean); T.ok(got.filter((x) => !x.request).length <= 20, `${n} chats from a contact in a few seconds: ${got.filter((x) => !x.request).length} open by themselves, ${got.filter((x) => x.request).length} ask first`);

w.stop();
});
await T.test('a new device knows where I wrote more than ten days ago', async () => {
const { w, mk, know, link } = setup();
const anna = await mk('anna'), eve = await mk('eve'), carl = await mk('carl'); for (const [a, b] of [[anna, eve], [eve, anna], [eve, carl], [anna, carl], [carl, anna], [carl, eve]]) await know(a, b); const me = id(anna);
const old = eve.newConv([me, id(carl)], 'Never wrote here'), mine = eve.newConv([me, id(carl)], 'I write here'); eve.send(old, 'text', 'x'); await until(() => texts(anna, old).length && has(anna, mine)?.ready, 'old'); anna.send(mine, 'text', 'I am in'); await until(() => texts(eve, mine).length, 'in');
const l = []; for (let i = 0; i < 22; i++) { const x = carl.newConv([me], 'Task ' + i); carl.send(x, 'text', 'done with ' + i); l.push(x); await until(() => texts(anna, x).length, 't' + i); anna.send(x, 'text', 'thanks'); await until(() => texts(carl, x).length === 2, 'a' + i); }
T.ok(l.every((x) => !has(anna, x).request), '22 chats from Carl, each answered: none asks first'); w.pass(6); await sleep(1500); w.pass(6); await sleep(2500);
T.ok(l.every((x) => !texts(anna, x).length), 'twelve days later'); const two = await link(anna); await until(() => l.every((x) => has(two, x)?.ready) && has(two, mine)?.ready, 'the new device', 20000);
const next = carl.newConv([me], 'Task 22'); carl.send(next, 'text', 'the house is on fire'); await until(() => has(anna, next), 'next'); await sleep(1500);
T.ok(!has(two, next)?.request, 'the next chat from Carl opens on my new device'); T.ok(!has(anna, next)?.request && texts(anna, next).length > 0, 'and on the old one');
const how = 'new'; const dev = how === 'new' ? two : anna; dev.shun(id(eve), true); await sleep(1500);
T.ok(!has(dev, old), `I block Eve on my ${how} device: the group where I have never written is gone`); T.ok(!!has(dev, mine), 'and the one where I wrote is still there'); T.ok(!!has(anna, mine), 'also on my old device');
w.stop();
});
await T.test('a group that I leave after the block', async () => {
const { w, mk, know } = setup(); const anna = await mk('anna'), eve = await mk('eve'), carl = await mk('carl'); for (const [a, b] of [[anna, eve], [eve, anna], [eve, carl], [anna, carl], [carl, anna], [carl, eve]]) await know(a, b);
const g = eve.newConv([I(anna), I(carl)], 'Fam'); await until(() => has(anna, g)?.ready, 'g'); anna.send(g, 'text', 'hello'); await until(() => texts(eve, g).length, 'hello'); anna.shun(I(eve), true); await sleep(200); anna.send(g, 'leave', ''); await until(() => has(anna, g)?.out || !eve.current(eve.S.convs[g]).head.members.includes(I(anna)), 'out', 9000); await sleep(800);
T.ok(has(anna, g)?.out !== false, 'I have left: ' + JSON.stringify({ shown: !!has(anna, g), out: has(anna, g)?.out }));
await eve.setMembers(g, [I(eve), I(carl), I(anna)], 'You are back'); await sleep(600); eve.send(g, 'text', 'did you think so'); await sleep(1500); T.ok(!texts(anna, g).includes('did you think so'), 'she takes me in again: I see nothing of it: ' + JSON.stringify([has(anna, g)?.title, has(anna, g)?.out, texts(anna, g)]));
w.stop();
});
await T.test('a phone that sleeps does not ring for them', async () => {
const { w, S, mk, know, link } = setup(); let rang = 0;
for (const u of S) w.s.set(u, new Server(':memory:', u, { push: { gap: 0, hold: 300, retry: 100, send: async () => { rang++; return 201; } } }));
const bob = await mk('bob', { ringWait: [50, 100] }), mal = await mk('mal'); await know(mal, bob); const x = mal.newConv([id(bob)]); await until(() => has(bob, x), 'request'); bob.accept(x, true); await until(() => has(bob, x)?.ready, 'ready');
const phone = await link(bob, 'phone', { ringWait: [50, 100] }); await until(() => has(phone, x)?.ready, 'phone'); await phone.pushOn({ endpoint: 'https://web.push.apple.com/abc' }); await sleep(1000); await phone.save(); const st = phone.store; phone.stop(); await sleep(500);
mal.send(x, 'text', 'before'); await sleep(1200); T.ok(rang > 0, 'before the block it rings'); bob.shun(id(mal), true); await bob.pushAll(); await sleep(1500); rang = 0; for (let i = 0; i < 4; i++) { mal.send(x, 'text', 'after ' + i); await sleep(900); } T.ok(rang === 0, `blocked on the computer: the phone rings ${rang} times for four messages`);
const p2 = w.client({ store: st, ringWait: [50, 100] }); await p2.open(); await sleep(2500); T.ok(!has(p2, x), 'the app is opened on the phone: nothing of his'); rang = 0; mal.send(x, 'text', 'later'); await sleep(1200); T.ok(rang === 0, 'and from then on it is quiet'); w.stop();
});
await T.test('a group of my own', async () => {
const { w, mk, know } = setup(); const anna = await mk('anna'), eve = await mk('eve'), carl = await mk('carl'), dan = await mk('dan'); for (const c of [eve, carl, dan]) { await know(anna, c); await know(c, anna); }
const g = anna.newConv([I(eve), I(carl)], 'Mine'); await until(() => has(eve, g)?.ready && has(carl, g)?.ready, 'g'); anna.shun(I(eve), true); await sleep(300); T.ok(!!has(anna, g), 'my group stays'); carl.send(g, 'text', 'from Carl'); eve.send(g, 'text', 'from Eve'); await until(() => texts(anna, g).length === 2, 'both').catch(() => {}); T.ok(texts(anna, g).includes('from Carl'), 'Carl is heard'); 
let no = ''; try { await anna.setMembers(g, [I(anna), I(eve), I(carl), I(dan)], 'Renamed'); } catch (e) { no = e.message; } await until(() => has(dan, g)?.title === 'Renamed', 'dan').catch(() => {}); T.ok(has(dan, g)?.title === 'Renamed' && !no, 'I can still take in and rename ' + no);
await anna.setMembers(g, [I(anna), I(carl), I(dan)]); await sleep(1200); anna.send(g, 'text', 'without her'); await sleep(800); T.ok(!texts(eve, g).includes('without her') && texts(carl, g).includes('without her'), 'and take her out');
const h = anna.newConv([I(carl), I(dan)], 'Three'); await until(() => has(carl, h)?.ready && has(dan, h)?.ready, 'h'); carl.send(h, 'text', 'the key is under the mat'); await until(() => texts(anna, h).length, 'mat'); anna.shun(I(dan), true); await sleep(200); T.ok(!!has(anna, h), 'Dan is blocked: the group stays'); carl.send(h, 'leave', ''); await until(() => anna.current(anna.S.convs[h]).head.members.length === 2, 'left', 9000); T.ok(!!has(anna, h), 'Carl leaves: my own group, and what Carl wrote there, is still in my list');
w.stop();
});
await T.test('three times no', async () => {
const { w, mk, know } = setup(); const anna = await mk('anna'), carl = await mk('carl'); await know(anna, carl); await know(carl, anna);
for (let i = 0; i < 20; i++) carl.newConv([id(anna)]); await until(() => anna.list().length === 20, '20'); let no = 0; for (let i = 0; i < 12; i++) { const x = carl.newConv([id(anna)], 'n' + i); await until(() => has(anna, x)?.request, 'ask', 2500).then(() => { no++; anna.accept(x, false); }).catch(() => {}); await sleep(100); }
T.ok(no <= 3, `asked ${no} times, and each time I said no`); w.stop();
});
await T.test('requests that I block do not fill the queue, and unblocking', async () => {
  const { w, S, mk, know } = setup(), anna = await mk('anna'), to = M.readCard(anna.cardBytes), ask = async (x, card, r, g = 1) => { const blob = P.b64u(M.makeTicket(x, card, { r, g, G: P.randomBytes(32), title: 'x', servers: S }, to)); for (const u of S) await w.net(u, 'ticket', { iid: id(anna), blob }); }, somebody = (n) => { const x = M.identity(P.randomBytes(32), n); return [x, M.makeCard(x, 1, 'S', S)]; };
  for (let i = 0; i < 10; i++) { const [x, card] = somebody(`s${i}@nowhere.example`); for (let k = 0; k < 5; k++) await ask(x, card, P.randomBytes(16)); await until(() => anna.list().filter((y) => y.request && y.creator === P.b64u(x.iid)).length === 5, 's' + i); anna.shun(P.b64u(x.iid), true); }
  T.ok(anna.list().filter((x) => !x.declined).length === 0, 'ten strangers with five requests each, all blocked: the list is empty'); const [z, zc] = somebody('new@ex.se'); await ask(z, zc, P.randomBytes(16)); await until(() => anna.list().some((x) => x.creator === P.b64u(z.iid)), 'new', 6000).catch(() => {}); T.ok(anna.list().some((x) => x.creator === P.b64u(z.iid) && x.request), 'somebody new comes in');
  // a chat of two, blocked; a part with a third person in it does not open it; after Unblock what waited comes
  const eve = await mk('eve'), carl = await mk('carl'); await know(anna, eve); await know(eve, anna, carl); await know(carl, eve); const c2 = eve.newConv([id(anna)]); eve.send(c2, 'text', 'one'); await until(() => texts(anna, c2).length, 'one'); anna.send(c2, 'text', 'yes'); anna.shun(id(eve), true); T.ok(!anna.S.self['block/' + id(eve)].v.stay.length && !has(anna, c2), 'a chat of two goes, though I wrote there');
  await eve.setMembers(c2, [id(eve), id(anna), id(carl)], 'three now').catch(() => {}); await sleep(1500); eve.send(c2, 'text', 'with Carl'); await sleep(800); T.ok(!has(anna, c2), 'a third person in it does not bring it back'); anna.shun(id(eve), false); await until(() => texts(anna, c2).includes('with Carl'), 'back', 9000).catch(() => {}); T.ok(texts(anna, c2).includes('with Carl'), 'after Unblock what waited is read'); w.stop();
});
await T.test('an honest contact with very many chats is not asked about', async () => {
  const { w, mk, know } = setup(), anna = await mk('anna'), carl = await mk('carl'); await know(anna, carl); await know(carl, anna); const l = []; const begin = async (n) => { for (let i = 0; i < n; i++) { const x = carl.newConv([id(anna)], 't' + l.length); l.push(x); await until(() => has(anna, x), 't'); } };
  await begin(12); for (const x of l) { await until(() => has(anna, x)?.ready, 'r'); anna.send(x, 'text', 'ok'); } await begin(12); T.ok(l.every((x) => !has(anna, x).request), 'twelve that I have answered, and twelve more: none asks'); w.pass(6); await sleep(900); w.pass(6); await sleep(1500); await begin(12); T.ok(l.every((x) => !has(anna, x)?.request), 'those from twelve days ago do not count: twelve more, none asks'); w.stop();
});
T.end();
