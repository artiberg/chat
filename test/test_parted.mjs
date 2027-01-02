// Two devices of the creator, each cut off from another server, change a group: a member's app that has read both lists writes nothing while the one that counts has somebody in it whom the other has out; and is never held without cause.
import { World, until, sleep, tester, texts } from './world.mjs'; const [A, B] = [6, 7].map((i) => 'http://127.0.0.1:809' + i), T = tester(), HELD = /Somebody has come or gone/;
async function group(names = ['anna', 'bob', 'eve', 'dan']) {
  const w = new World(); w.add(A); w.add(B); const cut = new Map(), mk = (o = {}) => { const c = w.client({ poll: 200, tendMs: 1e9, ...o, net: async (u, ...x) => { const lost = () => { if (cut.get(c)?.includes(u)) throw Object.assign(new Error('no answer from ' + u), { code: 'net' }); }; if (cut.get(c)?.includes(u)) await sleep(5); lost(); const r = await w.net(u, ...x); lost(); return r; } }); return c; };          // an answer that is on its way when the line is cut is lost too: on a slow machine it would else bring what this device is not to know
  const l = []; for (const n of names) { const c = mk(); await c.create({ name: n + '@ex.se', display: n, servers: [A, B], label: 'L' }); l.push(c); } w.know(...l);
  const [a, b, e, d] = l, id = (c) => c.outer.iid, cid = a.newConv([id(b), id(e)], 'Team'), yes = async (c) => { await until(() => c.list().length, 'asked'); await c.accept(cid, true); await until(() => c.list()[0].ready, 'ready'); }; await yes(b); await yes(e);
  const paper = await a.makePaper(), t = mk(); await t.usePaper(paper, { label: 'Tablet' }); await until(() => t.list()[0]?.ready, 'the tablet'); await sleep(1500);
  const cur = (c) => c.current(c.S.convs[cid]), inn = (c, x) => !!cur(c)?.head.members.includes(id(x)), change = async (c, add, out, title) => { const base = cur(c).head.members; await c.setMembers(cid, [...base.filter((i) => !out.some((x) => id(x) === i)), ...add.map(id).filter((i) => !base.includes(i))], title, base); };
  // what Bob's app does from now on: writes four times a second, and each time it is noted if it was held, and what for
  const s = { n: 0, held: 0, wrong: 0 }, talk = setInterval(() => { try { b.send(cid, 'text', 'later ' + s.n); s.n++; } catch (x) { if (HELD.test(x.message)) s.held++; else s.wrong++; } }, 250), eve = (from = 0) => texts(e, cid).filter((x) => /^later/.test(x) && +x.slice(6) >= from).length;
  return { w, cid, a, b, e, d, t, cut, cur, inn, change, s, eve, free: () => { try { b.listOk(b.S.convs[cid]); return true; } catch { return false; } }, yes, end: () => { clearInterval(talk); w.stop(); } };
}
const CASES = {
  async 'each on its own server: one takes Eve out, the other changes twice'() {
    const g = await group(), { a, b, d, t, s } = g; g.cut.set(a, [B]); g.cut.set(t, [A]); await sleep(700); await g.change(a, [], [g.e]); await until(() => !g.inn(b, g.e), 'Bob has read it'); const n0 = s.n; await sleep(600); await g.change(t, [d], []); await g.change(t, [], [], 'New name'); await until(() => g.cur(b).g === 3 && g.inn(b, g.e), 'and the other list, which counts');
    const h0 = s.held, k0 = s.n; await sleep(4000); T.ok(s.held > h0 && s.n === k0 && !g.free(), `held while the two are apart (${s.held - h0})`); g.cut.clear(); await until(() => g.free() && !g.inn(b, g.e), 'free again', 15000); await g.yes(d); await until(() => g.inn(b, d) && g.cur(b).head.title === 'New name', 'both changes', 15000); b.send(g.cid, 'text', 'at last'); await until(() => texts(d, g.cid).includes('at last'), 'Dan reads', 10000);
    await sleep(500); T.ok(g.eve(n0) === 0 && s.n > n0 && !texts(g.e, g.cid).includes('at last'), `and free as soon as they have heard of each other, with both changes; of the ${s.n - n0} texts written since Bob read that Eve is out, she reads ${g.eve(n0)}`); g.end();
  },
  async 'each on its own server: out and in again at the one, out at the other, later'() {
    const g = await group(), { a, b, t, s } = g; g.cut.set(a, [B]); g.cut.set(t, [A]); await sleep(700); await g.change(a, [], [g.e]); await sleep(300); await g.change(a, [g.e], []); await sleep(300); await g.change(t, [], [g.e]); await until(() => g.cur(b).g === 3 && b.view(b.S.convs[g.cid]).next.length >= 3, 'Bob has read all'); await sleep(300);
    const n0 = g.eve(), h0 = s.held, k0 = s.n; await sleep(3000); T.ok(s.held > h0 && s.n === k0 && g.eve() === n0, `held: what was said last is not known to the list that counts (${s.held - h0})`); g.cut.clear(); await until(() => g.free() && !g.inn(b, g.e), 'free again, without her', 15000); T.ok(true, 'free again, without her, as was said last'); g.end();
  },
  async 'each on its own server: out at the one; then out and in again at the other, later'() {
    const g = await group(), { a, b, t } = g; g.cut.set(a, [B]); g.cut.set(t, [A]); await sleep(700); await g.change(t, [], [g.e]); await sleep(300); await g.change(a, [], [g.e]); await sleep(300); await g.change(a, [g.e], []); await until(() => g.cur(b).g === 3 && g.inn(b, g.e), 'Bob has read it'); await sleep(1500);
    g.cut.clear(); await until(() => g.a.S.self['mem/' + g.cid + '/' + g.e.outer.iid]?.v.in && g.free() && g.inn(b, g.e), 'free again, with her', 20000); b.send(g.cid, 'text', 'at last'); await until(() => texts(g.e, g.cid).includes('at last'), 'Eve reads', 10000); T.ok(true, 'free again, with her in it, as was said last, though no new list was needed'); g.end();
  },
  async 'one device only: out, in, out, in, a new name; and Dan, who came in between'() {
    const g = await group(), { a, b, d, t, s } = g, seen = []; const look = setInterval(() => { for (const c of [b, d]) { const x = c.S?.convs[g.cid]; if (x && c.current(x) && c.parted(x)) seen.push(c === b ? 'Bob' : 'Dan'); } }, 5);
    for (const [add, out, title] of [[[], [g.e]], [[g.e], []], [[d], [], 'Two'], [[], [g.e]], [[g.e], [], 'Three']]) { await g.change(a, add, out, title); await sleep(500); if (add.includes(d)) await g.yes(d); } await until(() => [b, d, t].every((c) => g.cur(c)?.head.title === 'Three' && g.inn(c, g.e) && g.inn(c, d)), 'all is read', 15000);
    await g.change(t, [], [], 'Four'); await until(() => g.cur(b).head.title === 'Four' && g.cur(d).head.title === 'Four', 'the other device goes on from there'); await sleep(1500); clearInterval(look); T.ok(!seen.length && g.free() && !s.wrong, `never held for this (${seen.length}); Bob wrote ${s.n}`); b.send(g.cid, 'text', 'at last'); await until(() => texts(g.e, g.cid).includes('at last') && texts(d, g.cid).includes('at last'), 'both read', 10000); T.ok(true, 'and Eve and Dan read what is written'); g.end();
  },
  async 'a middle list that is gone, and somebody who was away: not held for what cannot be seen'() {
    const g = await group(), { a, b } = g; g.t.stop();          // as below: on a slow machine the other device would make a list too
    await g.change(a, [], [g.e]); await sleep(500); await g.change(a, [g.e], []); await until(() => g.cur(b).g >= 3 && g.inn(b, g.e), 'read'); const c = b.S.convs[g.cid], k = c.gens.find((x) => x.g === 2).key; T.ok(!b.parted(c), 'not held');
    for (const [mid, m] of Object.entries(c.msgs)) if (m.kind === 'next' && m.g === k) delete c.msgs[mid]; b.touch(c); T.ok(!b.parted(c), 'nor when the "next" between has been lost'); g.end();
  },
  async 'both sides end with the same people, by different ways, and with the same number'() {
    for (let i = 0; i < 8; i++) {          // which of the two counts is chance (the smaller id): until it is the one that does not know that Eve was out for a while
      const g = await group(), { a, b, d, t } = g; g.cut.set(a, [B]); g.cut.set(t, [A]); await sleep(700); await g.change(a, [], [g.e]); await g.change(a, [g.e], []); await g.change(t, [d], []); await g.change(t, [], [d]); await until(() => b.S.convs[g.cid].gens.filter((x) => x.g === 3 && x.head).length === 2, 'Bob has read both');
      const right = g.cur(b).key === g.cur(t).key; if (right) { T.ok(!b.parted(b.S.convs[g.cid]), 'not held: she is in both'); g.cut.clear(); await sleep(6000); T.ok(g.cur(b).g === 3 && g.free(), 'nor later, though no new list comes'); } g.end(); if (right) return;
    }
    T.ok(false, 'eight times the other one');
  },
  async 'Bob was out himself for a while, while the other device was cut off'() {
    const g = await group(), { a, b, d, t } = g; g.cut.set(t, [A, B]); await sleep(500); await g.change(a, [], [g.e]); await until(() => !g.inn(b, g.e), 'Eve is out'); await g.change(a, [d], [b]); await until(() => b.out(b.S.convs[g.cid]), 'Bob is out'); await sleep(300); await g.change(a, [b, g.e], []);
    await until(() => b.list().some((x) => x.cid === g.cid && !x.out), 'Bob is in again', 12000); await g.change(t, [], [], 'Two'); await sleep(300); g.cut.clear(); t.wake(); await until(() => g.cur(b)?.head.title === 'Two' && g.inn(b, g.e) && g.cur(a).key === g.cur(b).key && g.cur(t).key === g.cur(b).key, 'all the same', 20000);
    await sleep(3000); T.ok(g.free() && !b.parted(b.S.convs[g.cid]), 'he is not held for the part of the way that he could not read'); b.send(g.cid, 'text', 'at last'); await until(() => texts(g.e, g.cid).includes('at last'), 'Eve reads', 10000); T.ok(true, 'and Eve reads what he writes'); g.end();
  },
  async 'both devices take somebody out, one of them without a network; then the first one is taken in again'() {
    const g = await group(), { a, b, d, e, t } = g; await g.change(a, [d], []); await g.yes(d); await until(() => g.inn(t, d) && g.inn(b, d), 'four'); await sleep(500); g.cut.set(t, [A, B]); await sleep(300); await g.change(t, [], [d]); await g.change(t, [], [], 'New'); await g.change(a, [], [e]); await until(() => !g.inn(b, e), 'Eve is out'); await sleep(500);
    g.cut.clear(); t.wake(); await until(() => !g.inn(b, d) && !g.inn(b, e) && g.cur(b).head.title === 'New' && g.cur(a).key === g.cur(b).key, 'joined', 20000); await g.change(a, [e], []); await until(() => g.inn(b, e), 'Eve is back'); await sleep(2500);
    const only = b.S.convs[g.cid], keyed = Object.entries(only.msgs).filter(([, m]) => m.kind === 'next' && JSON.parse(m.body).keys), said = Object.values(only.msgs).filter((m) => m.kind === 'next' && JSON.parse(m.body).again); T.ok(g.free(), 'Bob is not held'); T.ok(only.gens.filter((x) => x.head && x.g < g.cur(b).g).every((x) => keyed.some(([, m]) => m.g === x.key)), 'each older list has a "next" with keys, the losing one too');
    // a creator's app of 0.10 lays only the one without keys there
    const lost = said.map((m) => m.g).filter((k) => keyed.some(([, m]) => m.g === k)); for (const [mid, m] of keyed) if (lost.includes(m.g) && only.gens.filter((x) => x.g === only.gens.find((y) => y.key === m.g).g).length === 2) delete only.msgs[mid]; b.touch(only); T.ok(said.length > 0 && !b.parted(only), 'nor with a creator whose app is 0.10, where that list has only the one without keys'); g.end();
  },
  async 'a "next" that takes Eve out, and its list never comes'() {
    const g = await group(), { a, b, e } = g; g.t.stop();          // the other device would now and then, on a slow machine, make a list too, and the numbers would be others
    await g.change(a, [], [], 'Two'); await until(() => g.cur(b).g === 2, 'two'); await g.change(a, [], [e]); await until(() => g.cur(b).g === 3, 'three'); await sleep(300); await g.change(a, [e], []); await until(() => g.inn(b, e), 'four'); await sleep(500);
    const c = b.S.convs[g.cid], x3 = c.gens.find((x) => x.g === 3 && x.head), top = g.cur(b); for (const [mid, m] of Object.entries(c.msgs)) if (m.kind === 'next' && m.g === x3.key) delete c.msgs[mid]; const two = c.gens.find((x) => x.g === 2);          // as if list 4 had been made from list 2 by the other device: it was in another way
    c.msgs.x = { ...Object.values(c.msgs).find((m) => m.kind === 'next' && m.g === two.key), body: JSON.stringify({ g: top.g, out: [], keys: [] }) }; const { head } = x3; b.touch(c); T.ok(b.parted(c), 'held, when the list without her is there'); x3.head = null; x3.at = b.now(); b.touch(c); T.ok(b.parted(c), 'held, while the list without her is on its way');
    x3.at -= 58_500; b.touch(c); T.ok(b.parted(c), 'for a minute'); await sleep(1700); T.ok(!b.parted(c), 'and no longer, also when nothing new comes'); x3.head = head; b.touch(c); T.ok(b.parted(c), 'held again if it comes after all'); g.end();
  },
  async 'the creator does not come back'() {
    const g = await group(), { a, b, d, t, s } = g; g.cut.set(a, [B]); g.cut.set(t, [A]); await sleep(700); await g.change(a, [], [g.e]); await until(() => !g.inn(b, g.e), 'Bob has read it'); const k1 = s.n; await g.change(t, [d], []); await g.change(t, [], [], 'New name'); await until(() => g.cur(b).g >= 3 && g.cur(b).head.title === 'New name', 'both'); a.stop(); t.stop(); await sleep(2800);
    let said = ''; try { b.send(g.cid, 'text', 'x'); } catch (x) { said = x.message; } T.ok(HELD.test(said), 'Bob is told why nothing is sent: ' + said); T.ok(s.held > 0 && !s.wrong, `held ${s.held} times, for no other reason (${s.wrong})`); T.ok(g.eve(k1) === 0, `nothing that he wrote after he knew has reached Eve (${g.eve(k1)})`); a.start(); g.cut.clear(); await until(() => g.free() && !g.inn(b, g.e), 'one of them is enough', 15000); T.ok(true, 'and one of the creator\'s devices, with a network, is enough to let him go on'); g.end();
  },
};
const want = process.argv[2]; await Promise.all(Object.entries(CASES).filter(([n]) => !want || n.includes(want)).map(async ([n, f]) => { try { await f(); } catch (e) { T.ok(false, n + ': ' + e.message); } })); T.end();
