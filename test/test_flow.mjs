import { World, until, tester, texts, sleep } from './world.mjs';
import * as M from '../src/proto.mjs'; import * as P from '../src/prims.mjs';
const T = tester(), A = 'http://127.0.0.1:8096', B = 'http://127.0.0.1:8097', S = [A, B];
const mk = async (w, name, o = {}) => { const c = await w.client(o).create({ name, display: name.split('@')[0], servers: S, label: name + ' 1' }); await w.confirm(c); return c; };
const yes = async (x, cid) => { await until(() => x.list().some((y) => y.cid === cid), 'the request'); x.accept(cid, true); await until(() => x.list().find((y) => y.cid === cid).ready, 'the conversation'); };
async function pair(w) { const a = await mk(w, 'anna@ex.se'), b = await mk(w, 'bob@ex.se'); const { card } = await a.lookup('BOB@ex.se'); const id = a.addContact(card, 'lookup'); const cid = a.newConv([id]); await until(() => b.list().length === 1, 'the invitation'); return { a, b, cid }; }

await T.test('two people', async () => {
  const w = new World(); S.forEach((u) => w.add(u)); const { a, b, cid } = await pair(w);
  T.ok(b.list()[0].request === true, 'from somebody unknown: a request'); await yes(b, cid); T.ok(!b.list()[0].request, 'accepted');
  a.send(cid, 'text', 'Hej Bob'); await until(() => texts(b, cid).length === 1, 'the first message'); b.send(cid, 'text', 'Hej Anna'); await until(() => texts(a, cid).length === 2, 'the answer');
  T.ok(texts(a, cid).join() === 'Hej Bob,Hej Anna' && texts(b, cid).join() === 'Hej Bob,Hej Anna', 'both see both, in order');
  await until(() => a.sent(cid, a.list()[0].msgs[0]) === 2, 'on both servers'); T.ok(true, 'marked as on both servers');
  T.ok(b.contacts()[0].how === 'group', 'the way the contact came is known');
  // 4 digits
  const d = a.checkStart(cid); await until(() => b.checkWaiting(cid), 'the check'); b.checkAnswer(cid, d); await until(() => a.contacts()[0].how === 'digits' && b.contacts()[0].how === 'digits', 'verified'); T.ok(true, 'verified on both sides with 4 digits');
  const d2 = a.checkStart(cid); await until(() => b.checkWaiting(cid), 'the check'); b.checkAnswer(cid, String((Number(d2) + 1) % 10000).padStart(4, '0')); await until(() => a.alarms.some((x) => /wrong digits/.test(x.text)), 'an alarm'); T.ok(true, 'wrong digits are told');
  // files
  const small = P.randomBytes(5000), big = P.concatBytes(...Array.from({ length: 14 }, () => P.randomBytes(50_000))); await a.sendFile(cid, 'a.bin', '', small); await a.sendFile(cid, 'b.bin', '', big);
  const fs = await until(() => { const l = b.list()[0].msgs.filter((m) => m.kind === 'file'); return l.length === 2 && l; }, 'files');
  T.ok(P.eq(await b.fetchFile(cid, fs[0]), small) && P.eq(await b.fetchFile(cid, fs[1]), big), 'a small and a large file come whole');
  await a.sendFile(cid, 'tom.txt', '', new Uint8Array(0)); const none = await until(() => b.list()[0].msgs.find((m) => m.kind === 'file' && JSON.parse(m.body).name === 'tom.txt'), 'the empty file'); T.ok((await b.fetchFile(cid, none)).length === 0, 'an empty file comes, empty');
  const at = JSON.parse(fs[1].body).at; await until(async () => { const cap = M.fileCaps(P.unb64u(JSON.parse(fs[1].body).key)), o = S.find((u) => u !== at); return (await w.net(o, 'poll', { wait: 0, boxes: [{ rcap: P.b64u(cap.rcap), wpk: P.b64u(cap.wpk), from: 0 }] })).news[0]?.end === 3; }, 'the copy'); w.down.add(at);
  T.ok(P.eq(await b.fetchFile(cid, fs[1]), big), 'the large file comes from the other server when the first is down'); { const l = [], net = b.net; b.net = function (u, op, x, o) { if (op === 'poll' && x.wait === 0) l.push(u); return net.call(this, u, op, x, o); }; b.status.set(at, 'down'); T.ok(P.eq(await b.fetchFile(cid, fs[1]), big) && l.length > 0 && !l.includes(at), 'and one that is known to be down is not asked first: a chat with many pictures would lose that time for each'); b.net = net; } w.stop();
});

