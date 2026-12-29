// Contact requests: a stranger can ask, and nothing more; asking can be turned off. All of it in the app: the servers know nothing of it.
import { World, until, sleep, tester, texts } from './world.mjs';
const T = tester(), [A, B] = [6, 7].map((i) => 'http://127.0.0.1:809' + i), w = new World(); w.asks = true; w.add(A); w.add(B);
const mk = async (n) => { const c = w.client({ poll: 150, tendMs: 1e9 }); await c.create({ name: n + '@ex.se', display: n, servers: [A, B], label: 'L' }); c.start(); return c; };
const knows = (a, b) => { a.putCard(b.cardBytes); a.setSelf('contact/' + b.outer.iid, { how: 'lookup' }); }, sent = (c) => until(() => !c.S.tickets.length, 'sent'), has = (c, cid) => c.list().find((x) => x.cid === cid);
const [anna, bo, eve, carl] = [await mk('anna'), await mk('bo'), await mk('eve'), await mk('carl')];

// a stranger asks: as before
knows(anna, bo); const c1 = anna.newConv([bo.outer.iid]); anna.send(c1, 'text', 'Hej Bo'); await until(() => has(bo, c1)?.request, 'the request'); T.ok(texts(bo, c1).length === 0, 'a request comes, and not what is written in it');
// a stranger's group is not shown; it waits
knows(anna, carl); const g1 = anna.newConv([bo.outer.iid, carl.outer.iid], 'Book club'); anna.send(g1, 'text', 'Welcome'); await sent(anna); await sleep(1200); T.ok(!has(bo, g1), 'a group from somebody I have not accepted is not shown');
bo.accept(c1, true); await until(() => texts(bo, c1).includes('Hej Bo'), 'read after the yes'); await until(() => has(bo, g1), 'the group').catch(() => {}); T.ok(has(bo, g1) && !has(bo, g1).request, 'after the yes the group that waited is there');
await until(() => texts(bo, g1).includes('Welcome'), 'its text').catch(() => {}); T.ok(texts(bo, g1).includes('Welcome'), 'with what was written in it');
// Carl writes to Anna himself: that makes her a contact too
T.ok(!has(carl, g1), 'Carl does not see it yet'); knows(carl, anna); await until(() => has(carl, g1), 'the group at Carl').catch(() => {}); T.ok(has(carl, g1), 'Carl finds her himself: the group is there');

// turned off
T.ok(bo.asksOn(), 'requests are on from the start'); bo.setAsks(false); T.ok(!bo.asksOn(), 'turned off');
knows(eve, bo); const c2 = eve.newConv([bo.outer.iid]); eve.send(c2, 'text', 'You have won'); await sent(eve); await sleep(1500); T.ok(!has(bo, c2) && !Object.keys(bo.S.self).some((k) => k.startsWith('conv/' + c2)), 'a stranger does not come through, and nothing of it is kept');
const c3 = anna.newConv([bo.outer.iid], 'Two of us'); anna.send(c3, 'text', 'Still me'); await until(() => texts(bo, c3).includes('Still me'), 'a contact').catch(() => {}); T.ok(texts(bo, c3).includes('Still me'), 'a contact comes through while requests are off');
bo.setAsks(true); const c4 = eve.newConv([bo.outer.iid]); eve.send(c4, 'text', 'Again'); await until(() => has(bo, c4)?.request, 'on again').catch(() => {}); T.ok(has(bo, c4)?.request, 'turned on: a stranger can ask again');

