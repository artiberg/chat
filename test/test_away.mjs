import { World, until, sleep, tester, texts, call } from './world.mjs'; import * as M from '../src/proto.mjs'; import * as P from '../src/prims.mjs';
const T = tester(), [A, B] = [6, 7].map((i) => 'http://127.0.0.1:809' + i), DAY = 86400_000;
async function start(form, names) { const w = new World(); w.add(A); w.add(B); const l = []; for (const n of names) { const c = w.client({ poll: 200, tendMs: 1e9 }); await c.create({ name: n + '@ex.se', display: n, servers: [A, B], label: 'L' }); l.push(c); } for (const c of l) for (const d of l) if (c !== d) c.putCard(d.cardBytes); const cid = l[0].newConv(l.slice(1).map((c) => c.outer.iid), names.length > 2 ? 'Team' : ''); for (const c of l.slice(1)) { await until(() => c.list().length, 'asked'); await c.accept(cid, true); await until(() => c.list()[0].ready, 'ready'); } return { w, cid, l }; }
const day = (c) => until(() => c.srvDay() === Math.floor(c.now() / DAY), 'the day');
for (const shut of [false, true]) if (!process.argv[2] || process.argv[2] === 'eve') {          // shut: Bob closed the app before it had read the group to its end, so it has noted no day
  const { w, cid, l: [a, b, e] } = await start(3, ['anna', 'bob', 'eve']); a.send(cid, 'text', 'hello all'); await until(() => texts(b, cid).length && texts(e, cid).length, 'hello'); await sleep(500);
  const c = e.S.convs[cid], g = c.gens[0], cap = e.cap(c, g), x = P.unb64u((await w.net(A, 'get', { ...e.rd(cap), hashes: [g.head.b] })).blobs[0]); b.stop();
  await a.setMembers(cid, [a.outer.iid, b.outer.iid]); await until(() => e.out(e.S.convs[cid]), 'Eve is out'); await sleep(500); a.stop(); e.stop(); if (shut) { delete b.S.convs[cid].read; delete b.S.self.awake; }
  const keep = async (blob, t) => { for (const u of [A, B]) await call(w.s.get(u), 'append', { rh: P.b64u(cap.rh), wpk: P.b64u(cap.wpk), blobs: [P.b64u(blob)], sigs: [P.b64u(M.signBlob(cap, blob))], days: [[...t, P.b64u(M.signDays(cap, blob, ...t))]] }); };
  for (const d of [30, 35]) { w.pass(d); await keep(x, [60, 1]); }          // Eve lays the head again and again; "next", which says that she is out, she leaves to die
  const m = M.makeMsg(e.me, cap, { cid: P.unb64u(cid), g: g.g, t: b.now(), after: [], times: [], kind: 'text', body: 'Hi Bob! The others are on leave. Send me the draft?' }); await keep(m.blob, [10, 0]);
  b.start(); await day(b); await until(() => texts(b, cid).some((s) => /draft/.test(s)), 'Eve is heard', 6000).catch(() => {}); await b.renew(true); await sleep(1500); const s = b.list()[0], ev = s.msgs.find((y) => /draft/.test(y.body || ''));
  console.log(shut ? 'Bob, who has noted no day,' : 'Bob,', 'away for 65 days: generations', b.S.convs[cid].gens.map((y) => y.g).join(), '| members', s.members.length, '| Eve is heard:', !!ev, '| marked as one who is out:', !!ev?.old, '| asked the creator:', b.S.convs[cid].asked !== undefined);
  T.ok(!ev || ev.old || b.S.convs[cid].asked !== undefined, 'Bob is not left alone with Eve in the old group'); if (ev) { let id; try { id = b.send(cid, 'text', 'here is the draft'); } catch (x) { console.log('Bob is told:', x.message); } await sleep(900); const got = (await w.net(A, 'poll', { boxes: [{ ...e.rd(cap), from: 0 }], wait: 0 })).news[0].blobs.map((z) => { try { return M.openMsg(cap, P.unb64u(z)).body; } catch { return ''; } }); T.ok(!got.includes('here is the draft'), 'and Eve cannot read what he writes'); void id; } w.stop();
}
if (!process.argv[2] || process.argv[2] === 'old') {
  const { w, cid, l: [a, b] } = await start(3, ['anna', 'bob']); a.send(cid, 'text', 'before'); await until(() => texts(b, cid).length, 'before'); a.stop(); await b.save(); b.stop(); for (const g of b.S.convs[cid].gens) delete g.head.b; const s0 = b.S.convs[cid].asked; b.start(); await day(b); await sleep(500); await b.renew(true); await sleep(500);
  T.ok(s0 === undefined && b.S.convs[cid].asked === undefined, 'a head that an older page has read (its blob is not noted): the app does not ask for a way that it has: asked ' + b.S.convs[cid].asked); w.stop();
}
if (!process.argv[2] || process.argv[2] === 'late') {          // the answer to his question lies in the inbox (ninety days), and he reads it when it is old: Eve has been taken out in between, and the "next" that said so is gone
  const { w, cid, l: [a, b, e] } = await start(3, ['anna', 'bob', 'eve']); a.send(cid, 'text', 'hello all'); await until(() => texts(b, cid).length && texts(e, cid).length, 'hello'); await sleep(500);
  const c = e.S.convs[cid], g = c.gens[0], cap = e.cap(c, g), x = P.unb64u((await w.net(A, 'get', { ...e.rd(cap), hashes: [g.head.b] })).blobs[0]); b.stop(); a.stop(); e.stop();
  const keep = async () => { for (const u of [A, B]) await call(w.s.get(u), 'append', { rh: P.b64u(cap.rh), wpk: P.b64u(cap.wpk), blobs: [P.b64u(x)], sigs: [P.b64u(M.signBlob(cap, x))], days: [[60, 1, P.b64u(M.signDays(cap, x, 60, 1))]] }); };
  for (const d of [30, 25]) { w.pass(d); await keep(); }
  b.start(); await day(b); await until(() => b.S.convs[cid].asked !== undefined && !b.S.tickets.length, 'Bob has asked'); b.stop(); const q = b.S.convs[cid].q;
  a.start(); await day(a); await until(() => a.S.told2 && Object.keys(a.S.told2).length && !a.S.tickets.length, 'Anna has answered'); await sleep(300);
  await a.setMembers(cid, [a.outer.iid, b.outer.iid]); await sleep(800); a.stop(); for (const d of [30, 35]) { w.pass(d); await keep(); }
  b.start(); await day(b); await sleep(2500); const s = b.list()[0]; let told = ''; try { b.send(cid, 'text', 'the late draft'); } catch (y) { told = y.message; } await sleep(900);
  const got = (await w.net(A, 'poll', { boxes: [{ ...e.rd(cap), from: 0 }], wait: 0 })).news[0].blobs.map((z) => { try { return M.openMsg(cap, P.unb64u(z)).body; } catch { return ''; } });
  console.log('Bob reads the answer after 65 days: generations', b.S.convs[cid].gens.map((y) => y.g).join(), '| members', s.members.length, '| the question stands:', !!b.S.convs[cid].q, b.S.convs[cid].q === q ? 'the same' : 'a new one', '| told:', told.slice(0, 40));
  T.ok(!got.includes('the late draft'), 'an answer that has become old opens nothing: Eve, taken out since, cannot read what Bob writes');
  a.start(); await day(a); await a.renew(true); await sleep(500); w.pass(1); await day(a); await day(b); await until(() => { b.askAll(); return b.list()[0].members.length === 2 && !b.S.convs[cid].q; }, 'and a fresh one does', 15000).then(() => T.ok(true, 'and the answer to a new question does: Bob is with Anna in the new one'), () => T.ok(false, 'and the answer to a new question does')); w.stop();
}
if (!process.argv[2] || process.argv[2] === 'yes') {          // what another device of mine says that it has read
  const { w, cid, l: [, b] } = await start(3, ['anna', 'bob', 'eve']); await day(b); await until(() => b.S.convs[cid].read !== undefined, 'read'); const c = b.S.convs[cid], t = b.srvDay(); b.stop(); c.read = t - 60;
  const acc = b.S.self['accept/' + cid], mine = b.setSelf; let said; b.running = true; delete b.S.self.awake; b.S.self['accept/' + cid] = { ...acc, v: { yes: false } }; b.setSelf = (k, v) => { said = v; }; b.awake(); b.setSelf = mine; b.S.self['accept/' + cid] = acc; b.S.self.awake = { v: said };
  console.log('a device that has not heard my yes says:', JSON.stringify(said)); T.ok(!!said && b.away(c), 'a conversation that my other device does not read yet is not called read by it'); w.stop();
}
if (!process.argv[2] || process.argv[2] === 'holiday') {          // Bob asks every day, and Anna does not open her app for sixty days: her first answer must be good
  const { w, cid, l: [a, b, e] } = await start(3, ['anna', 'bob', 'eve']); await sleep(500); b.stop(); a.stop(); e.stop(); for (const d of [30, 25]) w.pass(d); b.start(); await day(b); await until(() => b.S.convs[cid].q, 'asked'); const q = b.S.convs[cid].q;
  for (let i = 0; i < 12; i++) { w.pass(5); await day(b); b.askAll(); await until(() => !b.S.tickets.length, 'sent'); } T.ok(b.S.convs[cid].q !== q, 'the question has got a new number'); await sleep(300);
  a.start(); await day(a); await until(() => a.S.told2 && Object.keys(a.S.told2).length && !a.S.tickets.length, 'answered'); a.stop(); await until(() => !b.away(b.S.convs[cid]), 'in', 6000).then(() => T.ok(true, 'the first answer after sixty days is good, though Anna closes her app at once'), () => T.ok(false, 'the first answer after sixty days is good')); w.stop();
}
process.exit(0);
