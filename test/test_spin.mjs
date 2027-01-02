// If a client believes that something is left to send, and nothing of it can be sent, whatever the reason: it must not go round and round without a pause. Then no timer, no other command and no signal would get through, for ever,
// and its memory could grow. So a round that has sent nothing is followed by a rest. Each case runs in a process of its own, for one that spins cannot be asked. node test_spin.mjs
import { World, until, sleep, texts } from './world.mjs'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const CASES = { believes: 'something is said to be left, and nothing is sent', kicks: 'each round asks for another one', well: 'nothing is wrong' }, U = [6, 7].map((i) => 'http://127.0.0.1:' + (22510 + i));
if (process.argv[2]) {
  const w = new World(), mk = async (n) => { const c = w.client({ poll: 150, tendMs: 1e9 }); await c.create({ name: n + '@ex.se', display: n, servers: U, label: 'L' }); return c; }; for (const u of U) w.add(u);
  const a = await mk('anna'), b = await mk('bob'); for (const [x, y] of [[a, b], [b, a]]) { x.putCard(y.cardBytes); x.setSelf('contact/' + y.outer.iid, { how: 'code' }); }
  const cid = a.newConv([b.outer.iid], ''), at = (x) => x.list().find((y) => y.cid === cid); await until(() => at(b), 'asked'); await b.accept(cid, true); await until(() => at(a)?.ready && at(b)?.ready, 'ready'); await sleep(400);
  let rounds = 0; const flush = a.flush.bind(a), todo = a.todo.bind(a); a.flush = async (u) => { rounds++; const n = await flush(u); if (process.argv[2] === 'kicks') a.kick(u); return n; }; if (process.argv[2] === 'believes') a.todo = (u) => { todo(u); return true; };
  console.log('begun'); for (const u of U) a.kick(u); await sleep(2000); const r = rounds; console.log('rounds ' + r);
  const slow = []; for (let i = 0; i < 5; i++) { const t = performance.now(); a.send(cid, 'text', 'word ' + i); await until(() => texts(b, cid).includes('word ' + i), 'word', 5000).catch(() => {}); slow.push(Math.round(performance.now() - t)); await sleep(300); }
  console.log('slowest ' + Math.max(...slow)); a.stop(); b.stop(); process.exit(0);
}
let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; };
for (const [k, what] of Object.entries(CASES)) {
  let out = '', err = ''; const p = spawn(process.execPath, ['--no-warnings', fileURLToPath(import.meta.url), k], { stdio: ['ignore', 'pipe', 'pipe'] }); p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
  const end = await Promise.race([new Promise((r) => p.on('exit', () => r(true))), sleep(25_000).then(() => false)]); if (!end) p.kill('SIGKILL'); const n = +(/rounds (\d+)/.exec(out)?.[1] ?? -1), s = +(/slowest (\d+)/.exec(out)?.[1] ?? -1);
  if (!out.includes('begun')) { ok(false, `${what}: the case did not begin: ${err.slice(0, 300)}`); continue; }
  ok(end && n >= 0, `${what}: its timers still run`); ok(n >= 0 && n <= 120, `     and it rests between its rounds (${n} in two seconds, two servers)`); ok(s >= 0 && s < 1000, `     and what is written then arrives at once (the slowest of five ${s} ms)`);
}
console.log(bad ? bad + ' FAIL' : 'all ok'); process.exit(bad ? 1 : 0);