await T.test('broken off while the identity is made', async () => {
  const w = new World(); S.forEach((u) => w.add(u)); const here = async (s) => (await s.get('outer')) !== null, disk = async (s) => { const o = JSON.parse(await s.get('outer')); return Object.values(o.d).map((x) => Object.keys(x).join()).join(' '); };
  // cut: at the first request that fits, before it has reached the server, or after (then the answer is lost); rest: how long the page lives on
  const start = async (o, fits, after = false, rest = 0) => { const s = w.store(), c = w.client({ store: s, net: async (u, op, b, x) => { if (fits(u, op)) { if (after) await w.net(u, op, b, x); cut(); return new Promise(() => {}); } return w.net(u, op, b, x); } }); let cut; const at = new Promise((y) => { cut = y; }); c.create({ name: 'Ny', servers: S, ...o }).catch(() => {}); await at; if (rest) await sleep(rest); c.gone = true; c.stop(); clearTimeout(c.saveT); return s; };
  const open = async (s, pass, o = {}) => { const c = w.client({ store: s, ...o }); try { await c.open(pass); return ['open', c]; } catch (e) { return [e.code, c]; } }, half = (u, op) => op === 'half', noHalf = async (u, op, b, x) => { const a = await w.net(u, op, b, x); if (op === 'unlock') delete a.half; return a; };
  let s = await start({}, (u, op) => op === 'unlock'); T.ok((await open(s))[0] === 'never' && await here(s), 'before any half was split: said, and nothing is taken away');
  s = await start({}, half); T.ok((await open(s))[0] === 'never' && await here(s), 'before a server had its half: the same');
  s = await start({ passcode: '1234' }, half); T.ok((await open(s, '9999'))[0] === 'passcode', 'with a passcode, a wrong one: that is what it says'); T.ok((await open(s, '1234'))[0] === 'never', 'and the right one: broken off');
  s = await start({}, half); w.down.add(A); w.down.add(B); T.ok((await open(s))[0] === 'closed', 'the servers are silent: that is what it says'); w.down.clear();
  // the server has its half, the page died before it knew: it opens, with a card and a device, and the half that fits is kept as THE one
  s = await start({}, half, true); let [how, c] = await open(s); T.ok(how === 'open' && c.cardBytes?.length > 0 && c.devices().length === 1 && M.readCard(c.cardBytes).name === 'ny', 'a server had its half: it opens, with its card and its device'); c.stop();
  s = await start({}, half, true, 400); w.down.add(B); [how, c] = await open(s); await c.save(); c.stop(); T.ok(how === 'open' && (await disk(s)).startsWith('now'), 'what fitted is what counts from now on'); T.ok((await open(s, '', { net: noHalf }))[0] === 'closed', 'then an answer without a half is no reason to give up'); w.down.clear();
  s = await start({}, half, true, 400); const full = { ...s, get: (k) => s.get(k), keys: (x) => s.keys(x), many: (l) => s.many(l), clear: () => s.clear(), set: async () => { throw new Error('the disk is full'); } }; [how, c] = await open(full); T.ok(how === 'open', 'the disk is full at that moment: it opens all the same', how); c.stop(); clearTimeout(c.saveT);
  let slow; const lazy = { ...full, set: () => new Promise((y) => { slow = y; }) }, c2 = w.client({ store: lazy }), e2 = c2.open().then(() => 'open', (e) => e.message); await until(() => slow, 'the write'); await c2.erase(); slow(); await e2; T.ok(!c2.running, 'erased in the middle of that write: nothing goes on running'); s = await start({}, half);
  // the person begins again while an old attempt still waits for a server
  let go; const hang = new Promise((_, no) => { go = () => no(Object.assign(new Error('no answer'), { code: 'net' })); }), old = w.client({ store: s, net: (u, op, b, x) => (u === B ? hang : w.net(u, op, b, x)) }), end = old.open().then(() => 'open', (e) => e.code || e.message); await sleep(100);
  await old.erase(); await s.clear(); const neu = await w.client({ store: s }).create({ name: 'Ny', servers: S }); await neu.save(); go(); await end; await sleep(100); T.ok(await here(s) && (await open(s))[0] === 'open', 'an old attempt that ends late does not touch the new identity'); neu.stop();
  w.stop();
});

