// What the readers of reviews 2 to 4 wrote for their demonstrations, and test_review2 to 4 still use.
import { World, until, texts, sleep } from './world.mjs'; import { Client } from '../src/client.mjs'; import { Server, serve } from '../src/server.mjs'; import { Cards } from '../src/cards.mjs';
export { World, until, texts, sleep, Client, Server, serve, Cards }; export * as M from '../src/proto.mjs'; export * as P from '../src/prims.mjs';
export const A = 'http://127.0.0.1:8096', B = 'http://127.0.0.1:8097', C3 = 'http://127.0.0.1:8098', D4 = 'http://127.0.0.1:8099', S = [A, B];
export const world = (l = S) => { const w = new World(); l.forEach((u) => w.add(u)); return w; };
export const mk = async (w, name, o = {}) => { const c = await w.client(o).create({ name, display: o.display || name.split('@')[0], servers: o.servers || S, label: name + ' 1' }); await w.confirm(c).catch(() => {}); return c; };
export const link = async (w, a, label, o = {}) => { const x = w.client(o), { digits, done } = await a.linkStart(async () => true); await Promise.all([x.linkJoin({ name: a.me.name, digits, servers: a.outer.servers, label }), done]); return x; };
/** Accept a request (nothing of a conversation is fetched before that) and wait until it is there. */
export const yes = async (c, cid) => { await until(() => c.list().some((x) => !cid || x.cid === cid), 'the request'); const id = cid || c.list()[0].cid; c.accept(id, true); await until(() => c.list().find((x) => x.cid === id)?.ready, 'the conversation'); return id; };
export async function pair(w, oa, ob) { const a = await mk(w, 'anna@ex.se', oa), b = await mk(w, 'bob@ex.se', ob); const { card } = await a.lookup('bob@ex.se'), cid = a.newConv([a.addContact(card, 'lookup')]); await yes(b, cid); return { a, b, cid }; }
export const copyStore = (w, st) => { const n = w.store(); for (const [k, v] of st.m) n.m.set(k, v); return n; };
export const say = (...a) => console.log(...a);
