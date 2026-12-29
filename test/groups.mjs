import { World, until, sleep, tester, texts } from './world.mjs'; import * as M from '../src/proto.mjs'; import * as P from '../src/prims.mjs';
export { World, until, sleep, tester, texts, M, P };
/** Groups made quickly, for the tests that came from readers. */
export const A = 'http://127.0.0.1:24006', B = 'http://127.0.0.1:24007', DAY = 86400_000, J = JSON.stringify;
export const world = (asks = false) => { const w = new World(); w.asks = asks; w.add(A); w.add(B); return w; };
export const mk = async (w, n, o = {}) => { const c = w.client({ poll: 200, tendMs: 1e9, ...o }); await c.create({ name: n + '@ex.se', display: n, servers: [A, B], label: 'L' }); return c; };
export const know = (a, b, how = 'code') => { a.putCard(b.cardBytes); a.setSelf('contact/' + b.outer.iid, { how }); };
export const card = (n) => M.makeCard(M.identity(P.randomBytes(32), n + '@ex.se'), 1, n, [A, B]), id = (b) => P.b64u(M.readCard(b).iid);
export const gen = (c, cid) => c.current(c.S.convs[cid]), ready = (c, cid, g, ms) => until(() => gen(c, cid)?.g >= g && gen(c, cid).head && !gen(c, cid).head.lack?.length, 'generation ' + g, ms);
export const see = (c, cid, t, ms) => until(() => texts(c, cid).includes(t), 'reads ' + t, ms), sent = (c) => until(() => !c.S.tickets.length && Object.values(c.S.boxes).every((b) => !Object.keys(b.todo).length), 'all is sent'), day = (c) => until(() => c.srvDay() === Math.floor(c.now() / DAY), 'the day is told');
export async function group(w, names, more = [], title = 'G') { const l = []; for (const n of names) l.push(await mk(w, n)); const a = l[0]; for (const c of l.slice(1)) { know(a, c); know(c, a); } for (const m of more) a.putCard(m);
  const cid = a.newConv([...l.slice(1).map((c) => c.outer.iid), ...more.map(id)], title); for (const c of l.slice(1)) await ready(c, cid, 1, 15000); return { l, cid }; }
