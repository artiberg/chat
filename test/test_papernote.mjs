// Where a paper device is kept: a note that all my devices show, and that no server can read.
import { World, until, tester, sleep } from './world.mjs';
const T = tester(), A = 'http://127.0.0.1:8096', B = 'http://127.0.0.1:8097', S = [A, B], O = { tendMs: 150 }, NOTE = 'In the safe at the bank';
const world = () => { const w = new World(); S.forEach((u) => w.add(u)); return w; };
const mk = (w) => w.client(O).create({ name: 'anna@ex.se', display: 'Anna', servers: S, label: 'Laptop' });
const link = async (w, a, label) => { await sleep(5); const x = w.client(O), { digits, done } = await a.linkStart(async () => true); await Promise.all([x.linkJoin({ name: a.me.name, digits, servers: a.outer.servers, label }), done]); return x; };
const note = (c, id) => c.devices().find((d) => d.id === id)?.note;

await T.test('two paper devices are told apart, on all my devices', async () => {
  const w = world(), a = await mk(w), ph = await link(w, a, 'Phone'); const l1 = await a.makePaper(), p1 = a.newPaper; a.notePaper(p1, '  ' + NOTE + ' '); await a.makePaper(); const p2 = a.newPaper;
  T.ok(note(a, p1) === NOTE && note(a, p2) === '', 'the one has its note, the other has none'); await until(() => note(ph, p1) === NOTE && note(ph, p2) === '', 'the phone has it'); T.ok(true, 'and on the phone');
  ph.notePaper(p2, 'proton.me'); ph.notePaper(p1, 'At home'); await until(() => note(a, p1) === 'At home' && note(a, p2) === 'proton.me', 'changed there, seen here'); T.ok(true, 'an older one can get one, and a note can be changed, from any device');
  a.notePaper(p1, ''); await until(() => note(ph, p1) === '', 'taken away'); T.ok(true, 'and taken away'); a.notePaper(p1, NOTE); await until(() => note(ph, p1) === NOTE, 'back');
  for (const x of ph.news()) ph.told(x.id);
  for (const u of S) w.s.get(u).sql("UPDATE devs SET added=added-600000, seen=CASE WHEN seen>0 THEN seen-600000 ELSE 0 END").run(); await sleep(400);          // made ten minutes ago: use within the first minute is not told
  const n = w.client(O); await n.usePaper(l1, { label: 'New' }); await until(() => ph.news().some((x) => x.how === 'used'), 'the use is told'); T.ok(ph.news().find((x) => x.how === 'used').note === NOTE, 'the question about a used line says which one');
  await until(() => note(n, p1) === NOTE, 'the new device'); T.ok(true, 'who comes back by the line sees it too'); w.stop();
});
await T.test('no server can read it', async () => {
  const w = world(), a = await mk(w), ph = await link(w, a, 'Phone'); await a.makePaper(); const id = a.newPaper; a.notePaper(id, NOTE); await until(() => note(ph, id) === NOTE, 'it has been at the servers'); let rows = 0;
  for (const u of S) { const d = w.s.get(u); for (const { name } of d.sql("SELECT name FROM sqlite_master WHERE type='table'").all()) for (const r of d.sql(`SELECT * FROM "${name}"`).all()) { rows++; for (const v of Object.values(r)) if (Buffer.from(typeof v === 'object' && v ? v : String(v)).includes('safe at')) T.ok(false, `it lies in ${name}`); } T.ok(d.sql('SELECT label FROM devs WHERE dev=?').get(id).label === 'Paper device', 'the name at the server is the same for all'); }
  T.ok(rows > 20, 'it was looked for: ' + rows + ' rows'); w.stop();
});
await T.test('what does not fit is refused', async () => {
  const w = world(), a = await mk(w); await a.makePaper(); const id = a.newPaper;
  await T.throws(async () => a.notePaper(a.myDev(), 'x'), /paper/, 'only a paper device has one'); await T.throws(async () => a.notePaper('nobody', 'x'), /paper/, 'nor one that is not there');
  a.notePaper(id, 'x'.repeat(500)); T.ok(note(a, id).length === 200, 'a long one is cut'); for (const v of [7, null, {}, 'y'.repeat(201)]) T.ok(!a.fits({ k: 'note/' + id, v: { v }, t: 5 }), 'refused: ' + String(v).slice(0, 5)); w.stop();
});
T.end();
