// What one server refuses holds up nothing else, whether it says 'bad' or 'field' (a request that does not fit its table); and a device's name goes on the wire whole, also when it is cut in the middle of an emoji.
import { World, until, texts, tester } from './world.mjs';
const T = tester(), A = 'http://127.0.0.1:1', B = 'http://127.0.0.1:2', sv = [A, B];
for (const word of ['bad', 'field', 'broken']) await T.test(`a server that says '${word}' of one blob`, async () => {
  const w = new World(); w.add(A); w.add(B); const a = w.client(), b = w.client(); await a.create({ name: 'anna@mail.example', servers: sv, label: 'a' }); await b.create({ name: 'bob@mail.example', servers: sv, label: 'b' }); await w.confirm(a); await w.confirm(b);
  const { card } = await a.lookup('bob@mail.example'), cid = a.newConv([a.addContact(card, 'lookup')]); a.send(cid, 'text', 'one'); await until(() => b.list().length, 'the first text'); b.accept(cid, true);
  let one = null; w.hook = (u, op, q) => { if (op === 'append' && (one ||= q.blobs[0]) && q.blobs.includes(one)) return Object.assign(new Error('no'), { code: word }); };
  a.send(cid, 'text', 'refused'); await until(() => one, 'the refused one'); a.send(cid, 'text', 'after'); await until(() => texts(b, cid).includes('after'), 'the text after it'); T.ok(!texts(b, cid).includes('refused'), 'the one is laid aside, and the next text comes'); w.stop();
});
await T.test('a server that stumbles for a while', async () => {
  const w = new World(); w.add(A); w.add(B); const a = w.client(), b = w.client(), said = []; a.onalarm = (x) => said.push(x); await a.create({ name: 'anna@mail.example', servers: sv, label: 'a' }); await b.create({ name: 'bob@mail.example', servers: sv, label: 'b' }); await w.confirm(a); await w.confirm(b);
  const { card } = await a.lookup('bob@mail.example'), cid = a.newConv([a.addContact(card, 'lookup')]); a.send(cid, 'text', 'one'); await until(() => b.list().length, 'the first text'); b.accept(cid, true); await until(() => !Object.values(a.S.boxes).some((x) => Object.keys(x.todo).length), 'all is laid');
  let n = 0; w.hook = (u, op) => { if (op === 'append') { n++; return Object.assign(new Error('no'), { code: 'broken' }); } }; a.send(cid, 'text', 'two'); await until(() => n >= 2, 'both have stumbled'); w.hook = null; const no = Object.values(a.S.boxes).flatMap((x) => Object.values(x.todo)).flatMap((x) => Object.values(x.no || {}));
  T.ok(no.length && no.every((x) => x - a.now() <= 60_000), 'it is tried again within a minute, not in an hour'); T.ok(![...said, ...(a.S.alarms || []).map((x) => x.text || x)].some((x) => /refused there/.test(x)), 'and nobody is told that something is refused'); w.stop();
});
await T.test('names of devices', async () => {
  const w = new World(); w.add(A); w.add(B); for (const [i, l] of ['x'.repeat(59) + '\u{1f600}', 'mobil \ud83d', 'mobil \u{1f600}'].entries()) { const c = w.client(); await c.create({ name: `n${i}@mail.example`, servers: sv, label: l }); T.ok(c.outer.label.isWellFormed() && (i < 2 || c.outer.label === l), 'made with ' + JSON.stringify(l).slice(-14)); } w.stop();
});
T.end();
