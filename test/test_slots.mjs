// Linking with 8 digits against a home server that is not honest: how many guesses does each side give away? (Found by a reader of the protocol description, 27 December 2026.)
import { World, until, tester, sleep } from './world.mjs'; import * as M from '../src/proto.mjs'; import * as P from '../src/prims.mjs'; import * as C from '../src/cpace.mjs';
const T = tester(), A = 'http://127.0.0.1:8096', B = 'http://127.0.0.1:8097', S = [A, B], { b64u, unb64u, lp, eq, H, kdf } = P, te = (s) => new TextEncoder().encode(s);
const join = (c, digits, o = {}) => c.linkJoin({ name: 'anna@ex.se', digits, servers: [A], label: 'New', ...o });
/** A slot made by the server itself with a guess, and the look at the answer that says whether it was right. */
function forge(iid, guess) {
  const sid = P.randomBytes(16), y = C.scalar(), ek = P.kem.keygen(P.randomBytes(32)), Ya = C.share(C.generator(te(guess), lp('link', unb64u(iid)), sid), y), msg = lp('link 1', sid, Ya, ek.publicKey);
  return { iid, msg: b64u(msg), right(v) { const [, Yb, ct, pk, label, tag] = P.unlp(unb64u(v), 6), K = kdf(H(C.isk(sid, C.secret(y, Yb), Ya, te('O'), Yb, te('N')), P.kem.decaps(ct, ek.secretKey)), 'link', H(msg, lp('link 2', Yb, ct, pk, label))); return eq(tag, P.mac(K, 'N')); } };
}
async function guesses(iids, right, at) {          // the server shows 60 slots; the one at place AT has the right digits
  const w = new World(); [A, B].forEach((u) => w.add(u)); const l = Array.from({ length: 60 }, (_, i) => forge(iids(i), i === at ? right : String(10_000_000 + i))); let n = 0, found = null; const asked = new Set();
  w.hook = (url, op, b) => { if (op === 'slot') return { open: l.map(({ iid, msg }) => ({ iid, msg })) }; if (op === 'slotanswer') { n++; const s = l.find((x) => x.msg === b.msg); asked.add(b.iid); if (s.right(b.answer)) found = n; return { i: 0 }; } if (op === 'slotwait') return { v: 'no' }; };
  const e = await join(w.client(), right).then(() => null, (x) => x.message); w.stop(); return { n, found, e, asked: asked.size };
}
const some = b64u(P.randomBytes(32)), many = Array.from({ length: 60 }, () => b64u(P.randomBytes(32)));
await T.test('the new device gives a server few guesses', async () => {
  const one = await guesses(() => some, '12345678', 40); T.ok(one.n === 1 && !one.found, '60 slots for one identity: one is answered, no more ' + JSON.stringify(one)); T.ok(/did not accept|more than one/.test(one.e || ''), 'and it says that it did not work: ' + one.e);
  const all = await guesses((i) => many[i], '12345678', 40); T.ok(all.n <= 5 && all.asked === all.n && !all.found, '60 slots for 60 identities: at most five, one for each ' + JSON.stringify(all));
});
await T.test('a server that answers nonsense', async () => {
  for (const [what, r] of [['nothing', {}], ['null', { open: null }], ['a word', { open: 'x' }], ['slots without a message', { open: [{ iid: some }, { iid: some, msg: 'x' }, null, 7] }]]) { const w = new World(); w.add(A); w.hook = (url, op) => (op === 'slot' ? r : undefined); await T.throws(() => join(w.client(), '12121212'), /No device of that name is waiting/, what + ': the usual sentence'); w.stop(); }
});
await T.test('the same digits typed again and again', async () => {
  const w = new World(); [A, B].forEach((u) => w.add(u)); let n = 0; w.hook = (url, op) => { if (op === 'slot') return { open: Array.from({ length: 9 }, () => { const { iid, msg } = forge(b64u(P.randomBytes(32)), '1'); return { iid, msg }; }) }; if (op === 'slotanswer') { n++; return { i: 0 }; } if (op === 'slotwait') return { v: 'no' }; };
  let e; for (let i = 0; i < 6; i++) await join(w.client(), '55554444', { servers: [i % 2 ? B : A] }).catch((x) => (e = x.message)); T.ok(n === 5 && /tried too often/.test(e), 'five answers in all, over both servers and every press, and then it says why ' + n + ' ' + e); await join(w.client(), '55554445').catch(() => {}); T.ok(n === 10, 'other digits begin anew'); w.stop();
});
await T.test('the name is used by others too: the digits still find the right one', async () => {
  const w = new World(); [A, B].forEach((u) => w.add(u)); const mk = async (label) => w.client().create({ name: 'anna@ex.se', display: 'Anna', servers: S, label }); const others = []; for (let i = 0; i < 3; i++) others.push(await mk('Other ' + i)); const a = await mk('Laptop');
  for (const o of others) (await o.linkStart(async () => true)).done.catch(() => {}); const { digits, done } = await a.linkStart(async () => true), c = w.client(); await Promise.all([join(c, digits), done]); T.ok(b64u(c.me.iid) === b64u(a.me.iid), 'three others with the name have a slot open: linked to the right one'); w.stop();
});
await T.test('five strangers have taken the name first, and keep a slot open: the directory knows whose it is', async () => {
  const w = new World(); [A, B].forEach((u) => w.add(u)); const mk = async (label) => w.client().create({ name: 'anna@ex.se', display: 'Anna', servers: S, label }); const before = []; for (let i = 0; i < 6; i++) before.push(await mk('Other ' + i)); const a = await mk('Laptop'); await w.confirm(a);
  let asked = 0; for (const o of before) (await o.linkStart(async () => (asked++, true))).done.catch(() => {}); const { digits, done } = await a.linkStart(async () => true), c = w.client(), all = await a.net(A, 'slot', { name: 'anna@ex.se' }); let seen = 0; for (let i = 0; i < 60; i++) if ((await a.net(A, 'slot', { name: 'anna@ex.se' })).open.some((x) => x.iid === a.outer.iid)) seen++; T.ok(all.open.length === 5 && seen > 0 && seen < 60, `by the name alone five are shown, by chance: hers in ${seen} of 60`);
  let sent = 0; w.hook = (u, op) => { if (op === 'slotanswer') sent++; }; await Promise.all([join(c, digits), done]); T.ok(b64u(c.me.iid) === b64u(a.me.iid) && sent === 1, `linked, with one try (${sent})`); for (const x of [...before, a, c]) x.stop(); w.stop();
});
await T.test('the old device takes twenty answers in all, also from two servers at once', async () => {
  const w = new World(); [A, B].forEach((u) => w.add(u)); const a = await w.client().create({ name: 'anna@ex.se', display: 'Anna', servers: S, label: 'Laptop' }); let asked = 0; const { digits, done } = await a.linkStart(async () => { asked++; return true; }); let end = null; done.then(() => (end = 'linked'), (e) => (end = e.message));
  for (let i = 0; i < 20; i++) { w.ip = `10.${i}.0.1`; await join(w.client(), String((Number(digits) + 1 + i) % 1e8).padStart(8, '0'), { servers: [i % 2 ? B : A] }).catch(() => {}); } w.ip = '10.99.0.1';
  const r = await Promise.all([A, B].map((u) => join(w.client(), digits, { servers: [u] }).then(() => 'linked', (e) => e.message))); await sleep(300); T.ok(!asked && !r.includes('linked') && /Too many/.test(end || ''), 'after twenty wrong ones the right digits open nothing, at neither server ' + JSON.stringify([asked, r, end])); w.stop();
});
T.end();
