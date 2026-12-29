// A challenge is used once, also when the clock of the server jumps ahead and is set right, or is set back. node test_setback.mjs
import { Server } from '../src/server.mjs'; import * as M from '../src/proto.mjs'; import * as P from '../src/prims.mjs'; import { encode } from '../src/binson.mjs'; import { tester } from './groups.mjs'; import { direct } from './direct.mjs';
const { lp } = P, T = tester(), U = 'https://home.example';
for (const [name, steps] of [['the clock is right all the time', [0, 0]], ['set back an hour', [-3600, 0]], ['an hour ahead, and right again', [3600, 0]], ['five minutes ahead, and right again', [300, 0]]]) {
  let t = Date.UTC(2026, 11, 28, 20), s = new Server(':memory:', U, { now: () => t });
  const mk = async (n) => { const R = P.randomBytes(32), me = M.identity(R, n), ds = P.sig.keygen(P.randomBytes(32)), dpk = M.pkBytes(ds.publicKey), card = M.makeCard(me, 1, n, [U]), dev = M.devId(ds.publicKey), { c } = await direct(s, 'challenge', {}); const args = encode({ label: 'x' });
    await direct(s, 'register', Object.assign(Object.create(null), { iid: me.iid, dev, c, args, sig: M.sign(ds.secretKey, 'request', lp(U, c, 'register', me.iid, dev, args)), card, dpk, isig: M.sign(me.IK.secretKey, 'register', lp(U, c, dpk, card)) })); return { me, ds, dev }; };
  const a = await mk('anna@ex.se'), b = await mk('bob@ex.se'); t += 200_000;
  const unlock = async (x) => { const { c } = await direct(s, 'challenge', {}), args = encode({ E: P.kem.keygen(P.randomBytes(32)).publicKey }); return Object.assign(Object.create(null), { iid: x.me.iid, dev: x.dev, c, args, sig: M.sign(x.ds.secretKey, 'request', lp(U, c, 'unlock', x.me.iid, x.dev, args)) }); };
  const say = (q) => direct(s, 'unlock', q).then((r) => 'a session', (e) => e.code), q = await unlock(a); const first = await say(q), again = await say(q);
  t += 5000 + steps[0] * 1000; const other = await say(await unlock(b)); t += 5000 - steps[0] * 1000;          // somebody else opens a device while the clock is wrong
  const later = await say(q); console.log('  ', name, '|', first, again, other, later); T.ok(first === 'a session' && again === 'again' && later === 'again', name + ': the same signed request is refused'); s.close();
}
// an hour goes by after the use, and then the clock is set back an hour
{ let t = Date.UTC(2026, 11, 28, 20); const s = new Server(':memory:', U, { now: () => t });
  const mk1 = async (n) => { const R = P.randomBytes(32), me = M.identity(R, n), ds = P.sig.keygen(P.randomBytes(32)), dpk = M.pkBytes(ds.publicKey), card = M.makeCard(me, 1, n, [U]), dev = M.devId(ds.publicKey), { c } = await direct(s, 'challenge', {}), args = encode({ label: 'x' });
    await direct(s, 'register', Object.assign(Object.create(null), { iid: me.iid, dev, c, args, sig: M.sign(ds.secretKey, 'request', lp(U, c, 'register', me.iid, dev, args)), card, dpk, isig: M.sign(me.IK.secretKey, 'register', lp(U, c, dpk, card)) })); return { me, ds, dev }; };
  const a = await mk1('anna@ex.se'), b = await mk1('bob@ex.se'), unlock = async (x) => { const { c } = await direct(s, 'challenge', {}), args = encode({ E: P.kem.keygen(P.randomBytes(32)).publicKey }); return Object.assign(Object.create(null), { iid: x.me.iid, dev: x.dev, c, args, sig: M.sign(x.ds.secretKey, 'request', lp(U, c, 'unlock', x.me.iid, x.dev, args)) }); }, say = (q) => direct(s, 'unlock', q).then(() => 'a session', (e) => e.code);
  t += 200_000; const q = await unlock(a), first = await say(q); for (let i = 0; i < 12; i++) { t += 300_000; await say(await unlock(b)); } const hour = await say(q); t -= 3600_000 - 10_000; const later = await say(q);
  console.log('  ', first, '| after an hour:', hour, '| the clock set back an hour:', later); T.ok(later === 'again', 'the same signed request is refused after a plain set-back'); s.close(); }
T.end();
