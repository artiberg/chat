// The invitation to a newer list is lost, and the word in the old one has come: the word itself has the new key for those who stay, so there is nothing to ask. Who is out gets no answer.
import { World, until, sleep, texts } from './world.mjs'; let bad = 0; const ok = (c, t) => { console.log((c ? 'ok   ' : 'FAIL ') + t); if (!c) bad++; }, U = [6, 7].map((i) => 'http://127.0.0.1:809' + i), MIN = 1 / 1440;
for (const what of ['out', 'comes', 'full', 'both']) {
  const w = new World(), l = []; for (const u of U) w.add(u); for (const n of ['anna', 'bob', 'eve', 'dan']) { const c = w.client({ poll: 150, tendMs: 1e9 }); await c.create({ name: n + '@ex.se', display: n, servers: U, label: 'L' }); l.push(c); } const [a, b, e, d] = l; for (const x of l) for (const y of l) if (x !== y) { x.putCard(y.cardBytes); x.setSelf('contact/' + y.outer.iid, { how: 'code' }); }
  const cid = a.newConv([b.outer.iid, e.outer.iid], 'Team'), at = (c) => c.list().find((x) => x.cid === cid), id = (...c) => c.map((x) => x.outer.iid), say = `${what}: `, cur = (c) => c.current(c.S.convs[cid]).g; for (const c of [b, e]) { await until(() => at(c), 'asked'); await c.accept(cid, true); } await until(() => [a, b, e].every((c) => at(c)?.ready), 'ready'); await sleep(400);
  b.stop(); await sleep(150); const g0 = cur(a), rows = (u, sql, ...x) => w.s.get(u).db.prepare(sql)[/^SELECT/.test(sql) ? 'all' : 'run'](...x);
  if (what === 'full') for (const u of U) for (let i = 0; i < 500; i++) await d.net(u, 'ticket', { iid: b.outer.iid, blob: Buffer.from(crypto.getRandomValues(new Uint8Array(300))).toString('base64url') });
  await a.setMembers(cid, what === 'comes' ? id(a, b, e, d) : id(a, b)); await until(() => cur(a) > g0 && (what === 'full' || !a.S.tickets.length), 'the new list'); await sleep(500);
  if (what === 'full') a.S.tickets = []; else for (const u of U) rows(u, 'DELETE FROM blobs WHERE addr=?', 'inbox:' + b.outer.iid);          // full for fourteen days: Anna's app has given up
  if (what === 'both') { const g1 = cur(a); await a.setMembers(cid, id(a, d)); await until(() => cur(a) > g1 && !a.S.tickets.length, 'Bob is out as well'); await sleep(400); }
  let q = 0; const net = b.net.bind(b); b.net = (u, m, x, ...r) => { if (m === 'ticket' && x.iid === a.outer.iid) q++; return net(u, m, x, ...r); };
  b.start(); await until(() => what === 'both' ? Object.values(b.S.convs[cid].msgs).some((m) => m.kind === 'next') : b.view(b.S.convs[cid]).next.some((m) => m.to > g0), 'the word', 15000); await sleep(4500);          // the app looks every other second
  ok(q === 0 && cur(b) > g0, say + 'the word was enough');
  w.pass(2 * MIN); if (what === 'both') { await sleep(2500); let no = ''; try { b.send(cid, 'text', 'from Bob'); } catch (x) { no = x.message; } await sleep(600); ok(/not in this/.test(no) && ![a, d, e].some((c) => texts(c, cid).includes('from Bob')), say + `he is out himself: he is told, and nothing is sent`); for (const c of l) c.stop(); continue; }
  await until(() => cur(b) > g0, 'the list', 12000).catch(() => {}); ok(cur(b) > g0 && at(b).members.length === (what === 'comes' ? 4 : 2), say + 'he has the list');
  try { b.send(cid, 'text', 'from Bob'); } catch { /* seen below */ } await until(() => texts(a, cid).includes('from Bob'), 'read', 5000).catch(() => {}); await sleep(500); ok(texts(a, cid).includes('from Bob') && texts(e, cid).includes('from Bob') === (what === 'comes'), say + 'he writes there, and nobody else reads it'); ok(q === 0 && !b.S.convs[cid].q, say + 'nothing was asked');
  const e0 = e.S.convs[cid]; e.ask(e0); await sleep(700); ok(what === 'comes' || cur(e) === g0, say + 'who is out asks in vain'); for (const c of l) c.stop();
}
console.log(bad ? bad + ' FAIL' : 'all ok'); process.exit(bad ? 1 : 0);
