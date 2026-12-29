// A sender with a client of its own: node evil.mjs SERVER1,SERVER2 CARDS EMAIL. Then one line of JSON for each message on stdin: {"to": address, "kind", "body"}, and "and": more people, without a title; it says "sent" when it lies at the servers.
import { createInterface } from 'node:readline'; import { Client } from '../src/client.mjs'; import { edge } from '../src/edge.mjs'; import { ask } from '../src/wire.mjs';
const [, , servers, cards, email, display = 'Eve'] = process.argv, m = new Map(), store = { get: async (k) => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); }, many: async (l) => { for (const [k, v] of l) m.set(k, v); }, keys: async (p) => [...m.keys()].filter((k) => k.startsWith(p)), clear: async () => m.clear() };
const net = edge(ask, cards);
const c = new Client({ net, store, cards, log: () => {} }); await c.create({ name: email, display, servers: servers.split(','), label: 'x' }); await c.confirm((await c.claim()).demo); console.log('ready'); const convs = {}; c.named = () => {};          // it does not mind what it says itself
for await (const l of createInterface({ input: process.stdin })) {
  const { to, kind, body, title, out, and = [] } = JSON.parse(l), k = to + (title || '') + and;
  if (!convs[k]) { const l = []; for (const x of [to, ...and]) l.push(c.addContact((await c.lookup(x)).card, 'lookup')); convs[k] = c.newConv(l, title || ''); }
  if (kind) c.send(convs[k], kind, body); if (out) await c.setMembers(convs[k], [c.outer.iid]);
  while (Object.values(c.S.boxes).some((b) => Object.keys(b.todo).length) || c.S.tickets.length) await new Promise((r) => setTimeout(r, 50)); await new Promise((r) => setTimeout(r, 400)); console.log('sent');
}