await T.test('one server down, then the other', async () => {
  const w = new World(); S.forEach((u) => w.add(u)); const { a, b, cid } = await pair(w); await yes(b, cid);
  w.down.add(A); a.send(cid, 'text', '1'); b.send(cid, 'text', '2'); await until(() => texts(a, cid).length === 2 && texts(b, cid).length === 2, 'through B'); T.ok(true, 'talk goes on with A down'); T.ok(a.sent(cid, a.list()[0].msgs[0]) === 1, 'shown as on one server');
  await a.save(); await b.save(); a.stop(); b.stop(); w.down.delete(A); w.down.add(B); const a2 = await w.client({ store: a.store }).open(); T.ok(texts(a2, cid).length === 2, 'opened with only A up, history from the disk');
  a2.send(cid, 'text', '3'); await sleep(300); const b2 = await w.client({ store: b.store }).open(); await until(() => texts(b2, cid).length === 3, 'through A'); T.ok(true, 'talk goes on with B down'); w.down.delete(B); await until(() => a2.sent(cid, a2.list()[0].msgs.at(-1)) === 2, 'both', 20000); T.ok(true, 'the late server gets what it lacks');
  w.stop();
});

await T.test('an empty server is filled by the clients', async () => {
  const w = new World(); S.forEach((u) => w.add(u)); const { a, b, cid } = await pair(w); await yes(b, cid); for (let i = 0; i < 5; i++) a.send(cid, 'text', 'm' + i); await until(() => texts(b, cid).length === 5 && a.list()[0].msgs.every((m) => a.sent(cid, m) === 2), 'five');
  w.add(A); a.send(cid, 'text', 'after'); await until(() => texts(b, cid).length === 6, 'after');
  const g = a.S.convs[cid].gens[0], cap = a.cap(a.S.convs[cid], g); const n = () => w.s.get(A).sql('SELECT n FROM boxes WHERE addr=?').get(P.b64u(cap.addr))?.n || 0; await until(() => n() === 7, 'copied: ' + n(), 15000).catch(() => {}); T.ok(n() === 7, `the lost server A has the head and 6 messages again (${n()})`);
  await a.save(); a.stop(); w.down.add(B); const a2 = w.client({ store: a.store }); await a2.open().then(() => T.ok(texts(a2, cid).length === 6, 'and it can open the device alone'), (e) => T.ok(false, 'opens with A alone: ' + e.message)); w.stop();
});

