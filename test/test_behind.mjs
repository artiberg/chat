// A tablet whose clock is wrong by some days, and whose home servers do not answer (the chat's servers do), gets a text of today whose writer's card comes a little later, or never. Its last day is that of a text that is read at once, and when the clock is right it is cut to ten days. node test_behind.mjs [DAYS]
import { World, mk, know, gen, A, B } from './groups.mjs'; import { until, sleep, tester, texts } from './world.mjs';
const DAY = 86400_000, T = tester();
const run = async (OFF, late) => { const w = new World(); w.asks = true; for (const u of [A, B]) w.add(u);
const mal = await mk(w, 'mal'), anna = await mk(w, 'anna'), zoe = await mk(w, 'zoe'); know(mal, anna); know(anna, mal); know(mal, zoe); know(zoe, mal);
const line = await anna.makePaper(), tab = w.client({ poll: 200, tendMs: 1e9 }); await tab.usePaper(line, { label: 'tablet' }); await until(() => tab.homeRead(), 'tablet'); await sleep(500); await tab.save(); tab.stop(); w.clients = w.clients.filter((c) => c !== tab);
const cid = mal.newConv([anna.outer.iid, zoe.outer.iid], 'three'); await until(() => gen(anna, cid)?.head && gen(zoe, cid)?.head, 'three'); for (const c of [anna, zoe]) c.accept(cid, true); await sleep(1000);
w.pass(2); await sleep(1200); mal.send(cid, 'text', 'from mal'); zoe.send(cid, 'text', 'from zoe'); const day0 = Math.floor(mal.now() / DAY); await until(() => texts(anna, cid).length >= 2, 'both at Anna'); await sleep(800);
const t2 = w.client({ store: tab.store, poll: 200, tendMs: 1e9 }), srv = t2.srvDay, get = t2.getCards; t2.off = (2 + OFF) * DAY; t2.now = () => Date.now() + t2.off; t2.srvDay = () => null; t2.getCards = async () => { throw new Error('not yet'); };
await t2.open(); await until(() => gen(t2, cid)?.wait.length === 1, 'Zoe waits', 15000); await sleep(500); const g = gen(t2, cid), due = Object.values(g.due || {}).map((d) => d - day0); 
const right = () => { t2.off = 2 * DAY; t2.srvDay = srv; for (const u of [A, B]) t2.srvDays.set(u, { d: w.s.get(u).today(), at: t2.now() }); t2.sweep(); };
if (late) { right(); await sleep(500); const cut = Object.values(g.due || {}).map((d) => d - day0); w.pass(11); await sleep(2500); T.ok(due[0] > 30 && cut[0] === 10 && !g.wait.length, `clock ${OFF} days off, and the card never comes: noted day ${due}, with the right clock ${cut}; on day 11 ${g.wait.length} wait`); w.stop(); return; }
t2.getCards = get; await t2.getCards(t2.S.convs[cid], g); await sleep(1500);
const x = Object.fromEntries(Object.values(t2.S.convs[cid].msgs).filter((m) => m.kind === 'text').map((m) => [m.body, m.x - day0])); 
right(); await sleep(800); T.ok(x['from mal'] === x['from zoe'] && texts(t2, cid).length === 2, `clock ${OFF} days off: last day straight ${x['from mal']}, after waiting ${x['from zoe']}; the clock is right again: shown ${JSON.stringify(texts(t2, cid))}`); w.stop(); };
for (const o of process.argv[2] ? [Number(process.argv[2])] : [-30, 30]) await run(o); await run(30, true); T.end(); process.exit(process.exitCode || 0);
