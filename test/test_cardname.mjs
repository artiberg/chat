// A card with a name that would deceive (a letter that cannot be seen, an @ that is none, a name that is not in its one form) is no card, wherever it comes from. node test_cardname.mjs
import * as M from '../src/proto.mjs'; import * as P from '../src/prims.mjs'; import { World, tester, sleep } from './world.mjs'; const T = tester(), A = 'http://127.0.0.1:22296', { b64u } = P;
const ODD = ['x@y', 'bob\u3164@mail.example', 'i\u0307nfo@ex.se', 'bob\uff20mail.example', 'bob\ufe6bmail.example', 'bob\u24d0mail.example', 'Bob@mail.example', ' bob@mail.example'], GOOD = ['anna@ex.se', 'kalle', '\u0938\u0902\u092a\u0930\u094d\u0915@\u092d\u093e\u0930\u0924.\u092d\u093e\u0930\u0924'];
const card = (name) => { const x = M.identity(P.randomBytes(32), name); return { x, card: M.makeCard(x, 1, 'Somebody', [A]) }; }, says = (f) => { try { f(); return 'taken'; } catch (e) { return e.message; } };
await T.test('a card', async () => {
  for (const n of ODD) T.ok(says(() => M.readCard(card(n).card)) === 'bad card', 'refused: ' + JSON.stringify(n).replace(/[^\x20-\x7e]/g, (c) => '\\u' + c.charCodeAt(0).toString(16)));
  T.ok(GOOD.every((n) => says(() => M.readCard(card(n).card)) === 'taken'), 'taken: an address, a word, an address in Hindi');
});
await T.test('an invitation from such a one', async () => {
  const w = new World(); w.add(A); const a = w.client(); await a.create({ name: 'anna@ex.se', display: 'Anna', servers: [A], label: 'x' }); const to = M.readCard(a.cardBytes);
  const lay = async (n) => { const y = card(n); await a.net(A, 'ticket', { iid: a.outer.iid, blob: b64u(M.makeTicket(y.x, y.card, { r: P.randomBytes(16), g: 1, G: P.randomBytes(32), title: 'x', servers: [A] }, to)) }); };
  for (const n of ODD) await lay(n); await lay('new@ex.se'); await sleep(1500); T.ok(a.list().length === 1 && a.cardOf(a.list()[0].creator)?.name === 'new@ex.se', `only the honest one comes: ${a.list().length}`); T.ok(!a.alarms.length, 'and no alarm'); w.stop();
});
T.end();
