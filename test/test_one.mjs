// Somebody asked as one person, and it is a group later: the question comes once more before anything of mine goes there. The note about it goes when a text of mine lies at a server, not when I write one: a text that is refused, or that waits here, is not yet an answer.
import { world, mk, know, gen, until, sleep, tester, texts, A, B, P, M } from './groups.mjs';
const T = tester();
for (const tries of [false, true]) {
  const w = world(true), [mal, anna, zoe] = [await mk(w, 'mal'), await mk(w, 'anna'), await mk(w, 'zoe')]; for (const x of [anna, zoe]) mal.putCard(x.cardBytes); await until(() => anna.homeRead(), 'read');
  const cid = mal.newConv([anna.outer.iid], ''); await until(() => anna.list().some((y) => y.cid === cid), 'asked'); anna.accept(cid, true); await until(() => gen(anna, cid)?.head, 'a list of two'); await sleep(300);
  // Mal's own client holds back the box of generation 2 until told
  let hold = true; const q = [], net = mal.net; const g1 = P.b64u(mal.cap(mal.S.convs[cid], gen(mal, cid)).rh);
  mal.net = async (u, op, b, ...z) => { if (op === 'append' && hold && b.rh !== g1) { q.push([u, op, b]); return { at: b.blobs.map((_, i) => i) }; } return net.call(mal, u, op, b, ...z); };
  await mal.setMembers(cid, [mal.outer.iid, anna.outer.iid, zoe.outer.iid]); await until(() => anna.S.convs[cid].gens.length === 2, 'Anna has the key of the second', 15000); await sleep(300);
  let err = ''; if (tries) { try { anna.send(cid, 'text', 'only for Mal'); } catch (e) { err = e.message; } console.log('  her text is refused:', err.slice(0, 60)); }
  hold = false; for (const x of q) await net.call(mal, ...x); await until(() => gen(anna, cid)?.g === 2, 'the list of three', 15000); await sleep(300); const x = anna.list().find((y) => y.cid === cid);
  let e2 = ''; try { anna.send(cid, 'text', 'only for Mal'); } catch (e) { e2 = e.message; } await sleep(800); if (zoe.list()[0]?.request) zoe.accept(cid, true); await sleep(1500);
  T.ok(x.wider && x.members.length === 3, `${tries ? 'after a refused text' : 'she has not tried to write'}: asked once more before anything is written`); T.ok(!texts(zoe, cid).includes('only for Mal'), 'Zoe does not read what was meant for one: ' + e2.slice(0, 50)); w.stop();
}
// she writes while her net is down, and the list grows to three before the text has left
{ const w = world(true), [mal, anna, zoe] = [await mk(w, 'mal'), await mk(w, 'anna'), await mk(w, 'zoe')]; for (const x of [anna, zoe]) mal.putCard(x.cardBytes); await until(() => anna.homeRead(), 'read');
const cid = mal.newConv([anna.outer.iid], ''); await until(() => anna.list().some((y) => y.cid === cid), 'asked'); anna.accept(cid, true); await until(() => gen(anna, cid)?.head, 'a list of two'); await sleep(500);
const net = anna.net; let down = true; anna.net = async (u, op, b, ...z) => { if (down && op === 'append') throw Object.assign(new Error('no answer'), { code: 'net' }); return net.call(anna, u, op, b, ...z); };
anna.send(cid, 'text', 'only for Mal'); await sleep(300); await mal.setMembers(cid, [mal.outer.iid, anna.outer.iid, zoe.outer.iid]); await until(() => gen(anna, cid)?.g === 2, 'the list of three', 15000); await sleep(300); const x = anna.list().find((y) => y.cid === cid); console.log('  shown to Anna: wider', x.wider, '| members', x.members.length);
down = false; anna.wake(); await until(() => zoe.list()[0], 'Zoe is asked'); zoe.accept(cid, true); let got = ''; try { await until(() => texts(zoe, cid).includes('only for Mal'), 'x', 9000); got = 'Zoe reads it'; } catch { got = 'Zoe does not'; }
console.log('  ', got); T.ok(got === 'Zoe does not', 'a text written to one person is not carried to a list of three without a question'); w.stop(); }
// the same, and to the second question she says no: here, or on another device of hers than the one that the text waits on
for (const two of [false, true]) { const w = world(true), [mal, anna, zoe] = [await mk(w, 'mal'), await mk(w, 'anna'), await mk(w, 'zoe')]; for (const x of [anna, zoe]) mal.putCard(x.cardBytes); await until(() => anna.homeRead(), 'read'); let pen = anna;
  if (two) { const line = await anna.makePaper(); pen = w.client({ poll: 200, tendMs: 1e9 }); await pen.usePaper(line, { label: 'tablet' }); await until(() => pen.homeRead(), 'the tablet'); }
  const cid = mal.newConv([anna.outer.iid], ''); await until(() => anna.list().some((y) => y.cid === cid), 'asked'); anna.accept(cid, true); await until(() => gen(pen, cid)?.head && gen(anna, cid)?.head, 'a list of two'); await sleep(500);
  const net = pen.net; let down = true; pen.net = async (u, op, b, ...z) => { if (down && op === 'append' && b.rh) throw Object.assign(new Error('no answer'), { code: 'net' }); return net.call(pen, u, op, b, ...z); };
  pen.send(cid, 'text', 'only for Mal'); await sleep(300); await mal.setMembers(cid, [mal.outer.iid, anna.outer.iid, zoe.outer.iid]); await until(() => gen(anna, cid)?.g === 2 && gen(pen, cid)?.g === 2, 'the list of three', 15000); await until(() => zoe.list()[0], 'Zoe is asked'); zoe.accept(cid, true); await until(() => zoe.list()[0].ready, 'Zoe is in');
  anna.accept(cid, false); await until(() => pen.S.self['accept/' + cid]?.v.yes === false, 'the no is known'); down = false; pen.wake(); await sleep(6000);
  T.ok(Object.values(pen.S.convs[cid].msgs).some((m) => m.body === 'only for Mal'), 'the text is still on her device'); T.ok(!texts(zoe, cid).includes('only for Mal') && !texts(mal, cid).includes('only for Mal'), `she says no${two ? ' on another device' : ''}: what waited goes to nobody`); w.stop(); }
