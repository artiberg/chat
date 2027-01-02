// A line that hangs (a tunnel, a hotel's Wi-Fi) is not a server that answers: the time a list of mine waits for a reading does not run out in it. Where answers come it does, or a list would wait for ever.
import { world, group, sleep, tester } from './groups.mjs'; const T = tester(), w = world(), { l: [a, b], cid } = await group(w, ['anna', 'bob', 'eve']); await sleep(1500);
let hangs = false, polls = 0; const net = a.net.bind(a), stuck = []; a.pollMs = 25_000; for (const u of a.servers()) a.kick(u); await sleep(500);
a.net = async (u, op, body, o) => { if (op === 'poll') polls++; if (hangs) await new Promise((ok, no) => { stuck.push(ok); o?.signal?.addEventListener('abort', () => no(Object.assign(new Error('given up'), { code: 'net' }))); }); return net(u, op, body, o); };
const held = () => Math.round(a.S.convs[cid].heldMs || 0);
hangs = true; for (const u of a.servers()) a.kick(u); await sleep(200); await a.setMembers(cid, a.S.convs[cid].gens.at(-1).head.members, 'Two'); a.count(); await sleep(8000);
T.ok(a.waiting(a.S.convs[cid]), 'the list waits'); T.ok(held() === 0, 'eight seconds in which nothing answers do not count: ' + held());
// answers come again, but the list itself cannot be laid: now the time runs
const put = a.put.bind(a); a.put = async () => { throw Object.assign(new Error('no'), { code: 'net' }); }; hangs = false; for (const f of stuck.splice(0)) f(); const t = performance.now(), h0 = held(); polls = 0; await sleep(9000); const h = held() - h0, dt = performance.now() - t;
T.ok(a.waiting(a.S.convs[cid]) && h > dt - 4500 && h < dt + 3500, `where answers come it counts: ${h} of ${Math.round(dt)} ms`); T.ok(polls < 40, 'and nobody is asked without end: ' + polls);
// two servers that answer in different seconds: the same time is not given twice (the first answer may bring up to three seconds from before)
{ hangs = true; await sleep(1500); const [u1, u2] = a.servers(), t1 = performance.now(), k = a.S.convs[cid]; k.heldMs = 1; for (let i = 0; i < 10; i++) { for (const u of [u1, u2]) { a.status.set(u, 'up'); a.gotAt.set(u, a.gotAt.get(u) || performance.now()); } if (i % 3 !== 2) a.spokeNow.add(i % 3 ? u2 : u1); await sleep(1000); } const got = held(), real = performance.now() - t1; T.ok(got > 5000 && got < real + 3100, `they answer in turn: ${got} of ${Math.round(real)} ms`); hangs = false; for (const f of stuck.splice(0)) f(); }
a.put = put; for (const u of a.servers()) a.kick(u); for (const f of [...a.naps]) f(); await sleep(6000); const seen = b.S.convs[cid].gens.at(-1).head?.title; T.ok(seen === 'Two' && !a.waiting(a.S.convs[cid]), `and in the end it is out: ${seen} ${a.waiting(a.S.convs[cid])}`); polls = 0; await sleep(3000); T.ok(polls < 8, 'then the servers are asked as seldom as before: ' + polls);
w.stop(); T.end();