await T.test('several devices, block, paper device', async () => {
  const w = new World(); S.forEach((u) => w.add(u)); const { a, b, cid } = await pair(w); await yes(b, cid); a.send(cid, 'text', 'before'); await until(() => texts(b, cid).length === 1, 'before');
  const st2 = w.store(), a2 = w.client({ store: st2 }), { digits, done } = await a.linkStart(async (l) => l === 'Phone'); await Promise.all([a2.linkJoin({ name: 'anna@ex.se', digits, servers: S, label: 'Phone' }), done]);
  await until(() => texts(a2, cid).length === 1, 'history on the new device'); T.ok(true, 'the new device has the history'); T.ok(a2.contacts().length === 1, 'and the contacts');
  a2.send(cid, 'text', 'from the phone'); await until(() => texts(b, cid).length === 2 && texts(a, cid).length === 2, 'from the phone'); T.ok(b.list()[0].msgs[1].from === b.list()[0].msgs[0].from, 'Bob sees one Anna');
  const text = await a.makePaper(); T.ok(text.startsWith('artichat1|anna@ex.se|'), 'paper: ' + text); await until(() => a2.devices().length === 3, 'three devices');
  // wrong digits
  const x = w.client(), l = await a.linkStart(async () => true); l.done.catch(() => {}); await T.throws(() => x.linkJoin({ name: 'anna@ex.se', digits: String((Number(l.digits) + 1) % 1e8).padStart(8, '0'), servers: S, label: 'Thief' }), /did not accept|not open/, 'wrong digits do not link'); a.stopLink();
  // the window with the digits is closed and opened again at once: the end of the first (its last question comes back up to 20 s later) must not shut the second
  const l1 = await a.linkStart(async () => true); let ended; l1.done.catch(() => {}).finally(() => { ended = true; }); a.stopLink(); const l2 = await a.linkStart(async () => true); l2.done.catch(() => {}); await until(() => ended, 'the first window has ended', 40000); await new Promise((r) => setTimeout(r, 300));
  const st4 = w.store(), a4 = w.client({ store: st4 }); await a4.linkJoin({ name: 'anna@ex.se', digits: l2.digits, servers: S, label: 'Again' }).then(() => T.ok(true, 'the new digits still work'), (e) => T.ok(false, 'the new digits still work: ' + e.message)); a4.stop();
  // block the phone with A down
  await a2.save(); a2.stop(); const st3 = w.store(); for (const [k, v] of st2.m) st3.m.set(k, v); w.down.add(A); const phone = a.devices().find((d) => d.label === 'Phone'); await a.block(phone.id); w.down.delete(A); await a.tend(A); await until(() => a.devices().find((d) => d.id === phone.id).done === 2, 'both told', 20000); T.ok(true, 'the block reaches the server that was down');
  await T.throws(() => w.client({ store: st3 }).open(), /blocked/, 'the blocked phone does not open'); T.ok(st3.m.size === 0, 'and has erased itself');
  // all devices lost: paper
  const papers = (x) => x.devices().find((d) => d.label === 'Paper device'); for (const u of S) { w.s.get(u).sql("UPDATE devs SET added=added-120000, seen=seen-120000 WHERE label='Paper device'").run(); await a.askDevs(u); } T.ok(papers(a).paper && !papers(a).used && papers(a).added > 0, 'a paper device that was only made is not said to be used');
  a.stop(); const p = w.client(); await p.usePaper(text, { label: 'New laptop' }); await until(() => texts(p, cid).length === 2 && p.contacts().length === 1, 'back'); T.ok(true, 'the paper device brings back contacts and messages'); for (const u of S) await p.askDevs(u); T.ok(papers(p).used, 'and now it has been used'); p.send(cid, 'text', 'I am back'); await until(() => texts(b, cid).length === 3, 'back at Bob'); T.ok(true, 'and Bob sees the same Anna');
  const p2 = w.client(); await p2.usePaper(text, { label: 'And a phone' }); T.ok(P.eq(p2.R, a.R), 'the line works again, until it is blocked'); p2.stop();
  const pd = p.devices().find((d) => d.label === 'Paper device'); await p.block(pd.id); await T.throws(() => w.client().usePaper(text, {}), /blocked/, 'a blocked paper device is refused'); T.ok(P.eq(p.R, a.R), 'same identity'); T.ok(p.S.self['dev/' + phone.id]?.v.s === 'blocked', 'and the phone is still blocked'); w.stop();
});

await T.test('an open device is blocked while running', async () => {
  const w = new World(); S.forEach((u) => w.add(u)); const a = await mk(w, 'anna@ex.se'), st = w.store(), a2 = w.client({ store: st }), { digits, done } = await a.linkStart(async () => true); await Promise.all([a2.linkJoin({ name: 'anna@ex.se', digits, servers: S, label: 'Phone' }), done]);
  await until(() => a.devices().length === 2, 'two'); await a.block(a.devices().find((d) => d.label === 'Phone').id); await until(() => a2.lost?.blocked, 'erased'); T.ok(st.m.size === 0, 'it erases itself at once'); w.stop();
});

