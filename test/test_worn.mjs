// A home server or a member that wears an app down: with what it must remember, or ask again and again; and what a newer version writes. Each lie fits the table of operations. node test_worn.mjs [part of a case's name]
import { World, until, sleep, texts, tester } from './world.mjs'; import * as M from '../src/proto.mjs'; import * as P from '../src/prims.mjs'; import { HOME } from '../src/ops.mjs'; import { up } from '../src/edge.mjs'; import { encode, decode } from '../src/binson.mjs';
const T = tester(), { b64u, unb64u, lp, u64, H, randomBytes: rnd } = P, big = { size: 8e6, values: 1e5 }, L = ['http://127.0.0.1:23900', 'http://127.0.0.1:23901'], [A, B] = L, size = (c) => JSON.stringify(c.S).length;
const fit = (op, r) => { const e = HOME[op].a(decode(encode(up(r), big), big)); if (e) throw new Error('the lie does not fit: ' + e); return r; }, only = process.argv[2];
async function two() {
  const w = new World(); L.forEach((u) => w.add(u)); const mk = async (n) => { const c = w.client({ tendMs: 1e9 }); await c.create({ name: n + '@ex.se', display: n, servers: L, label: 'one' }); await w.confirm(c); return c; }, anna = await mk('anna'), bo = await mk('bo');
  for (const [x, y] of [[anna, bo], [bo, anna]]) x.addContact((await x.lookup(y.me.name)).card, 'lookup'); const cid = anna.newConv([bo.outer.iid]), here = (c) => c.list().find((x) => x.cid === cid)?.ready; await until(() => here(anna) && here(bo), 'a chat'); await sleep(400);
  const c = bo.S.convs[cid], g = bo.current(c), cap = bo.cap(c, g); return { w, anna, bo, cid, c, g, cap };
}
const test = async (what, f) => { if (!only || what.includes(only)) await T.test(what, f); };
await test('an inbox of junk that the server will not take away', async () => {
  const { w, anna, bo, cid } = await two(), was = size(anna); let polls = 0, done = 0;
  w.hook = async (u, op, b) => { if (u !== B || b.token !== anna.tokens.get(B)) return; if (op === 'ticketdone') { done++; return Object.assign(new Error('no'), { code: 'bad' }); }
    if (op === 'poll') { const i = b.boxes.findIndex((x) => x.inbox); if (i < 0 || polls >= 10) return; await sleep(50); polls++; const from = b.boxes[i].from; return fit('poll', { news: [{ i, blobs: Array.from({ length: 500 }, () => b64u(rnd(40))), days: Array(500).fill([]), from, next: from + 500, end: from + 500 }], day: Math.floor(Date.now() / 864e5) }); } };
  await until(() => polls >= 10, 'the junk', 15_000); await sleep(1500); const d0 = done; await sleep(6000); T.ok(size(anna) - was < 100_000, `5,000 pieces of junk: the store has grown ${size(anna) - was} bytes`); T.ok(done - d0 < 200, `${done - d0} requests about them in six seconds`);
  bo.send(cid, 'text', 'still here'); T.ok(await until(() => texts(anna, cid).includes('still here'), 'a text').then(() => true, () => false), 'and a text comes'); w.stop();
});
await test('added by, another one each time', async () => {
  const { w, anna } = await two(), devs = Array.from({ length: 60 }, () => b64u(rnd(32))), d = (dev, x) => ({ dev, label: 'x', added: 2, seen: 1, blocked: 0, half: true, wrong: 0, ...x });
  w.hook = async (u, op, b) => (u === B && op === 'devices' && b.token === anna.tokens.get(B) ? fit('devices', { devices: [d(anna.myDev()), ...devs.map((dev) => d(dev, { blocked: 1, by: b64u(rnd(32)) }))] }) : undefined);
  await anna.askDevs(B); const was = size(anna); for (let k = 0; k < 20; k++) await anna.askDevs(B); T.ok(size(anna) - was < 5000, `twenty more lists of the same devices: ${size(anna) - was} bytes`); w.stop();
});
await test('"your half is gone", each time', async () => {
  const { w, anna } = await two(); let n = 0; w.hook = async (u, op, b) => { if (u !== B) return; await sleep(20); if (op === 'devices' && b.token === anna.tokens.get(B)) { n++; return fit('devices', { devices: [{ dev: anna.myDev(), label: 'one', added: 1, seen: 1, blocked: 0, half: false, wrong: 0 }] }); } };
  await anna.askDevs(B); await sleep(5000); T.ok(n < 10, `asked ${n} times in five seconds`); w.stop();
});
await test('missing messages that never were', async () => {
  const { w, anna, bo, cid, g, cap } = await two(), was = size(anna), lost = () => anna.S.convs[cid].gens.reduce((n, x) => n + Object.keys(x.lost).length, 0); let t = Date.now();
  for (let k = 0; k < 4; k++) { const l = Array.from({ length: 50 }, () => b64u(M.makeMsg(bo.me, cap, { cid: unb64u(cid), g: g.g, t: ++t, after: Array.from({ length: 8 }, () => rnd(32)), kind: 'text', body: 'x' }).blob)); for (const u of L) await bo.put(u, cap, l); }
  await until(() => texts(anna, cid).length === 200, 'all', 30_000); T.ok(lost() > 0 && lost() <= 100, `1,600 named, ${lost()} remembered`); bo.stop(); w.pass(100); anna.wake(); await until(() => !texts(anna, cid).length, 'the texts are deleted', 20_000); anna.sweep(); T.ok(lost() === 0, `a hundred days later: ${lost()}, and the store is ${size(anna) - was} bytes larger`); w.stop();
});
await test('a false slot at one server', async () => {
  for (const [what, slot] of [['of somebody else', () => ({ iid: b64u(rnd(32)), msg: b64u(lp('link 1', rnd(16), rnd(32), rnd(1216))) })], ['with her iid', (iid) => ({ iid, msg: b64u(lp('link 1', rnd(16), rnd(32), rnd(1216))) })]]) {
    const w = new World(); L.forEach((u) => w.add(u)); const old = w.client({ tendMs: 1e9 }); await old.create({ name: 'anna@ex.se', servers: L, label: 'laptop' }); await w.confirm(old);
    w.hook = async (u, op) => { if (op === 'slot' && u === A) return fit('slot', { open: [slot(old.outer.iid)] }); if (op === 'slot') await sleep(150); };
    const { digits, done } = await old.linkStart(async () => true); done.catch(() => {}); const how = await w.client({ tendMs: 1e9 }).linkJoin({ name: 'anna@ex.se', digits, servers: L, label: 'phone' }).then(() => 'in', (e) => e.message); T.ok(how === 'in', `${what}: ${how}`); w.stop();
  }
});
await test('a server that shows the true slot and keeps the answer back', async () => {
  const w = new World(); L.forEach((u) => w.add(u)); const old = w.client({ tendMs: 1e9 }), wrong = []; old.onwrong = (x) => { wrong.push(x); return true; }; await old.create({ name: 'anna@ex.se', servers: L, label: 'laptop' }); await w.confirm(old);
  w.hook = async (u, op, b) => { if (op === 'slot' && u === B) await sleep(150); if (u === A && op === 'slotwait' && !b.token) { await sleep(300); return fit('slotwait', {}); } };          // to the new device: "not yet", for ever
  const { digits, done } = await old.linkStart(async () => true); done.catch(() => {}); const t = Date.now(), how = await Promise.race([w.client({ tendMs: 1e9 }).linkJoin({ name: 'anna@ex.se', digits, servers: L, label: 'phone' }).then(() => 'in', (e) => e.message), sleep(15_000).then(() => 'waits still')]); T.ok(how === 'in', `${how} after ${Date.now() - t} ms`);
  w.hook = null; const { digits: d2, done: e2 } = await old.linkStart(async () => true); e2.catch(() => {}); const bad = String((Number(d2[0]) + 1) % 10) + d2.slice(1), said = []; for (let k = 0; k < 2; k++) said.push(await w.client({ tendMs: 1e9 }).linkJoin({ name: 'anna@ex.se', digits: bad, servers: L, label: 'x' }).then(() => 'in', (e) => e.message)); await sleep(300);
  T.ok(wrong.length === 2 && said.every((x) => x.includes('wrong digits')), `wrong digits twice: told ${wrong.length} times (${said.join(' | ')})`); w.stop();
});
await test('the cards when one server answers half', async () => {
  const w = new World(); L.forEach((u) => w.add(u)); const mk = async (n) => { const c = w.client({ poll: 200, tendMs: 1e9 }); await c.create({ name: n + '@ex.se', display: n, servers: L, label: 'L' }); return c; }, a = await mk('anna'), b = await mk('bob'), c = await mk('carl'), l = [a, b, c];
  for (const x of l) for (const y of l) if (x !== y) { x.putCard(y.cardBytes); x.setSelf('contact/' + y.outer.iid, { how: 'code' }); } const cid = a.newConv([b.outer.iid, c.outer.iid], 'Team'); for (const x of [b, c]) { await until(() => x.S.convs[cid], 'asked'); await x.accept(cid, true); } await until(() => l.every((x) => x.list()[0]?.ready), 'ready'); await sleep(600);
  await c.setMine({ display: 'Carl the second' }); await until(() => a.cardOf(c.outer.iid).display === 'Carl the second', 'the new name'); w.hook = (u, op) => (u === A && op === 'get' ? Object.assign(new Error('no'), { code: 'bad' }) : undefined); w.pass(50); for (const x of l) x.wake(); await sleep(1500); for (const x of l) await x.renew(true); await sleep(500);
  const g = a.current(a.S.convs[cid]), rd = a.rd(a.cap(a.S.convs[cid], a.cardBox(a.S.convs[cid], g))), { days } = await a.net(B, 'days', { ...rd, hashes: Object.values(g.head.cards).map(([, h]) => h) }); T.ok(days.length === 3 && days.every((d) => d && d[0] >= 30), 'days left at the good server: ' + days.map((d) => d?.[0])); w.stop();
});
await test('names after a time without a net, and no phone that rings for nothing', async () => {
  const w = new World(); L.forEach((u) => w.add(u)); const mk = async (n, servers) => { const c = w.client({ poll: 200, tendMs: 1e9 }); await c.create({ name: n + '@ex.se', display: n, servers, label: 'L' }); return c; }, a = await mk('anna', [A]), b = await mk('bob', [B]), c = await mk('carl', [A]), l = [a, b, c], quiet = [];
  for (const x of l) if (x !== a) { a.putCard(x.cardBytes); x.putCard(a.cardBytes); x.setSelf('contact/' + a.outer.iid, { how: 'code' }); a.setSelf('contact/' + x.outer.iid, { how: 'code' }); }
  let cut = true, n = 0; w.hook = (u, op, x) => { if (op === 'ticket' && x.iid === b.outer.iid) quiet.push(!!x.quiet); if (op === 'get' && cut) { n++; return Object.assign(new Error('no net'), { code: 'net' }); } };
  const cid = a.newConv([b.outer.iid, c.outer.iid], 'Team'); await until(() => b.S.convs[cid], 'asked'); await b.accept(cid, true); await until(() => c.S.convs[cid], 'asked'); await c.accept(cid, true); await until(() => n > 6, 'some tries in vain', 20_000); cut = false; const t = Date.now(); b.wake(); await until(() => b.cardOf(c.outer.iid)?.name === 'carl@ex.se', 'the name', 20_000).catch(() => {}); T.ok(Date.now() - t < 4000, `the net is back: the name of a member after ${Date.now() - t} ms`);
  await until(() => l.every((x) => x.list()[0]?.ready), 'ready'); const q0 = quiet.length; c.send(cid, 'leave', ''); await until(() => a.list()[0].members.length === 2 && quiet.length > q0, 'carl is out'); T.ok(!quiet[0] && quiet.slice(q0).every(Boolean), 'the first invitation rings, the one because somebody has left does not'); w.stop();
});
await test('a text written without a network, and then somebody is taken out: nobody is told that something is missing', async () => {
  const w = new World(); L.forEach((u) => w.add(u)); const mk = async (n) => { const c = w.client({ poll: 200, tendMs: 1e9 }); await c.create({ name: n + '@ex.se', display: n, servers: L, label: 'L' }); return c; }, a = await mk('anna'), b = await mk('bob'), c = await mk('carl'), l = [a, b, c];
  for (const x of l) for (const y of l) if (x !== y) { x.putCard(y.cardBytes); x.setSelf('contact/' + y.outer.iid, { how: 'code' }); } const cid = a.newConv([b.outer.iid, c.outer.iid], 'Team'); for (const x of [b, c]) { await until(() => x.S.convs[cid], 'asked'); await x.accept(cid, true); } await until(() => l.every((x) => x.list()[0]?.ready), 'ready');
  b.send(cid, 'text', 'before'); await until(() => texts(a, cid).includes('before') && texts(c, cid).includes('before'), 'before'); await sleep(600); const net = a.net; a.net = () => Promise.reject(Object.assign(new Error('no net'), { code: 'net' })); a.send(cid, 'text', 'one'); a.send(cid, 'text', 'two'); await a.setMembers(cid, [a.outer.iid, b.outer.iid]); await sleep(300); a.net = net; a.wake();
  await until(() => texts(b, cid).includes('two'), 'the texts', 40_000); await until(() => c.out(c.S.convs[cid]), 'carl knows', 40_000); await sleep(1500); const lost = l.map((x) => x.S.convs[cid].gens.reduce((n, g) => n + Object.keys(g.lost).length, 0)); T.ok(lost.every((n) => n === 0), `nothing is missing at anybody's: ${lost}`); T.ok(texts(b, cid).join() === 'before,one,two' && !texts(c, cid).includes('one'), 'all has come, in its order, and not to the one who is out: ' + texts(b, cid));
  const g = a.S.convs[cid].gens[0], nx = Object.values(a.S.convs[cid].msgs).find((m) => m.kind === 'next' && m.g === g.key); T.ok(nx.after.length === 1 && a.S.convs[cid].msgs[nx.after[0]]?.body === 'before', 'and the "next" names what was there before them'); w.stop();
});
await test('a text that waits for the new list goes when the list comes', async () => {
  const w = new World(); L.forEach((u) => w.add(u)); const mk = async (n) => { const c = w.client({ poll: 200, tendMs: 1e9 }); await c.create({ name: n + '@ex.se', display: n, servers: L, label: 'L' }); return c; }, a = await mk('anna'), b = await mk('bob'), c = await mk('carl'), l = [a, b, c];
  for (const x of l) for (const y of l) if (x !== y) { x.putCard(y.cardBytes); x.setSelf('contact/' + y.outer.iid, { how: 'code' }); } const cid = a.newConv([b.outer.iid, c.outer.iid], 'Team'); for (const x of [b, c]) { await until(() => x.S.convs[cid], 'asked'); await x.accept(cid, true); } await until(() => l.every((x) => x.list()[0]?.ready), 'ready'); await sleep(800);
  const net = b.net, old = b.S.convs[cid].gens.length; let write = false, late = true; const known = new Set();
  b.net = async (u, op, body, ...z) => { if (op === 'append' && !write) throw Object.assign(new Error('no net'), { code: 'net' }); const r = await net.call(b, u, op, body, ...z); if (op !== 'poll') return r; if (b.S.convs[cid].gens.length === old) for (const x of body.boxes) known.add(x.rcap); return late ? { ...r, news: r.news.filter((x) => known.has(body.boxes[x.i].rcap)) } : r; };          // bob's text does not get out, and the new list comes late
  b.send(cid, 'text', 'while the list changes'); await sleep(100); await a.setMembers(cid, [a.outer.iid, b.outer.iid]); await until(() => b.S.convs[cid].gens.length > old, 'bob hears of a new list'); write = true; await sleep(3000);
  T.ok(!texts(a, cid).includes('while the list changes'), 'it waits as long as he has not the new list'); late = false; await until(() => b.S.convs[cid].gens.at(-1).head, 'the new list', 20_000); const t = Date.now();
  await until(() => texts(a, cid).includes('while the list changes'), 'the text', 40_000).catch(() => {}); T.ok(Date.now() - t < 3000, `the list has come: the text is there after ${Date.now() - t} ms`); T.ok(!texts(c, cid).includes('while the list changes'), 'and the one who is out never gets it'); w.stop();
});
await test('a title of fifty emoji, and two devices of the creator', async () => {
  const w = new World(); L.forEach((u) => w.add(u)); const mk = async (n) => { const c = w.client({ poll: 200, tendMs: 1e9 }); await c.create({ name: n + '@ex.se', display: n, servers: L, label: 'L' }); await w.confirm(c); return c; }, a = await mk('anna'), b = await mk('bob'); a.addContact((await a.lookup('bob@ex.se')).card, 'lookup');
  const a2 = w.client({ poll: 200, tendMs: 1e9 }), { digits, done } = await a.linkStart(async () => true); await Promise.all([a2.linkJoin({ name: 'anna@ex.se', digits, servers: L, label: 'two' }), done]); const cid = a.newConv([b.outer.iid], 'Team'); await until(() => a2.list()[0]?.ready, 'the group there');
  await a.setMembers(cid, [a.outer.iid, b.outer.iid], '\u{1f600}'.repeat(50)); await sleep(9000); const n = a.S.convs[cid].gens.length; T.ok(n <= 3 && [...a2.list()[0].title].length === 50, `${n} lists after nine seconds`); w.stop();
});
await test('a kind of a newer version, and then the app is updated', async () => {
  const { w, anna, bo, cid, c, g, cap } = await two(), lay = async (kind, body, data) => { const t = c.maxT = Math.max(Date.now(), c.maxT + 1), m = lp('msg 3', unb64u(cid), u64(g.g), cap.addr, bo.me.iid, u64(t), lp(), kind, body, data), blob = P.encrypt(cap.key, P.pad(lp(m, M.sign(bo.me.IK.secretKey, 'msg', m))), cap.addr); for (const u of L) await bo.put(u, cap, [b64u(blob)]); return b64u(H(m)); };
  const huge = await lay('film', '{}', new Uint8Array(250_000)); await until(() => anna.S.convs[cid].msgs[huge], 'the large one'); T.ok(size(anna) < 100_000, 'a large one takes no room');
  const at = M.KINDS.indexOf('file'), data = rnd(500); M.KINDS.splice(at, 1); const mid = await lay('file', '{"name":"a.bin","type":"","size":500}', data); await until(() => anna.S.convs[cid].msgs[mid], 'it is kept'); T.ok(!anna.list().find((x) => x.cid === cid).msgs.some((m) => m.mid === mid), 'an app that does not know it shows nothing');
  await anna.save(); anna.stop(); M.KINDS.splice(at, 0, 'file'); const again = w.client({ store: anna.store, tendMs: 1e9 }); await again.open(); const m = again.list().find((x) => x.cid === cid).msgs.find((x) => x.mid === mid); T.ok(m?.kind === 'file' && JSON.parse(m.body).data === b64u(data), 'the next version has the whole of it'); w.stop();
});
await test('names that are long, and cut', async () => {
  const w = new World(); L.forEach((u) => w.add(u)); const name = '\u{1e922}\u{1e943}\u{1e944}\u{1e942}'.repeat(20), old = w.client({ tendMs: 1e9 }); await old.create({ name, servers: L, label: 'one' }); const { digits, done } = await old.linkStart(async () => true); done.catch(() => {});
  T.ok(await w.client({ tendMs: 1e9 }).linkJoin({ name, digits, servers: L, label: 'two' }).then(() => true, (e) => console.log(e.message)), 'a name of 80 letters with four bytes each gets a second device');
  const c = w.client({ tendMs: 1e9 }); await c.create({ name: 'anna@ex.se', display: 'A'.repeat(63) + '\u{1f600}', servers: L, label: 'x' }); T.ok(M.readCard(c.cardBytes).display === 'A'.repeat(63), 'a display name is not cut in the middle of an emoji'); w.stop();
});
T.end();