// a flood of groups from strangers is not kept for ever: five from one
knows(eve, carl); for (let i = 0; i < 8; i++) eve.newConv([bo.outer.iid, carl.outer.iid], 'Spam ' + i); await sent(eve); await sleep(1500); T.ok(!bo.list().some((x) => x.title.startsWith('Spam')), 'none is shown'); T.ok(['http://127.0.0.1:8096', 'http://127.0.0.1:8097'].every((u) => bo.S.stay.filter((x) => x.url === u).length <= 5), 'at most five wait from one', JSON.stringify(bo.S.stay.length));
bo.accept(c4, false); await sleep(800); T.ok(!bo.list().some((x) => x.title.startsWith('Spam')), 'declined: none comes');
// a question that is made a group with a title before it is answered: that waits as other groups do
{ const [g, z, ed] = [await mk('gus'), await mk('zoe'), await mk('ed')]; knows(ed, g); knows(ed, z); const q = ed.newConv([g.outer.iid]); ed.send(q, 'text', 'Hi'); await until(() => has(g, q)?.request, 'asked'); await ed.setMembers(q, [ed.outer.iid, g.outer.iid, z.outer.iid], 'Win money'); await sent(ed); await sleep(1200);
  T.ok(has(g, q).title === '' && has(g, q).request, 'the question stays what it was: ' + JSON.stringify(has(g, q).title)); g.accept(q, true); await until(() => has(g, q)?.title === 'Win money', 'the group after the yes').catch(() => {}); T.ok(has(g, q).title === 'Win money' && has(g, q).members.length === 3, 'after the yes the rest comes');
// fifty groups from ten strangers, and then one from somebody I am about to accept: it must not be lost
  const h = await mk('hal'), it = await mk('ida'); await until(() => h.homeRead(), 'read'); const lay = (who, name, g) => { const k = h.stranger(who, { title: 'x', g }); return h.hold('http://127.0.0.1:8096', name, k.wait, k.g, k.most); }, from = (who) => h.S.stay.filter((x) => x.cid === who).map((x) => x.g); for (let i = 0; i < 10; i++) for (let j = 0; j < 5; j++) lay('s' + i, i + '/' + j, j + 1); T.ok(h.S.stay.length === 50, 'fifty wait'); T.ok(lay('s3', 'y', 6) && from('s3').join() === '2,3,4,5,6' && h.S.stay.length === 50, 'a sixth from one: the oldest of theirs is taken away');
  knows(it, h); knows(it, z); const real = it.newConv([h.outer.iid, z.outer.iid], 'Real'); await sent(it); await sleep(900); T.ok(!has(h, real), 'the real one waits too'); const one = it.newConv([h.outer.iid]); it.send(one, 'text', 'It is me'); await until(() => has(h, one)?.request, 'her question'); h.accept(one, true); await until(() => has(h, real), 'the real group').catch(() => {}); T.ok(has(h, real), 'and is there when I have accepted her'); }
// requests are turned off while a question still stands in the list, and somebody else gets a no (which makes the app read the inbox again): what hangs on the question waits as long as the question does (round 178 of the walks)
for (const yes of [true, false]) { const n = yes ? 'y' : 'n', [bob, kim, evil, max] = [await mk('bob' + n), await mk('kim' + n), await mk('evil' + n), await mk('max' + n)]; await until(() => bob.homeRead(), 'read'); for (const x of [kim, evil]) { knows(x, bob); knows(x, max); }
  const q = kim.newConv([bob.outer.iid]), e = evil.newConv([bob.outer.iid]); kim.send(q, 'text', 'May I?'); evil.send(e, 'text', 'Win'); await until(() => has(bob, q)?.request && has(bob, e)?.request, 'both ask'); const g = kim.newConv([bob.outer.iid, max.outer.iid], 'Skiing'); await sent(kim); await sleep(700); bob.setAsks(false); await sleep(400);
  const e2 = evil.newConv([bob.outer.iid, max.outer.iid], 'Lottery'); await sent(evil); bob.accept(e, false); await sleep(900); await kim.setMembers(q, [kim.outer.iid, bob.outer.iid, max.outer.iid], ''); await sent(kim); await sleep(900); T.ok(!has(bob, g) && !has(bob, e2), 'requests off, one no: nothing new is shown');
  bob.accept(q, yes); if (yes) { await until(() => has(bob, g) && has(bob, q)?.members.length === 3, 'after the yes').catch(() => {}); T.ok(has(bob, g) && !has(bob, g).request, 'the yes comes later, and her group is there'); T.ok(has(bob, q)?.members.length === 3, 'and what she changed in the question itself meanwhile'); }
  else { await sleep(1200); T.ok(!has(bob, g) && !bob.S.stay?.length, 'a no: her group does not come, and nothing waits any more'); } T.ok(!has(bob, e2), 'what the other one made does not come'); const l = kim.newConv([bob.outer.iid]); if (!yes) { kim.send(l, 'text', 'Again'); await sent(kim); await sleep(800); T.ok(!has(bob, l), 'nor can she ask again while requests are off'); }
  for (const x of [bob, kim, evil, max]) x.stop(); }
