// Two devices of the one who started a group. The tablet has no network: somebody is taken out there, and then texts are written. Meanwhile the phone, which has not heard of it, has changed the group twice, so that its list has the higher
// number and counts. The tablet comes back and reads that list, with the one in it who is out. Nothing it has written may go under that list: its own store says who is out, and a new list comes in a moment.
import { world, group, know, mk, gen, until, sleep, tester, texts } from './groups.mjs'; const T = tester(), id = (c) => c.outer.iid;
const one = async (n) => {
  const w = world(), { l: [a, b, e], cid } = await group(w, ['anna', 'bob', 'eve']), d = await mk(w, 'dan'); know(a, d); know(d, a); await sleep(400);
  const t = w.client({ poll: 200, tendMs: 1e9 }), net = t.net; let cut = false, turn = 0; t.net = async (u, op, y, k) => { const was = turn; await sleep(30 + Math.random() * 50); if (cut || was !== turn) throw Object.assign(new Error('cut'), { code: 'net' }); return net(u, op, y, k); };
  const { digits, done } = await a.linkStart(async () => true); await Promise.all([t.linkJoin({ name: a.outer.name, digits, servers: a.outer.servers, label: 'Tablet' }), done]); await until(() => t.list().find((x) => x.cid === cid)?.ready, 'the tablet has the group', 15000); await sleep(1500);
  cut = true; turn++; await sleep(400); await t.setMembers(cid, [id(a), id(b)]); for (let i = 1; i <= 5; i++) t.send(cid, 'text', 'only for Bob ' + i);
  await a.setMembers(cid, [...gen(a, cid).head.members, id(d)]); await a.setMembers(cid, gen(a, cid).head.members, 'Two'); await until(() => gen(b, cid).g === 3, 'the lists of the phone'); await sleep(1500 + 400 * n); cut = false; t.wake();
  const had = (c) => texts(c, cid).filter((x) => x.startsWith('only for Bob')).length; await until(() => had(b) === 5 && !gen(b, cid).head.members.includes(id(e)) && !gen(a, cid).head.members.includes(id(e)), 'settled', 40000).catch(() => {}); await sleep(1500);
  t.send(cid, 'text', 'and this'); await until(() => texts(b, cid).includes('and this') && texts(d, cid).includes('and this'), 'the next one', 15000).catch(() => {}); const r = [had(b), had(e), texts(b, cid).includes('and this'), texts(e, cid).includes('and this'), gen(t, cid).head.members.length]; w.stop(); return r;
};
const l = await Promise.all([0, 1, 2, 3, 4].map(one)); T.ok(l.every((r) => r[1] === 0), 'who was taken out reads nothing of what was written after it: ' + l.map((r) => r[1])); T.ok(l.every((r) => r[0] === 5), 'the others read all of it: ' + l.map((r) => r[0]));
T.ok(l.every((r) => r[2] && !r[3]), 'and then one can write as always'); T.ok(l.every((r) => r[4] === 3), 'both changes hold: one out, one in: ' + l.map((r) => r[4])); T.end();
