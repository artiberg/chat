// A home server that lies: every answer here fits the table (it is checked), and is meant to hurt the app all the same. And a member who writes nonsense. Two people write to each other meanwhile, over the honest server.
import { Server } from '../src/server.mjs'; import { World, until, tester, texts, sleep, call, subOf } from './world.mjs'; import { randomBytes as rnd, b64u, unb64u } from '../src/prims.mjs'; import * as M from '../src/proto.mjs'; import { HOME } from '../src/ops.mjs'; import { up } from '../src/edge.mjs'; import { encode, decode } from '../src/binson.mjs'; const T = tester();
let worst = 0, last = performance.now(); setInterval(() => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; }, 5).unref(); const stood = () => { const x = worst; worst = 0; return Math.round(x); }, day = () => Math.floor(Date.now() / 86400_000), size = (c) => JSON.stringify(c.S).length, big = { size: 8e6, values: 1e5 };
const setup = async (n) => {
  const w = new World(), [A, B] = [0, 1].map((i) => w.add(`http://127.0.0.1:${22700 + n * 2 + i}`)), mk = async (n) => { const c = w.client({ tendMs: 1e9 }); await c.create({ name: n + '@ex.se', display: n, servers: [A, B], label: 'one' }); await w.confirm(c); return c; }, anna = await mk('anna'), bo = await mk('bo');
  for (const [x, y] of [[anna, bo], [bo, anna]]) x.addContact((await x.lookup(y.me.name)).card, 'lookup'); const cid = anna.newConv([bo.outer.iid]), here = (c) => c.list().find((x) => x.cid === cid)?.ready; await until(() => here(anna) && here(bo), 'a conversation'); let k = 0, lies = 0; await sleep(300);
  /** B answers Anna's operation `op` with f(request, her conversation's place in it). undefined: honestly. */
  const lie = (op, f) => { w.hook = async (u, o, b) => { if (u !== B || o !== op || b.token !== anna.tokens.get(B)) return; const i = b.boxes?.findIndex((x) => !x.self && !x.inbox); if (i < 0) return; const r = await f(b, i); if (!r) return; const e = HOME[op].a(decode(encode(up(r), big), big)); if (e) T.ok(false, 'this lie does not fit the table, so it proves nothing:' + e); lies++; return r; }; };
  const talk = async () => { const s = 'text ' + k++; bo.send(cid, 'text', s); return until(() => texts(anna, cid).includes(s), s, 5000).then(() => true, () => false); }; return { w, A, B, anna, bo, cid, lie, talk, lies: () => lies };
};
const junk = (i, from, n) => ({ news: [{ i, blobs: Array.from({ length: n }, () => b64u(rnd(40))), days: Array(n).fill([5, 0]), from, next: from + n, end: from + n }], day: day() });
await T.test('an answer that names one box two thousand times', async () => {
  const { w, anna, lie, talk, lies } = await setup(0); let n = 0; for (let k = 0; k < 20_000; k++) anna.box([...anna.gidx.keys()][0]).have[b64u(rnd(32))] = 1;          // a box with much in it
  stood(); lie('poll', async (b, i) => { n++; await sleep(300); return { news: Array.from({ length: 2000 }, () => ({ i, blobs: [], days: [], from: 0, next: 1, end: 1 })), day: day() }; }); await until(() => n > 1, 'two such answers', 90_000); await sleep(500); const ms = stood();
  T.ok(lies() > 1 && ms < 3000, `the app does not stand still (${ms} ms)`); T.ok(await talk(), 'a text comes over the other server'); w.stop();
});
await T.test('junk without end from a server', async () => {
  const { w, anna, lie, talk, lies } = await setup(1), was = size(anna); lie('poll', async (b, i) => { await sleep(50); return junk(i, b.boxes[i].from, 4000); }); await until(() => lies() >= 10, 'ten answers', 30_000); T.ok(await talk(), 'a text comes meanwhile'); w.hook = null; await sleep(300);
  T.ok(size(anna) - was < 200_000, `it is not remembered: ${size(anna) - was} bytes for ${lies() * 4000} blobs`); w.stop();
});
await T.test('nonsense from a member, at honest servers', async () => {
  const { w, A, B, anna, bo, cid, talk } = await setup(2), g = bo.S.convs[cid].gens.at(-1), cap = bo.cap(bo.S.convs[cid], g), was = size(anna), at = () => Math.min(...[A, B].map((u) => anna.box(g.key).at[u]?.n || 0)), from = at();
  for (let k = 0; k < 10; k++) { const l = Array.from({ length: 200 }, () => rnd(40)), q = { rh: b64u(cap.rh), wpk: b64u(cap.wpk), blobs: l.map(b64u), sigs: l.map((x) => b64u(M.signBlob(cap, x))), days: l.map((x) => [10, 0, b64u(M.signDays(cap, x, 10, 0))]) }; for (const u of [A, B]) await call(w.s.get(u), 'append', q); }
  await until(() => at() >= from + 2000, 'all of it has been read', 20_000); T.ok(await talk(), 'a text comes after it'); T.ok(size(anna) - was < 20_000, `it is not remembered: ${size(anna) - was} bytes for 2000 blobs`); w.stop();
});
await T.test('a list of devices that nobody has', async () => {
  const { w, B, anna, lie, talk, lies } = await setup(3), was = size(anna); lie('devices', () => ({ devices: [{ dev: anna.myDev(), label: 'one', added: 1, seen: 1, blocked: 0, half: true, wrong: 0 }, ...Array.from({ length: 599 }, () => ({ dev: b64u(rnd(32)), label: 'Sign in at www.evil.example', added: Date.now(), seen: 1, blocked: 0, half: false, wrong: 9 }))] }));
  for (let k = 0; k < 3; k++) await T.throws(() => anna.askDevs(B), /no server may have/, 'more than a server may have: a wrong answer'); const l = anna.alarms.map((x) => x.text); T.ok(lies() >= 3 && l.length < 5, `few words about it: ${l.length}`); T.ok(!l.some((x) => x.includes('evil')), "and none of the server's own"); T.ok(size(anna) - was < 20_000, `not remembered: ${size(anna) - was} bytes`); T.ok(await talk(), 'a text comes'); w.stop();
});
await T.test('lists of sixty devices that nobody has, others each time', async () => {
  const { w, B, anna, lie, talk } = await setup(5), was = size(anna); lie('devices', () => ({ devices: [{ dev: anna.myDev(), label: 'one', added: 1, seen: 1, blocked: 0, half: true, wrong: 0 }, ...Array.from({ length: 60 }, () => ({ dev: b64u(rnd(32)), label: 'Sign in at www.evil.example', added: Date.now(), seen: 1, blocked: 0, half: false, wrong: 9, by: b64u(rnd(32)) }))] }));
  for (let k = 0; k < 5; k++) await anna.askDevs(B); const one = size(anna) - was; for (let k = 0; k < 20; k++) await anna.askDevs(B); T.ok(size(anna) - was < one * 2, `only the last list is remembered: ${one} bytes after five, ${size(anna) - was} after twenty-five`); T.ok(!anna.alarms.some((x) => x.text.includes('evil')), 'no words of the server'); T.ok(await talk(), 'a text comes'); w.stop();
});
await T.test('news with nothing in it, and numbers at the end of what a number holds', async () => {
  const { w, anna, lie, talk } = await setup(4), x = 2 ** 53 - 1; let n = 0; lie('poll', (b, i) => { n++; return { news: [{ i, blobs: [], days: [], from: b.boxes[i].from, next: b.boxes[i].from + 1, end: b.boxes[i].from + 1 }], day: day() }; }); await sleep(3000); T.ok(n > 0 && n < 60, `the app does not ask without a pause: ${n} times in 3 s`); T.ok(await talk(), 'a text comes');
  n = 0; lie('poll', (b, i) => { n++; return { news: b.boxes[i].from === x ? [] : [{ i, blobs: [b64u(rnd(50))], days: [[x, 1]], from: x, next: x, end: x }], day: x }; }); await until(() => n > 1, 'far', 20_000); T.ok(await talk(), 'a text comes'); w.hook = null; await sleep(500); T.ok(await talk() && !anna.alarms.length, 'and when the server is honest again'); w.stop();
});
await T.test('my own store, that has no end at one server, when it is tidied', async () => {
  const { w, B, anna, talk } = await setup(9), { setFlagsFromString } = await import('node:v8'), { runInNewContext } = await import('node:vm'); setFlagsFromString('--expose_gc'); const gc = runInNewContext('gc'), heap = () => { gc(); return process.memoryUsage().heapUsed / 1e6; }; await until(() => anna.level?.size === 2, 'both read to the end', 20_000); const was = heap(); let n = 0, most = 0;
  w.hook = async (u, op, b) => { if (u !== B || op !== 'poll' || b.token !== anna.tokens.get(B) || b.wait !== 0 || b.boxes.length !== 1 || !b.boxes[0].self) return; if (++n > 60) return Object.assign(new Error('enough'), { code: 'net' }); if (n % 20 === 0) most = Math.max(most, heap() - was); const from = b.boxes[0].from; return { news: [{ i: 0, blobs: Array.from({ length: 5000 }, () => b64u(rnd(40))), days: Array(5000).fill([]), from, next: from + 5000, end: from + 10_000 }], day: day() }; };
  await anna.tidy(true); T.ok(n > 60 && most < 15, `what cannot be read is not remembered: ${Math.round(most)} MB for 300,000 blobs`); w.hook = null; T.ok(await talk(), 'a text comes after it'); w.stop();
});
await T.test('my own store, with more devices to ring than a server takes in one question', async () => {          // written by somebody who has my key: the paper line, or a device that was stolen open
  const { w, anna, bo, cid, talk } = await setup(10); for (let k = 0; k < 110; k++) anna.setSelf('push/' + b64u(rnd(32)), { id: b64u(rnd(16)), url: 'https://fcm.googleapis.com/fcm/send/' + k, sk: b64u(rnd(32)), t: 1 }); await sleep(1000);
  T.ok(await talk(), 'a text comes'); anna.look(true); await sleep(300); T.ok(await talk(), 'and when she looks at the app'); anna.send(cid, 'text', 'mine'); T.ok(await until(() => texts(bo, cid).includes('mine'), 'mine', 5000).then(() => true, () => false), 'and hers goes out'); w.stop();
});
await T.test('a leave with much in it', async () => {
  const me = M.identity(rnd(32), 'x@ex.se'), body = 'x'.repeat(200_000), k = { key: rnd(32), addr: rnd(32) }, blob = M.makeMsg(me, k, { cid: rnd(32), g: 1, t: 1, after: [], kind: 'leave', body }).blob, m = M.openMsg(k, blob); T.ok(m.kind === 'leave' && m.body === '' && M.bodyOk('leave', m.body), 'it counts, and what was in it is not kept');
});
await T.test('one home server lays the key of my paper line at the other one, under an identity of its own', async () => {
  const w = new World(), A = w.add('http://127.0.0.1:22991'), B = w.add('http://127.0.0.1:22992'), mk = async (x, servers) => { const c = w.client({ tendMs: 1e9 }); await c.create({ name: x + '@ex.se', display: x, servers, label: 'one' }); await w.confirm(c); return c; }, anna = await mk('anna', [A, B]), evil = await mk('evil', [B]); let laid = 0;
  w.hook = async (url, op, b) => { if (op !== 'add' || b.iid === evil.outer.iid) return; const { pk } = decode(b.args instanceof Uint8Array ? b.args : unb64u(b.args), { depth: 3, values: 1000 }); if (url === A && !laid++) await evil.signedReq(B, 'add', { pk: b64u(pk), label: 'x' }); if (url === B) await sleep(400); };
  const line = await anna.makePaper(); w.hook = null; T.ok(laid && !anna.alarms.length, 'it was laid there first, and nobody saw it'); anna.stop(); w.down.add(A);
  T.ok(await w.client({ tendMs: 1e9 }).usePaper(line, { label: 'new' }).then(() => true, () => false), 'and the line works with the honest one alone'); w.stop();
});
await T.test('a small question that names one subscription many times', async () => {
  const s = new Server(':memory:', 'http://127.0.0.1:22993'), box = () => ({ rcap: b64u(rnd(32)), wpk: b64u(rnd(32)) }), id = b64u(rnd(16)), x = subOf('https://fcm.googleapis.com/fcm/send/x', 'http://127.0.0.1:22993'), sub = { ...x, id, key: b64u(x.key) };
  for (const add of [false, true]) await call(s, 'pushon', { ...sub, ...(add ? { add } : {}), boxes: Array.from({ length: 2000 }, box) }); let n = 0; const sql = s.sql.bind(s); s.sql = (q) => { if (/FROM subbox/.test(q)) n++; return sql(q); };
  await call(s, 'poll', { wait: 0, boxes: [], seen: Array(64).fill(id) }); T.ok(n === 0, `no box is read: nothing is looked up (${n})`); await call(s, 'poll', { wait: 0, boxes: [{ ...box(), from: 0 }], seen: Array(64).fill(id) }); T.ok(n === 1, `a box is read: once (${n})`); s.close();
});
await T.test('somebody opens slots for new devices under many identities', async () => {
  const w = new World(), A = w.add('http://127.0.0.1:22994'), s = w.s.get(A), anna = w.client({ tendMs: 1e9 }); await anna.create({ name: 'anna@ex.se', display: 'a', servers: [A], label: 'one' }); const token = await anna.token(A), open = (ip) => call(s, 'slotopen', { token, msg: b64u(rnd(40)) }, ip).then(() => 'ok', (e) => e.code);
  for (let i = 0; i < 20; i++) s.slots.set('x' + i, { at: Date.now(), msg: rnd(40), net: '1.2.3.4', answers: [], shut: false });
  T.ok(await open('1.2.3.4') === 'slow', 'twenty from one address, no more'); T.ok(await open('1.2.3.5') === 'ok' && await open('1.2.3.5') === 'ok', 'from another one it goes on, also once more'); for (let i = 0; i < 20; i++) s.slots.get('x' + i).shut = true; T.ok(await open('1.2.3.4') === 'ok', 'those that are closed do not count'); w.pass(1 / 24); s.round(true); T.ok(s.slots.size === 0, 'and the hourly round takes away what is old'); w.stop();
});
await T.test('a home server repeats one answer without end while the digits are shown', async () => {
  const w = new World(), A = w.add('http://127.0.0.1:22995'), B = w.add('http://127.0.0.1:22996'), a = w.client({ tendMs: 1e9 }); await a.create({ name: 'anna@ex.se', display: 'A', servers: [A, B], label: 'one' }); await w.confirm(a); let lies = 0, last = 0; const same = b64u(rnd(3000));
  w.hook = async (u, op, b) => { if (u !== A) return; if (op === 'slotwait' && b.i === undefined) { lies++; await sleep(5); return { answers: Array(20).fill(same) }; } if (op === 'slotlast') { last++; return {}; } };
  const { digits, done } = await a.linkStart(async () => true); done.catch(() => {}); await sleep(1000); T.ok(lies && last <= 20, `it is not listened to for ever: ${lies} times twenty answers, ${last} last words`);
  T.ok(await w.client({ tendMs: 1e9 }).linkJoin({ name: 'anna@ex.se', digits, servers: [A, B], label: 'two' }).then(() => true, () => false), 'and the true device is added through the other one'); w.stop();
});
T.end();
