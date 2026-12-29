// One invitation from a stranger, never accepted, and the receiver's app can send nothing more.
import { World, until, tester, texts, sleep } from './world.mjs';
import * as M from '../src/proto.mjs'; import * as P from '../src/prims.mjs';
const te = (s) => new TextEncoder().encode(s), T = tester(), A = 'http://127.0.0.1:22096', B = 'http://127.0.0.1:22097', S = [A, B], { b64u } = P;
const mk = async (w, name, o = {}) => { const c = await w.client(o).create({ name, display: name.split('@')[0], servers: S, label: name + ' 1' }); await w.confirm(c); return c; };
/** A self-made identity: it is registered nowhere. Its ticket holds a title of control characters: one byte each in the ticket, six in the JSON of the self store. */
function poison(w, to, ch = '\u0001') {
  const x = M.identity(P.randomBytes(32), 'nobody@nowhere.example'), card = M.makeCard(x, 1, 'Nobody', S); let n = 60_000, blob;
  do { n -= 100; blob = M.makeTicket(x, card, { r: P.randomBytes(16), g: 1, G: P.randomBytes(32), title: ch.repeat(n), servers: S }, to); } while (blob.length > 64_000); return { blob, n };
}
await T.test('a stranger with one ticket', async () => {
  const w = new World(); S.forEach((u) => w.add(u)); const a = await mk(w, 'anna@ex.se'), b = await mk(w, 'bob@ex.se'); const cid = a.newConv([a.addContact((await a.lookup('bob@ex.se')).card, 'lookup')]);
  await until(() => b.list().some((y) => y.cid === cid), 'request'); b.accept(cid, true); await until(() => b.list()[0].ready, 'open'); a.send(cid, 'text', 'before'); await until(() => texts(b, cid).includes('before'), 'before');
  // all that the stranger needs: Anna's card from the directory, which answers everybody
  const { card } = await w.net('http://127.0.0.1:8095', 'card', { name: 'anna@ex.se' }), { blob, n } = poison(w, M.readCard(P.unb64u(card)));
  console.log(`     ticket ${blob.length} bytes, title ${n} characters`); for (const u of S) await w.net(u, 'ticket', { iid: a.outer.iid, blob: b64u(blob) });
  await until(() => a.list().some((x) => x.request), 'the request is shown', 3000).catch(() => console.log('     (it is not shown)')); await sleep(1500);
  a.send(cid, 'text', 'after'); await sleep(6000);
  T.ok(texts(b, cid).includes('after'), 'what Anna writes to Bob after that still comes'); T.ok(a.sent(cid, a.list().find((x) => x.cid === cid).msgs.at(-1)) > 0, 'it has reached a server'); console.log('     what is said to Anna:', a.alarms.map((x) => x.text).join(' | ') || 'nothing');
  const bad = a.list().find((x) => x.request); if (bad) a.accept(bad.cid, false); await sleep(4000); T.ok(texts(b, cid).includes('after'), 'or after she has declined it');
  // another device of hers, and the same one opened again
  const st = a.store; await a.save(); a.stop(); await sleep(100); const a2 = w.client({ store: st }); await a2.open(); await sleep(3000); a2.send(cid, 'text', 'opened again'); await sleep(4000); T.ok(texts(b, cid).includes('opened again'), 'or when the app is opened again');
  const x = w.client(), { digits, done } = await a2.linkStart(async () => true); await Promise.all([x.linkJoin({ name: 'anna@ex.se', digits, servers: S, label: 'New' }), done]); await sleep(3000); const inn = x.list().find((y) => y.request);
  let sent = false; if (x.list().some((y) => y.cid === cid && y.ready)) { x.send(cid, 'text', 'from a new device'); await sleep(4000); sent = texts(b, cid).includes('from a new device'); } T.ok(sent, 'or from a new device of hers (it ' + (inn ? 'reads the same ticket: a server never lets go of it' : 'did not see the ticket') + ')');
  w.stop();
});
await T.test('the same ticket with a title of letters (control: this must pass)', async () => {
  const w = new World(); S.forEach((u) => w.add(u)); const a = await mk(w, 'anna@ex.se'), b = await mk(w, 'bob@ex.se'); const cid = a.newConv([a.addContact((await a.lookup('bob@ex.se')).card, 'lookup')]); await until(() => b.list().some((y) => y.cid === cid), 'request'); b.accept(cid, true);
  const { blob } = poison(w, M.readCard(a.cardBytes), 'x'); for (const u of S) await w.net(u, 'ticket', { iid: a.outer.iid, blob: b64u(blob) }); await until(() => a.list().some((x) => x.request), 'shown', 3000).catch(() => {}); await sleep(1500); a.send(cid, 'text', 'after'); await sleep(3000); T.ok(texts(b, cid).includes('after'), 'control'); w.stop();
});
await T.test('a server that refuses one message', async () => {
  const w = new World(); S.forEach((u) => w.add(u)); const a = await mk(w, 'anna@ex.se'), b = await mk(w, 'bob@ex.se'); const cid = a.newConv([a.addContact((await a.lookup('bob@ex.se')).card, 'lookup')]); await until(() => b.list().some((y) => y.cid === cid), 'request'); b.accept(cid, true); await until(() => b.list()[0].ready, 'open'); await sleep(500);
  for (const u of S) { const s = w.s.get(u), real = s.append.bind(s); s.bads = new Set(); s.append = (addr, blobs, ...o) => { if (addr !== 'self:' + a.outer.iid && blobs.some((y) => s.bads.has(b64u(y)))) throw Object.assign(new Error('no'), { code: 'bad', constructor: Error }); return real(addr, blobs, ...o); }; }
  const { No } = await import('../src/server.mjs'); for (const u of S) { const s = w.s.get(u), f = s.append; s.append = (...o) => { try { return f(...o); } catch (e) { throw new No(e.code || 'bad', e.message); } }; }
  for (const u of S) w.down.add(u); for (const x of ['first', 'refused', 'last']) a.send(cid, 'text', x); const g = a.S.convs[cid].gens.at(-1), m = Object.values(a.S.convs[cid].msgs).find((y) => y.body === 'refused'); for (const u of S) w.s.get(u).bads.add(a.S.boxes[g.key].todo[m.h].blob); for (const u of S) w.down.delete(u); a.wake();
  await until(() => texts(b, cid).includes('last'), 'last').catch(() => {}); T.ok(texts(b, cid).includes('first') && texts(b, cid).includes('last') && !texts(b, cid).includes('refused'), 'the others come'); T.ok(a.S.boxes[g.key].todo[m.h]?.to.length === 2, 'it is kept, and is not called sent'); for (const u of S) w.s.get(u).bads.clear(); { const real = a.now; a.now = () => real() + 4_000_000; } a.wake(); await until(() => texts(b, cid).includes('refused'), 'later', 8000).catch(() => {}); T.ok(texts(b, cid).includes('refused'), 'and it is sent when the server takes it, an hour later'); w.stop();
});
T.end();
