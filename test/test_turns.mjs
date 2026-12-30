// The queue of a chat's pictures (src/turns.mjs).
import { Turns } from '../src/turns.mjs'; import { tester } from './world.mjs'; const T0 = tester(), T = { ok: (c, w, d) => T0.ok(c, c || d === undefined ? w : `${w}: ${d}`) }, wait = (ms) => new Promise((y) => setTimeout(y, ms));
const some = (q) => { const s = { began: [], now: 0, most: 0, end: new Map() }; s.ask = (id) => q.ask(id, () => { s.began.push(id); s.most = Math.max(s.most, ++s.now); return new Promise((ok, no) => s.end.set(id, { ok: (v) => { s.now--; ok(v); }, no: (e) => { s.now--; no(e); } })); }); return s; };
{ const q = new Turns(2, 4, 60_000), s = some(q), got = []; for (const i of [1, 2, 3, 4, 5]) s.ask(i).then((v) => got.push(v), (e) => got.push(e.message)); await wait(5);
  T.ok(s.began.join() === '5,4', 'two at a time, the last one asked for first', s.began.join()); s.end.get(5).ok('five'); await wait(5); T.ok(s.began.join() === '5,4,3', 'one has come: the next begins', s.began.join());
  s.end.get(4).no(new Error('gone')); await wait(5); T.ok(s.began.join() === '5,4,3,2' && got.join() === 'five,gone', 'one that fails gives its place back too, and says so', got.join());
  s.ask(3); s.ask(2); await wait(5); T.ok(s.began.join() === '5,4,3,2', 'asked again while it is on its way: not begun once more', s.began.join());
  for (const i of [3, 2]) s.end.get(i).ok(i); await wait(5); s.end.get(1).ok(1); await wait(5); T.ok(s.most === 2 && q.held === 0 && q.going === 0 && !q.known.size && !q.queue.length, 'never more than two, and nothing is kept at the end', [s.most, q.held, q.going, q.known.size].join());
  s.ask(5); await wait(5); T.ok(s.began.at(-1) === 5, 'asked for after it has ended: fetched anew'); s.end.get(5).ok(); await wait(5); }
{ const q = new Turns(2, 4, 60_000), s = some(q); for (const i of ['a1', 'a2', 'a3', 'a4']) s.ask(i); await wait(5); for (const i of ['b1', 'b2', 'b3']) s.ask(i); for (const i of ['a1', 'a2', 'a3', 'a4']) s.ask(i); s.end.get('a4').ok(); s.end.get('a3').ok(); await wait(5);
  T.ok(s.began.join() === 'a4,a3,a2,a1', 'one chat, another, and back: the pictures one looks at go before the others', s.began.join()); }
{ const q = new Turns(2, 4, 50), s = some(q); for (let i = 1; i <= 9; i++) s.ask(i); await wait(20); T.ok(s.now === 2, 'slow: two first', s.now); await wait(300);
  T.ok(s.now === 4 && s.most === 4, 'they leave their place after a while, but never are more than four on their way', [s.now, s.most].join()); for (let i = 0; i < 9; i++) { for (const [k, e] of [...s.end]) { s.end.delete(k); e.ok(k); } await wait(5); }
  T.ok(s.began.length === 9 && s.most === 4 && q.held === 0 && q.going === 0, 'all come in the end, no place is lost or given back twice', [s.began.length, s.most, q.held, q.going].join()); }
{ const q = new Turns(), no = await q.ask('x', () => { throw new Error('at once'); }).catch((e) => e.message); T.ok(no === 'at once' && q.going === 0, 'one that throws at once', no); }
T0.end();
