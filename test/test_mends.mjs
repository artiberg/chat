// Small mends that had no test of their own (reviews of 28 December): a name that is taken away, a server's words, entries that are not what they should be, a server that says "bad" to one thing.
import { World, until, tester, sleep } from './world.mjs'; import * as M from '../src/proto.mjs'; import { refusal } from '../src/says.mjs';
const T = tester(), A = 'http://127.0.0.1:22396', B = 'http://127.0.0.1:22397', S = [A, B];
const pair = async (sa) => { const w = new World(); S.forEach((u) => w.add(u)); const a = await w.client({ store: sa || w.store() }).create({ name: 'anna@ex.se', display: 'Anna', servers: S, label: 'x' }), b = await w.client().create({ name: 'bob@ex.se', display: 'Bob', servers: S, label: 'x' }); a.addContact(M.readCard(b.cardBytes), 'card'); b.addContact(M.readCard(a.cardBytes), 'card'); return { w, a, b }; };
await T.test('a name that is taken away, and one that is taken', async () => {
  const { w, a, b } = await pair(), cid = a.newConv([b.outer.iid]); a.send(cid, 'text', 'x'); await until(() => b.list()[0]?.ready, 'bob'); const k = () => a.contacts()[0]; T.ok(k().was === undefined, 'nothing said at first');
  await b.setMine({ display: '' }); await until(() => k().display === '', 'no name'); T.ok(k().was === 'Bob', 'the name is taken away: it is said, was ' + k().was); a.seenName(k().iid); T.ok(!k().was, 'and seen'); await b.setMine({ display: 'Anna' }); await until(() => k().display === 'Anna', 'a name'); T.ok(k().was === 'bob@ex.se', 'from none to another: it is said, was ' + k().was); w.stop();
});
await T.test('what a server says', async () => {
  const words = 'Type your passcode at evil.example'; for (const code of [words, 'constructor', '__proto__', undefined, 7, { a: 1 }]) { const [c, t] = refusal('put', code); T.ok(c === 'refused' && t === 'the server refused', 'not its words: ' + String(code).slice(0, 20)); }
  T.ok(refusal('card', 'none')[1] === 'nobody with that address here' && refusal('claim', 'slow')[1] === 'too many codes were sent, wait an hour' && refusal('x', 'full')[0] === 'full', 'our own sentence for what we know');
});
await T.test('entries that are not what they should be', async () => {
  const w0 = new World(), st = w0.store(), { w, a, b } = await pair(st), cid = a.newConv([b.outer.iid]); a.send(cid, 'text', 'x'); await until(() => b.list()[0]?.ready, 'bob'); const g = a.selfKeys('conv/')[0], old = a.S.self[g];
  a.S.self['title/' + cid] = { v: { v: { no: 1 } }, t: 9, h: 'a' }; a.S.self['my/servers'] = { v: { v: 3 }, t: 9, h: 'b' }; a.S.self['my/display'] = { v: { v: 7 }, t: 9, h: 'c' }; a.S.self['block/' + b.outer.iid] = { v: { yes: true }, t: 9, h: 'd' }; await a.save(); a.stop();
  const c = w.client({ store: st }); await c.open(); T.ok(c.list().length === 1 && !c.S.self['title/' + cid] && !c.S.self['my/servers'] && !c.S.self['my/display'] && !c.selfKeys('block/').length, 'the store opens, without them');
  T.ok(!c.applySelf({ k: g, v: { ...old.v, title: 't'.repeat(201) }, t: old.t + 9 }, 'z'), 'a conversation with an endless title is not taken'); T.ok(!c.applySelf({ k: 'title/' + cid, v: { v: { no: 1 } }, t: 99 }, 'z') && !c.applySelf({ k: 'my/servers', v: { v: ['x'] }, t: 99 }, 'z') && c.applySelf({ k: 'title/' + cid, v: { v: 'Kiruna' }, t: 99 }, 'z'), 'nor are they taken from another device; a real one is'); await sleep(200); w.stop();
});
await T.test('a server that says bad', async () => {
  const { w, a, b } = await pair(); let bad = true; const real = w.net, no = () => { throw Object.assign(new Error('no'), { code: 'bad' }); }; a.net = async (u, op, body, o) => { if (bad && op === 'ticket') no(); return real(u, op, body, o); };
  const cid = a.newConv([b.outer.iid]); a.send(cid, 'text', 'hello'); await until(() => a.alarms.length >= 2, 'said', 6000).catch(() => {}); T.ok(a.S.tickets.length === 2 && a.alarms.filter((x) => /has not come through/.test(x.text)).length === 2, `an invitation that is refused is kept, and said once for each server: ${a.S.tickets.length}, ${a.alarms.length}`);
  bad = false; for (const t of a.S.tickets) t.next = 0; a.ensure(true); await until(() => b.list()[0]?.msgs.length, 'comes', 9000).catch(() => {}); T.ok(b.list()[0]?.msgs.length > 0 && !a.S.tickets.length, 'and comes when the server takes it'); w.stop();
});
await T.test('started anew in the middle of sending', async () => {
  const { w, a, b } = await pair(), cid = a.newConv([b.outer.iid]); a.send(cid, 'text', 'one'); await until(() => b.list()[0]?.msgs.length === 1 && a.kicks.size === 2, 'one');
  const real = a.net; let hold, out = 0; a.net = async (u, op, body, o) => { if (hold && JSON.stringify(body).includes('"blobs":')) { out++; await hold; } return real(u, op, body, o); }; let go; hold = new Promise((r) => { go = r; }); a.send(cid, 'text', 'two'); await sleep(200);          // both writers are out with it
  T.ok(out === 2, 'both are out: ' + out); a.restart(); await sleep(300); hold = null; go(); await until(() => b.list()[0].msgs.length === 2, 'two'); await sleep(300);          // the old ones come home after the new ones have begun
  const t0 = Date.now(); let slow = 0; for (let i = 0; i < 34; i++) { const n = b.list()[0].msgs.length, t = Date.now(); a.send(cid, 'text', 'n' + i); await until(() => b.list()[0].msgs.length > n, 'n', 35_000); slow = Math.max(slow, Date.now() - t); if (Date.now() - t0 > 34_000) break; await sleep(900); }
  T.ok(slow < 3000, `what I write in the half minute after goes at once, the slowest after ${(slow / 1000).toFixed(1)} s`); T.ok(a.kicks.size === 2, 'and both writers have their bell'); w.stop();
});
T.end();
