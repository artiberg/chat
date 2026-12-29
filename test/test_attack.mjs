// What the review of the spec found, each as a test, and dishonest servers.
import { World, until, tester, texts, sleep } from './world.mjs';
import * as M from '../src/proto.mjs'; import * as P from '../src/prims.mjs'; import { Client } from '../src/client.mjs';
const T = tester(), A = 'http://127.0.0.1:8096', B = 'http://127.0.0.1:8097', C3 = 'http://127.0.0.1:8098', D4 = 'http://127.0.0.1:8099', S = [A, B], { b64u, unb64u } = P;
const mk = async (w, name, o = {}) => { const c = await w.client(o).create({ name, display: name.split('@')[0], servers: S, label: name + ' 1' }); await w.confirm(c); return c; };
const link = async (w, a, label, o = {}) => { const x = w.client(o), { digits, done } = await a.linkStart(async () => true); await Promise.all([x.linkJoin({ name: a.me.name, digits, servers: a.outer.servers, label }), done]); return x; };
const copyStore = (w, st) => { const n = w.store(); for (const [k, v] of st.m) n.m.set(k, v); return n; };
const world = (l = S) => { const w = new World(); l.forEach((u) => w.add(u)); return w; };
const yes = async (x, cid) => { await until(() => x.list().some((y) => y.cid === cid), 'the request'); x.accept(cid, true); await until(() => x.list().find((y) => y.cid === cid).ready, 'the conversation'); };
async function pair(w) { const a = await mk(w, 'anna@ex.se'), b = await mk(w, 'bob@ex.se'); const { card } = await a.lookup('bob@ex.se'), cid = a.newConv([a.addContact(card, 'lookup')]); await yes(b, cid); return { a, b, cid }; }
const halves = (w, u) => w.s.get(u).sql('SELECT count(*) AS n FROM devs WHERE half IS NOT NULL').get().n;