// a new device: it has the inbox before it knows who my contacts are. Nothing is thrown away meanwhile, with requests on or off
for (const on of [true, false]) {
  bo.setAsks(on); await sleep(500); const line = await bo.makePaper(); bo.stop(); await sleep(200); const g = anna.newConv([bo.outer.iid, carl.outer.iid], 'While away ' + on), d = anna.newConv([bo.outer.iid]); anna.send(g, 'text', 'to all'); anna.send(d, 'text', 'to you'); await sent(anna);
  const two = w.client({ poll: 150, tendMs: 1e9 }), net = two.net; let inboxFirst = 0; two.net = async function (u, op, b) { if (b?.self || (op === 'poll' && !inboxFirst)) await sleep(op === 'poll' ? 0 : 700); const r = await net.call(this, u, op, b); return r; };
  let seen = 0; const f = two.stranger.bind(two); two.stranger = (...x) => { const r = f(...x); if (r === false) seen++; if (r === null) seen += 1000; return r; };
  await two.usePaper(line, { label: 'Two' }); await until(() => has(two, g)?.ready && has(two, d)?.ready, 'both on the new device').catch(() => {}); T.ok(has(two, g) && has(two, d) && !has(two, g).request, `a new device misses nothing from a contact (requests ${on ? 'on' : 'off'}; waited ${seen})`); T.ok(two.asksOn() === on, 'and has the setting');
  two.stop(); bo.start(); await until(() => has(bo, g) && has(bo, d), 'both on the old device').catch(() => {}); T.ok(has(bo, g) && has(bo, d), 'nor does the old one');
}
// one server has my setting, and only the other one, which is slow, that Anna is my contact: the group at the first one must not be taken away
{ const dora = await mk('dora'); dora.setAsks(false); await sleep(600); const line = await dora.makePaper(); await sleep(400); w.down.add(A); knows(dora, anna); await sleep(900); dora.stop(); w.down.delete(A);
  w.down.add(B); knows(anna, dora); const g = anna.newConv([dora.outer.iid, bo.outer.iid], 'Only at A'); await until(() => anna.S.tickets.filter((t) => t.iid === dora.outer.iid).every((t) => t.url === B), 'laid at A'); w.down.delete(B); anna.stop();          // so the only one there is lies at A
  let slow = true; const two = w.client({ poll: 150, tendMs: 1e9 }), net = two.net; two.net = async function (u, op, b, o) { while (u === B && slow) await sleep(20); return net.call(this, u, op, b, o); };
  let no = 0; const f = two.stranger?.bind(two); if (f) two.stranger = (...x) => { const r = f(...x); if (r === null) no++; return r; }; const u = two.usePaper(line, { label: 'Two' }); setTimeout(() => { slow = false; }, 4000); await u; await until(() => has(two, g), 'the group').catch(() => {}); T.ok(has(two, g) && !no, `a contact that one server does not know of: the group is not thrown away (${no})`); }
// the line that says so, by itself (the cases above hold without it as well: a new device reads both servers before it begins, and each server has its own copy of an invitation)
{ const c = await mk('fred'), f = c.homeRead; c.homeRead = () => false; const s = (title) => c.stranger('x', { title, g: 1 }), waits = (k) => k?.wait === 'x' && k.most === undefined; c.setAsks(true); T.ok(s('') === undefined && waits(s('G')), 'my store is not read yet: a question is shown, a group waits'); c.setAsks(false); T.ok(waits(s('')) && waits(s('G')), 'and nothing is refused with requests off');
  c.homeRead = f; await until(() => c.homeRead(), 'read'); T.ok(s('') === null && s('G') === null, 'when it is read, both are refused'); }
w.stop(); T.end();