// her text lies at a server only when the list of three is already there: it went to one, and what she writes next would go to three
{ const w = world(true), [mal, anna, zoe] = [await mk(w, 'mal'), await mk(w, 'anna'), await mk(w, 'zoe')]; for (const x of [anna, zoe]) mal.putCard(x.cardBytes); await until(() => anna.homeRead(), 'read');
  const cid = mal.newConv([anna.outer.iid], ''); await until(() => anna.list().some((y) => y.cid === cid), 'asked'); anna.accept(cid, true); await until(() => gen(anna, cid)?.head, 'a list of two'); await sleep(500);
  const net = anna.net, held = []; let hold = true; anna.net = async (u, op, b, ...z) => { const r = await net.call(anna, u, op, b, ...z); if (hold && op === 'append') await new Promise((f) => held.push(f)); return r; };          // the servers have it, and their answers are slow
  anna.send(cid, 'text', 'first'); await until(() => held.length, 'it is on its way'); await mal.setMembers(cid, [mal.outer.iid, anna.outer.iid, zoe.outer.iid]); await until(() => gen(anna, cid)?.g === 2, 'the list of three', 15000); hold = false; for (const f of held) f(); await until(() => Object.values(anna.S.convs[cid].msgs).some((m) => m.body === 'first' && m.x), 'the answer has come'); await sleep(500);
  let e = ''; try { anna.send(cid, 'text', 'second'); } catch (x) { e = x.message; } T.ok(/group of 3/.test(e) && anna.list().find((y) => y.cid === cid).wider, 'the answer comes after the list of three: she is asked all the same: ' + e.slice(0, 50)); w.stop(); }
T.end();