await T.test('2: a server that was left loses the halves, and is told of blocks', async () => {
  const w = world([A, B, C3]), a = await mk(w, 'anna@ex.se', { tendMs: 200 }), stp = w.store(), ph = await link(w, a, 'Phone', { store: stp }); await until(() => halves(w, B) === 2 && halves(w, A) === 2, 'halves at both'); await ph.save(); ph.stop(); const thief = copyStore(w, stp);
  await a.setMine({ servers: [A, C3] }); await until(() => halves(w, C3) === 1, 'a half at C'); await until(() => halves(w, B) === 1, 'mine at B is gone, the closed phone keeps its own'); T.ok(true, 'B loses the half of a device that has one at the new server; a closed device keeps its half until then');
  const again = w.client({ store: copyStore(w, stp), tendMs: 200 }); await again.open(); await until(() => again.outer.servers.join() === [A, C3].join() && halves(w, C3) === 2, 'the phone learns the move'); T.ok(true, 'the phone that was closed during the move learns the new servers'); T.ok(again.moved() && again.outer.d[B]?.now, 'it asks about the move, and keeps its half for B until then'); await again.movedYes(); await until(() => halves(w, B) === 0 && a.left().length === 0, 'B is empty', 12000); T.ok(true, 'then B has no half of anybody'); T.ok(!again.outer.d[B] && !a.outer.d[B], 'and no device keeps its half for B');
  w.down.add(A); w.down.add(C3); await T.throws(() => w.client({ store: thief }).open(), /No home server opens/, 'a stolen closed phone gets nothing from B'); w.stop();
});
await T.test('2b: a block reaches the server that was left', async () => {
  const w = world([A, B, C3]), a = await mk(w, 'anna@ex.se', { tendMs: 200 }), stp = w.store(), ph = await link(w, a, 'Phone', { store: stp }); await until(() => halves(w, B) === 2, 'halves'); await ph.save(); ph.stop(); await a.setMine({ servers: [A, C3] }); await until(() => halves(w, B) === 1, 'one left'); await a.block(a.devices().find((d) => d.label === 'Phone').id); T.ok(halves(w, B) === 0, 'at once');
  w.down.add(A); w.down.add(C3); await T.throws(() => w.client({ store: stp }).open(), /blocked|opens/, 'and it does not open there'); w.stop();
});
await T.test('both servers changed at once; a contact with the old card', async () => {
  const w = world([A, B, C3, D4]), { a, b, cid } = await pair(w), stp = w.store(), ph = await link(w, a, 'Phone', { store: stp }); await until(() => ph.list().length === 1, 'phone'); await ph.save(); ph.stop(); const z = await mk(w, 'zoe@ex.se'), old = M.readCard(a.cardBytes);
  await a.setMine({ servers: [C3, D4] }); await until(() => halves(w, C3) === 1 && halves(w, D4) === 1, 'halves'); await until(() => b.cardOf(a.outer.iid).servers.join() === [C3, D4].join(), 'Bob has the card'); T.ok(true, 'both servers changed'); a.send(cid, 'text', 'moved'); await until(() => texts(b, cid).includes('moved'), 'talk goes on'); T.ok(true, 'the old conversation goes on');
  const ph2 = w.client({ store: stp }); await ph2.open(); await until(() => ph2.outer.servers[0] === C3 && halves(w, C3) === 2 && texts(ph2, cid).includes('moved'), 'the phone follows'); T.ok(true, 'the closed phone follows');
  z.addContact(old, 'card'); const c2 = z.newConv([a.outer.iid]); z.send(c2, 'text', 'hello'); await until(() => a.list().some((x) => x.cid === c2), 'the ticket', 12000); T.ok(true, 'somebody with the old card is sent on to the new servers'); w.stop();
});
await T.test('5: two devices change a group at the same time', async () => {
  const w = world(), a = await mk(w, 'anna@ex.se'), o = {}; for (const n of ['bob', 'cia', 'dan']) { o[n] = await mk(w, n + '@ex.se'); a.addContact((await a.lookup(n + '@ex.se')).card, 'lookup'); } const id = (n) => o[n].outer.iid, me = a.outer.iid;
  const cid = a.newConv([id('bob'), id('cia')], 'G'); const a2 = await link(w, a, 'Laptop'); for (const n of ['bob', 'cia']) await yes(o[n], cid); await until(() => a2.list()[0]?.ready && a2.contacts().length === 3, 'all');
  await Promise.all([a.setMembers(cid, [me, id('cia')]), a2.setMembers(cid, [me, id('bob'), id('cia'), id('dan')])]);
  await yes(o.dan, cid); await until(() => [a, a2, o.cia, o.dan].every((x) => { const l = x.list()[0]; return l?.members.length === 3 && !l.members.includes(id('bob')) && l.members.includes(id('dan')); }), 'one list', 15000); T.ok(true, 'Bob, taken out on one device, is out although the other device had him; Dan is in');
  await until(() => o.bob.list()[0].out, 'Bob knows'); a.send(cid, 'text', 'secret'); await until(() => texts(o.dan, cid).includes('secret'), 'Dan reads'); await sleep(300); T.ok(!texts(o.bob, cid).includes('secret'), 'Bob gets nothing new'); w.stop();
});
await T.test('5b, 8: a member who seals the head or a "next" of his own', async () => {
  const w = world(), { a, b, cid } = await pair(w), c = b.S.convs[cid], g = c.gens[0], cap = b.cap(c, g);
  const fake = M.makeMsg(b.me, cap, { cid: unb64u(cid), g: 1, t: Date.now(), after: [], kind: 'next', body: JSON.stringify({ g: 2, out: [a.outer.iid] }) }); await b.put(A, cap, [b64u(fake.blob)]); await sleep(500); T.ok(!a.list()[0].out, 'a "next" from anybody but the creator does nothing'); a.send(cid, 'text', 'still here'); T.ok(true, 'and Anna can write');
  const sneaky = M.makeMsg(b.me, cap, { cid: unb64u(cid), g: 1, t: 2 ** 52, after: [], kind: 'text', body: 'from the future' }); await b.put(A, cap, [b64u(sneaky.blob)]); await until(() => texts(a, cid).includes('from the future'), 'it comes'); T.ok(a.list()[0].msgs.find((m) => m.body === 'from the future').late && a.S.convs[cid].maxT < Date.now() + 600_000, '12: a time far ahead is marked and does not move the clock');
  const forged = M.makeMsg(b.me, cap, { cid: unb64u(cid), g: 1, t: Date.now(), after: [P.randomBytes(32)], kind: 'text', body: 'x' }); await b.put(A, cap, [b64u(forged.blob)]); await until(() => texts(a, cid).includes('x'), 'x'); a.now = () => Date.now() + 70_000; T.ok(a.list()[0].lost[0] === b.outer.iid, 'a missing message names the one who had read it'); w.stop();
});
await T.test('6: a server cannot write in a box at the other server', async () => {
  const w = world(), seen = []; w.hook = (u, op, x) => { if (op === 'append' || op === 'poll') seen.push([u, op, x]); }; const { a, b, cid } = await pair(w); a.send(cid, 'text', 'hej'); await until(() => texts(b, cid).length === 1, 'hej'); w.hook = null;
  const x = seen.find(([, op, y]) => op === 'append' && y.blobs.length === 1)[2], junk = P.randomBytes(500); await T.throws(() => w.net(B, 'append', { ...x, blobs: [b64u(junk)] }), /not signed/, 'what it saw does not let it append'); await T.throws(() => w.net(B, 'append', { ...x, wpk: b64u(P.randomBytes(32)) }), /not signed/, 'nor with another key'); T.ok((await w.net(B, 'append', x)).at.length > 0, 'the same blobs again are taken once: no harm'); w.stop();
});
await T.test('7: a stolen device with a passcode gives nothing to guess against', async () => {
  const w = world(), st = w.store(), a = await w.client({ store: st }).create({ name: 'anna', servers: S, passcode: '1234' }); await a.save(); a.stop(); const o = JSON.parse(st.m.get('outer')); T.ok(o.ds !== a.outer.ds && o.iid && !Object.values(o.d).some((d) => d.now === a.outer.d[A].now), 'masked');
  let asked = 0; w.hook = (u, op) => { if (op === 'unlock') asked++; }; for (const g of ['0000', '1111']) await T.throws(() => w.client({ store: st }).open(g), /Wrong passcode/, 'wrong passcode ' + g); T.ok(asked === 4, 'each guess has to ask the servers'); await w.client({ store: st }).open('1234'); T.ok(true, 'the right one opens'); w.stop();
});
await T.test('9: two devices change the card at the same time', async () => {
  const w = world([A, B, C3]), { a, b, cid } = await pair(w), a2 = await link(w, a, 'Laptop'); await until(() => a2.list()[0]?.ready, 'two'); await Promise.all([a.setMine({ display: 'Anna Ny' }), a2.setMine({ servers: [A, C3] })]);
  await until(() => [a, a2, b].every((x) => { const c = x.cardOf(a.outer.iid); return c.display === 'Anna Ny' && c.servers.join() === [A, C3].join(); }), 'one card with both changes', 15000); T.ok(true, 'both changes hold, in a higher version'); T.ok(b.alarms.length === 0, 'and Bob is not alarmed'); w.stop();
});
await T.test('10: the paper device after a move', async () => { const w = world([A, B, C3]), a = await mk(w, 'anna@ex.se'), t = await a.makePaper(); T.ok(a.oldPapers().length === 0, 'fits'); await a.setMine({ servers: [A, C3] }); T.ok(a.oldPapers().length === 1, 'told that it is out of date'); const t2 = await a.makePaper(); T.ok(a.oldPapers().length === 0 && a.devices().filter((d) => d.blocked).length === 1, 'the new one replaces it'); await T.throws(() => w.client().usePaper(t, {}), /blocked/, 'the old one is blocked'); a.stop(); await w.client().usePaper(t2, {}); T.ok(true, 'the new one works'); w.stop(); });
await T.test('11: verified stays verified', async () => { const w = world(), { a, b, cid } = await pair(w), a2 = await link(w, a, 'Laptop'); await until(() => a2.contacts().length === 1, 'two'); a.verified(b.outer.iid); a2.setSelf('contact/' + b.outer.iid, { how: 'lookup', at: 1 }); await sleep(600); T.ok(a.contacts()[0].how === 'digits' && a2.contacts()[0].how === 'digits', 'whatever comes later'); w.stop(); });
await T.test('13: a stranger answers the link slot', async () => {
  const w = world(), a = await mk(w, 'anna@ex.se'), x = w.client(), { digits, done } = await a.linkStart(async () => true); for (let i = 0; i < 6; i++) { w.ip = `10.${i}.0.1`; const y = w.client(); await T.throws(() => y.linkJoin({ name: 'anna@ex.se', digits: String((Number(digits) + 1 + i) % 1e8).padStart(8, '0'), servers: S, label: 'T' }), /did not accept/, 'guess ' + (i + 1)); }
  await Promise.all([x.linkJoin({ name: 'anna@ex.se', digits, servers: S, label: 'Mine' }), done]); T.ok(a.devices().length === 2, 'the right device still gets in'); T.ok(a.alarms.length === 1, 'and the tries are told'); w.stop();
});
await T.test('14, 1: a server set back to an old copy', async () => {
  const w = world(), { a, b, cid } = await pair(w), stp = w.store(), ph = await link(w, a, 'Phone', { store: stp }); await until(() => halves(w, B) === 3, 'halves'); await ph.save(); ph.stop(); w.s.get(B).db.exec("VACUUM INTO '/tmp/ac-old.db'".replace('/tmp/ac-old.db', `/tmp/ac-${process.pid}.db`));
  for (let i = 0; i < 4; i++) a.send(cid, 'text', 'n' + i); await until(() => texts(b, cid).length === 4 && a.list()[0].msgs.every((m) => a.sent(cid, m) === 2), 'four'); await a.block(a.devices().find((d) => d.label === 'Phone').id);
  const { Server } = await import('../src/server.mjs'); w.s.get(B).close(); w.s.set(B, new Server(`/tmp/ac-${process.pid}.db`, B)); await until(() => a.tokens.get(B) && b.tokens.get(B), 'they come back'); await a.tend(B).catch(() => {}); await until(async () => { await a.tend(B).catch(() => {}); return w.s.get(B).sql('SELECT count(*) AS n FROM devs WHERE blocked>0').get().n === 1; }, 'the block again'); T.ok(true, 'the block is put back by the next open device');
  b.send(cid, 'text', 'after'); await until(() => texts(a, cid).length === 5, 'after'); const cap = a.cap(a.S.convs[cid], a.S.convs[cid].gens[0]); await until(() => w.s.get(B).sql('SELECT n FROM boxes WHERE addr=?').get(b64u(cap.addr)).n === 6, 'whole again', 12000); T.ok(true, 'and the box is whole again'); w.stop();
});
await T.test('a server that lies', async () => {
  const w = world(), { a, b, cid } = await pair(w); // B hides everything of the conversation
  w.hook = (u, op, x) => (u === B && op === 'poll' ? { news: [] } : undefined); a.send(cid, 'text', '1'); await until(() => texts(b, cid).length === 1, 'through A'); T.ok(true, 'one that hides: the other shows'); w.hook = null;
  await a.save(); a.stop(); w.hook = (u, op) => (u === B && op === 'unlock' ? Object.assign(new Error('x'), { code: 'blocked', proof: b64u(P.randomBytes(32)) }) : undefined); const a2 = w.client({ store: a.store }); await a2.open(); await until(() => a2.alarms.some((x) => /cannot show it/.test(x.text)), 'an alarm'); T.ok(a.store.m.has('outer') && a.store.m.has('inner'), 'one that says "blocked" without proof erases nothing'); w.hook = null; a2.stop();
  w.hook = (u, op) => (op === 'card' ? { card: b64u(M.makeCard(M.identity(P.randomBytes(32), 'eve@ex.se'), 1, 'Bob', S)) } : undefined); await T.throws(() => b.lookup('zed@ex.se'), /another card/, 'another name\'s card is refused'); w.hook = null;
  const evil = M.identity(P.randomBytes(32), 'anna@ex.se'); await T.throws(async () => b.addContact(M.readCard(M.makeCard(evil, 1, 'Anna', S)), 'lookup'), /another key/, 'a known name with a new key is refused until the person says so'); w.stop();
});
await T.test('somebody between two people', async () => {
  const w = world(), { a, b, cid } = await pair(w), eve = M.identity(P.randomBytes(32), 'eve@ex.se'); // Bob's app believes in another Anna: CI differs, so the right digits fail
  const d = a.checkStart(cid); await until(() => b.checkWaiting(cid), 'check'); const real = b.checkCI; b.checkCI = (x, y) => real.call(b, b64u(eve.iid), y); b.checkAnswer(cid, d); await until(() => a.alarms.some((x) => /in between/.test(x.text)), 'told'); T.ok(a.contacts()[0].how !== 'digits' && b.contacts()[0]?.how !== 'digits', 'the right digits do not verify when the identities differ'); w.stop();
});
T.end();