await T.test('groups', async () => {
  const w = new World(); S.forEach((u) => w.add(u)); const a = await mk(w, 'anna@ex.se'), b = await mk(w, 'bob@ex.se'), c = await mk(w, 'cia@ex.se'), d = await mk(w, 'dan@ex.se'); for (const x of [b, c, d]) w.know(a, x); const ids = []; for (const n of ['bob', 'cia', 'dan']) { const r = await a.lookup(n + '@ex.se'); ids.push(a.addContact(r.card, 'lookup')); }
  const cid = a.newConv(ids.slice(0, 2), 'Fishing');  await yes(b, cid); await yes(c, cid); T.ok(b.list()[0].title === 'Fishing' && b.list()[0].members.length === 3, 'title and members'); b.send(cid, 'text', 'one'); await until(() => texts(c, cid).length === 1 && texts(a, cid).length === 1, 'one'); T.ok(true, 'three people hear each other');
  await a.setMembers(cid, [a.outer.iid, ids[0], ids[2]]); a.send(cid, 'text', 'without Cia'); await yes(d, cid); await until(() => d.list()[0]?.ready && texts(d, cid).length === 1 && texts(b, cid).length === 2, 'new generation'); T.ok(texts(d, cid).join() === 'without Cia', 'Dan sees only what came after him');
  await until(() => c.list()[0].out, 'Cia knows'); await sleep(200); T.ok(texts(c, cid).join() === 'one', 'Cia does not get the new messages'); await T.throws(async () => c.send(cid, 'text', 'x'), /not in this/, 'and cannot write'); await T.throws(() => b.setMembers(cid, []), /Only the one/, 'only the creator changes the members');
  b.send(cid, 'leave', ''); await until(() => a.list()[0].members.length === 2, 'Bob left', 12000); T.ok(true, 'whoever leaves is taken out by the creator'); w.stop();
});

await T.test('new servers', async () => {
  const w = new World(), C = 'http://127.0.0.1:8098'; [...S, C].forEach((u) => w.add(u)); const { a, b, cid } = await pair(w); await yes(b, cid); w.down.add(B); await a.setMine({ display: 'Anna B', servers: [A, C] }); await until(() => { const x = b.contacts()[0]; return x.display === 'Anna B' && x.servers[1] === C; }, 'the card at Bob'); T.ok(true, 'a contact gets the new card'); await until(() => w.s.get(C).sql('SELECT count(*) AS n FROM devs WHERE half IS NOT NULL').get().n === 1, 'a half at C'); T.ok(true, 'the new server has a half');
  await a.save(); a.stop(); w.down.add(A); const a2 = w.client({ store: a.store }); await a2.open(); T.ok(true, 'and opens the device alone'); w.stop();
});
await T.test('long polls: a new conversation is heard at once', async () => {
  const w = new World(); S.forEach((u) => w.add(u)); const a = await mk(w, 'anna@ex.se', { poll: 25000 }), b = await mk(w, 'bob@ex.se', { poll: 25000 }), id = a.addContact((await a.lookup('bob@ex.se')).card, 'lookup'); w.know(a, b); await sleep(1500); let worst = 0;
  for (let i = 0; i < 4; i++) { const t = Date.now(), cid = a.newConv([id], 'g' + i); a.send(cid, 'text', 'x'); await yes(b, cid); await until(() => texts(b, cid).length === 1, 'x', 24000); b.send(cid, 'text', 'y'); await until(() => texts(a, cid).length === 2, 'y', 24000); worst = Math.max(worst, Date.now() - t); await sleep(300); }
  T.ok(worst < 2500, `there and back in a new conversation: at most ${worst} ms`); w.stop();
});
await T.test('passcode', async () => { const w = new World(); S.forEach((u) => w.add(u)); const st = w.store(), a = await w.client({ store: st }).create({ name: 'x', servers: S, passcode: 'kod kod' }); await a.save(); a.stop(); T.ok(!st.m.get('outer').includes(P.b64u(a.R)) && !st.m.get('outer').includes(a.outer.ds) && !st.m.get('outer').includes(a.outer.d[A].now), 'masked on the disk'); await T.throws(() => w.client({ store: st }).open('fel'), /Wrong passcode/, 'a wrong passcode'); await w.client({ store: st }).open('kod kod'); T.ok(true, 'the right one'); w.stop(); });
T.end();
