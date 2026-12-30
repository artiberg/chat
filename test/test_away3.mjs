// Away for more than sixty days: the last ten days are read also where the list was changed in them; a list that one was not in stays closed.
import { World, until, sleep, tester, texts, call } from './world.mjs'; import * as M from '../src/proto.mjs'; import * as P from '../src/prims.mjs';
const T = tester(), [A, B] = [6, 7].map((i) => 'http://127.0.0.1:809' + i), DAY = 86400_000;
async function start(form, names) { const w = new World(); w.add(A); w.add(B); const l = []; for (const n of names) { const c = w.client({ poll: 200, tendMs: 1e9 }); await c.create({ name: n + '@ex.se', display: n, servers: [A, B], label: 'L' }); l.push(c); } for (const c of l) for (const d of l) if (c !== d) c.putCard(d.cardBytes); const cid = l[0].newConv(l.slice(1).map((c) => c.outer.iid), names.length > 2 ? 'Team' : ''); for (const c of l.slice(1)) { await until(() => c.list().length, 'asked'); await c.accept(cid, true); await until(() => c.list()[0].ready, 'ready'); } return { w, cid, l }; }
const day = (c) => until(() => c.srvDay() === Math.floor(c.now() / DAY), 'the day');
const run = async (inBetween, long) => {          // long: Anna's app is open long enough to renew the lists, and then everybody is invited anew; else only for a moment
  const { w, cid, l: [a, b, e] } = await start(3, ['anna', 'bob', 'eve']), A1 = a.outer.iid, B1 = b.outer.iid, E1 = e.outer.iid; a.send(cid, 'text', 'hello all'); await until(() => texts(b, cid).length && texts(e, cid).length, 'hello'); await sleep(500); b.stop(); e.stop();
  await a.setMembers(cid, [A1, B1]); await sleep(500); await a.setMembers(cid, [A1, B1, E1]); await sleep(500); a.send(cid, 'text', 'long ago'); await sleep(500);          // the ways from list to list, that Bob will not find any more
  for (const d of [30, 35]) { a.stop(); w.pass(d); a.start(); await day(a); await sleep(400); if (long) { await a.renew(true); await sleep(600); } }
  if (long) { a.send(cid, 'text', 'in the long list'); await sleep(500); }
  await a.setMembers(cid, [A1, B1]); await sleep(400); a.send(cid, 'text', 'before the change'); await sleep(500);
  if (inBetween) { await a.setMembers(cid, [A1, E1]); await sleep(400); a.send(cid, 'text', 'not for Bob'); await sleep(500); }
  await a.setMembers(cid, [A1, B1, E1]); await sleep(400); a.send(cid, 'text', 'after it'); await sleep(600);
  b.start(); await day(b); await until(() => texts(b, cid).some((s) => /after it/.test(s)), 'the newest list', 15000); await until(() => texts(b, cid).some((s) => /before the change/.test(s)), 'the list before it', 12000).catch(() => {}); await sleep(1500); const t = texts(b, cid).join('|'), v = b.list().find((x) => x.cid === cid);
  T.ok(/before the change/.test(t), (inBetween ? 'out for a while in between: ' : '') + 'the text from the list before the newest: ' + t); T.ok(!long || /in the long list/.test(t), 'and one from the list that stood for all that time'); T.ok(!/not for Bob/.test(t), 'nothing from a list that Bob was not in'); T.ok(!/long ago/.test(t), 'and nothing older than ten days');
  T.ok(!v.lost.length && !v.behind, 'nothing is said to be missing: ' + v.lost); const n = a.S.convs[cid].gens.length, had = b.S.convs[cid].gens.length; T.ok(b.S.convs[cid].gens.every((g) => g.head?.members.includes(B1) !== false), `Bob has no key of a list without Bob (${had} of ${n})`);
  const t0 = Date.now(); await until(() => !b.away(b.S.convs[cid]), 'the question is answered', 20000);          // the one who began the group answers every two seconds
  b.send(cid, 'text', 'Bob is back'); await until(() => texts(a, cid).some((s) => /is back/.test(s)), 'Bob can write', 8000); T.ok(true, 'and Bob can write'); w.stop();
};
for (const long of [false, true]) for (const x of [false, true]) await run(x, long);
T.end();
