// The page of chat.html: draws what the client core knows, and passes on what the person does. All text from others goes in as text, never as HTML.
import { beginning, pieces } from './texts.mjs';
import { Client } from './client.mjs'; import { ask, limits } from './wire.mjs'; import { edge } from './edge.mjs';
import * as M from './proto.mjs';
import { cleanName, cleanQuote, iso, nameKey, likeAddress } from './names.mjs';
import { qr } from './qr.mjs'; import { refusal } from './says.mjs'; import { NAME, SHORT, COPYRIGHT, LICENCE, SOURCE } from './brand/name.mjs';
const HOME = '__HOME__'.split(','), CARDS = '__CARDS__', CARDHOST = new URL(CARDS).host, $ = (s) => document.querySelector(s);
const el = (tag, o = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(o)) if (k.startsWith('on')) e[k] = v; else if (k === 'class') e.className = v; else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v); e.append(...kids.flat().filter((x) => x != null && x !== false)); return e; };
const HM = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };          // 24 hours for all: a page cannot see the phone's own clock setting (seen on a Samsung phone)
const nm = (s) => iso(cleanName(s || '?')), time = (t) => { const d = new Date(t), now = new Date(); return d.toDateString() === now.toDateString() ? d.toLocaleTimeString([], HM) : d.toLocaleDateString([], { day: 'numeric', month: 'short' }); };
/** A phone that goes from one network to another leaves its connections dead, and nobody says so: a request there waits for ever. When the phone is woken or the network is back, what waits is let go (`hung`) and sent again.
 * SAFE: these can be sent twice: a server knows a blob that it has already, and a challenge is only a number. They get a shorter time too, but more for a large one: 10 kB/s is enough (limits, wire.mjs).
 * To look up a card is the first thing a new person's page does, with nobody behind it who tries again later: a request that falls at once gets two more tries. */
let hung = new AbortController(); const SAFE = new Set(['append', 'selfput', 'ticket', 'challenge', 'card']);
const call = edge(ask, CARDS);
async function net(url, op, body, { signal } = {}) {
  const safe = SAFE.has(op), lets = safe || op === 'unlock', most = limits(op, body, lets ? 12_000 : 30_000);          // unlock is let go too, and begin() asks anew
  for (let n = 1; ; n++) {
    const h = hung.signal;
    try { return await call(url, op, body, { signal: signal || (lets ? h : undefined), limits: most }); } catch (e) {
      if (e.more) { const [code, say] = refusal(op, e.code); throw Object.assign(new Error(say), { code, proof: e.proof, left: e.left, word: e.word, pk: e.pk }); }
      if (safe && !signal && (h.aborted ? n < 6 : e.late && n < 2)) continue;
      if (op === 'card' && !signal && !h.aborted && !e.late && n < 3) { await new Promise((ok) => setTimeout(ok, 400 * n)); continue; } throw e;
    }
  }
}
let typed = 0;            // when the last letter has rested for a moment, what is half written is kept
let sends = 0;            // on their way: files, and a paper line that is being made or waits to be shown
let gate = null;          // a page that has let go of its turn stores nothing (see 'One tab at a time')
const store = (() => {
  let p; const db = () => (p ||= new Promise((ok, no) => { const r = indexedDB.open('artichat-2', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
  // commit(): a page that is being closed would not live to say that it is done (Chrome; WebKit drops it all the same)
  /** A page that is frozen with a transaction open keeps the store shut for everybody: letgo() breaks off what is open, and it is done once more when the turn is back. */
  const open = new Set(), once = (d, mode, f) => new Promise((ok, no) => { const t = d.transaction('kv', mode, mode === 'readwrite' ? { durability: 'strict' } : undefined), q = f(t.objectStore('kv')); if (mode === 'readwrite') t.commit?.(); open.add(t); t.oncomplete = () => { open.delete(t); ok(q.result ?? null); }; t.onabort = () => no(open.delete(t) ? t.error || new Error('storage') : tx); });
  const tx = async (mode, f) => { for (;;) { await gate; try { return await once(await db(), mode, f); } catch (e) { if (e !== tx) throw e; } } };
  const letgo = () => { for (const t of [...open]) try { t.abort(); open.delete(t); } catch {} };
  return { letgo, get: (k) => tx('readonly', (s) => s.get(k)), set: (k, v) => tx('readwrite', (s) => s.put(v, k)), many: (l) => tx('readwrite', (s) => { let q; for (const [k, v] of l) q = s.put(v, k); return q; }), keys: async (p) => tx('readonly', (s) => s.getAllKeys(IDBKeyRange.bound(p, p + '\uffff'))), clear: () => tx('readwrite', (s) => s.clear()) };
})();
const app = $('#app'), dlg = $('#dlg'); let c, at = null, drawn = '', closed = null; const urls = new Map();
const device = () => { const u = navigator.userAgent; return (/Edg/.test(u) ? 'Edge' : /Firefox/.test(u) ? 'Firefox' : /Chrome/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : 'Browser') + ' on ' + (/iPhone|iPad/.test(u) ? 'iPhone or iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Win/.test(u) ? 'Windows' : 'Linux'); };
let tick; const make = () => new Client({ net, store, cards: CARDS, onchange: () => { if (!tick) tick = setTimeout(() => { tick = 0; try { draw(); } catch (e) { console.error(e); } }, 40); }, log: () => {} });
/** Runs f with the button off; an error is shown in `out`. */
/** One way to confirm: a window of its own with the question, what it means, and Cancel beside the word for doing it. A double click does not go through: the button waits half a second. */
let sureWin = null; const sure = (title, text, yes, f) => {
  const b = el('button', { type: 'button', id: 'sureyes', 'aria-disabled': 'true', onclick: () => { if (b.getAttribute('aria-disabled')) return; d.close(); f(); } }, yes);
  const d = el('dialog', { class: 'sure', 'aria-labelledby': 'suret', 'aria-describedby': 'suretext' }, el('h2', { id: 'suret' }, title), el('p', { id: 'suretext' }, text), el('div', { class: 'row end' }, el('button', { class: 'q', type: 'button', id: 'sureno', onclick: () => d.close() }, 'Cancel'), b));
  d.onclose = () => { d.remove(); if (sureWin === d) sureWin = null; steps(); }; sureWin?.close(); sureWin = d; document.body.append(d); d.showModal(); steps(); setTimeout(() => b.removeAttribute('aria-disabled'), 500);
};
/** Another page: a question goes with the page that asked it, or its yes would be about something else. */
const page = (...l) => { sureWin?.close(); app.replaceChildren(...l); };
/** What a block means: a device, or the line of a paper device. */
const blockSure = (name, paper, f) => sure(`Block ${name}?`, (paper ? 'Its line does not work any more, for you or for anybody else.' : 'The app on it closes, and erases what it has stored, as soon as it connects.') + ' This cannot be undone.', 'Block', f);
const doing = (b, out, f) => async (ev) => { ev?.preventDefault(); if (b.disabled) return; b.disabled = true; out.textContent = ''; try { await f(); } catch (e) { out.textContent = cleanQuote(e.message, 400); } finally { b.disabled = false; } };
const field = (text, o = {}) => { const i = el('input', { autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', ...o }); return { i, l: el('label', {}, text, i) }; };
/** What a device is called, in one line that can be read, and a word that makes it a field: most people leave the name as it is, and nobody has to look for it. -> { i: the field, l: what to show } */
const naming = (was, id) => { const f = field('This device is called', { id, value: was, maxlength: 60, autocapitalize: 'sentences' }), b = el('button', { class: 't', type: 'button', id: id + 'ch', 'aria-label': 'Change the name of this device', onclick: () => { l.replaceWith(f.l); f.i.focus(); f.i.select(); } }, 'change'), l = el('p', { class: 'small called' }, 'This device is called ', el('b', {}, cleanName(was)), ' ', el('span', { class: 'one' }, '(', b, ')')); return { i: f.i, l }; };
/** The drawn signs. (An SVG has a name space of its own; the page's policy allows no style in an attribute.) */
const sign = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), q = document.createElementNS('http://www.w3.org/2000/svg', 'path'); for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', class: 'sign', 'aria-hidden': 'true' })) s.setAttribute(k, v); q.setAttribute('d', d); s.append(q); return s; }, BACK = 'M15 5l-7 7 7 7', PLUS = 'M12 5v14M5 12h14', SEND = 'M12 19V5M5.5 11.5L12 5l6.5 6.5', CLIP = 'M20 11.5l-8.3 8.3a5.3 5.3 0 0 1-7.5-7.5l8.6-8.6a3.5 3.5 0 0 1 5 5l-8.6 8.5a1.8 1.8 0 0 1-2.5-2.5l7.8-7.8', ring = () => el('i', { class: 'ring', 'aria-hidden': 'true' });
const servers = (s) => s.split(/[\s,]+/).filter(Boolean);
/** 'close' is told a moment after a window has shut. If the next one opens before that, the one that has shut is finished first, and its late word must not empty the new one. */
/** The button that goes on stands last, to the right, and the way back to its left: in every window and every row. */
function dialog(title, body, buttons = [], onclose, back = 'Close') { if (!dlg.open) dlg.onclose?.(); dlg.replaceChildren(el('h2', { id: 'dt' }, title), ...body.filter(Boolean), el('div', { class: 'row end' }, el('button', { class: 'q', type: 'button', onclick: () => dlg.close() }, back), ...buttons)); dlg.className = ''; dlg.setAttribute('aria-labelledby', 'dt'); dlg.onclose = () => { if (dlg.open) return; dlg.onclose = null; dlg.replaceChildren(); onclose?.(); }; if (!dlg.open) dlg.showModal(); steps(); }

// ---------- on a phone ----------
const narrow = matchMedia('(max-width:44rem)'), touch = matchMedia('(hover:none) and (pointer:coarse)'), iPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1), android = /Android/.test(navigator.userAgent), onHome = () => navigator.standalone === true || matchMedia('(display-mode:standalone)').matches;
/** Fits the page into what the keyboard leaves. An iPhone lays its keyboard over the page and says so only here; who has zoomed in is left alone. */
let low = true, rolled = 0; const vv = window.visualViewport, roll = (m, y) => { m.scrollTop = y; rolled = m.scrollTop; }, bottom = () => { const m = $('#msgs'); if (m) roll(m, m.scrollHeight); };
/** What was not laid out gets its true height when it comes into sight: then the end is somewhere else. */
let settling = 0; const settle = (n = 8) => { cancelAnimationFrame(settling); settling = 0; if (!low || !$('.m>.piece')) return; bottom(); if (n) settling = requestAnimationFrame(() => settle(n - 1)); };          // meanwhile it is not the user who scrolls
/** At the end, or not? Only a scroll upwards leaves the end: when a picture makes the list longer, the event of our own last scroll still comes. */
const seen = (e) => { const m = e.currentTarget; if (settling || !document.contains(m)) return; if (m.scrollHeight - m.scrollTop - m.clientHeight < 80) low = true; else if (m.scrollTop < rolled - 2) low = false; rolled = m.scrollTop; };
function fit() {
  if (vv && vv.scale < 1.05) { const s = document.documentElement.style, kb = innerHeight - vv.height > 120; if (kb) { s.setProperty('--h', vv.height + 'px'); s.setProperty('--y', vv.offsetTop + 'px'); } else { s.removeProperty('--h'); s.removeProperty('--y'); if (scrollY) scrollTo(0, 0); } document.documentElement.classList.toggle('kb', kb); }
  if (low) bottom();
}
vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit); addEventListener('resize', fit);
/** The phone's way back (a button, or a swipe from the edge) closes the dialog, then the conversation, before it leaves the page. The browser's history gets one step for each that is open. */
let inner = null;          // what brings one back from a form, or from 'How it works', to the first screen
let going = 0; const deep = () => history.state?.ac || 0, open = () => (narrow.matches && at ? 1 : 0) + (dlg.open ? 1 : 0) + (sureWin?.open ? 1 : 0) + (inner ? 1 : 0);          // a dialog counts at every width: a phone on its side is wide
function steps() { if (going) return; const h = deep(), w = open(); for (let i = h + 1; i <= w; i++) history.pushState({ ac: i }, ''); if (w < h) { let n = 0; going = setInterval(() => { if (++n < 20) return; clearInterval(going); going = 0; if (open() > deep()) steps(); }, 100); history.go(w - h); } }          // our own step back is waited for by twenty beats and not by the clock: a phone that is busy with a photo gives none, and a late answer would be taken for somebody pressing Back, and close the next window
addEventListener('popstate', () => { if (going) { clearInterval(going); going = 0; return steps(); } let shut = false; while (open() > deep()) { shut = true; if (sureWin?.open) sureWin.close(); else if (dlg.open) dlg.close(); else if (inner) { const f = inner; inner = null; f(); return steps(); } else { keep(); at = null; } } if (shut) { drawn = ''; draw(); } });
dlg.addEventListener('close', () => steps()); narrow.addEventListener('change', () => steps());
/** A phone stops the page when it is not looked at: its connections are dead when it comes back, and nobody has told it. */
let slept = 0, knock = null; const wake = () => { if (Date.now() - slept < 1000 || !(knock || (c?.me && c.running))) return; slept = Date.now(); const h = hung; hung = new AbortController(); h.abort(); if (knock) knock(); else c.wake(); };          // knock: the app waits for a server that opens it
addEventListener('online', wake); let way = navigator.connection?.type; navigator.connection?.addEventListener?.('change', () => { if (navigator.connection.type !== way) { way = navigator.connection.type; wake(); } });          // it also says 'change' for each new guess of the speed: that must not cut off what is on its way
 addEventListener('pageshow', (e) => { look(); if (e.persisted) wake(); }); addEventListener('pagehide', () => { if (c?.me) c.look(false); });

// ---------- notifications (SPEC 11) ----------
// sw.js is beside the page only where a server hands it out; the page works without it. What it needs to know lies in a store of its own, apart from everything else.
const reg = 'serviceWorker' in navigator && location.protocol.startsWith('http') ? navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready, () => null) : Promise.resolve(null);
const canRing = 'PushManager' in window && 'Notification' in window && 'caches' in window && 'serviceWorker' in navigator, ringing = () => canRing && Notification.permission === 'granted' && !!c?.pushOnNow(); let noBell = true, wish = false, kept = false;          // wish: a yes was given, and it did not work yet
const info = async () => (await caches.open('page')).put('/push-info', new Response(JSON.stringify(c.pushInfo())));
/** After a press on a button: a phone asks its question only then. Turned off while it is still being turned on (at a start, on a slow net): the last word counts. */
let word = 0;
async function bellOn() { const my = ++word;
  if (await Notification.requestPermission() !== 'granted') throw new Error(touch.matches && !onHome() ? 'The browser does not allow it for this page. Press the sign to the left of the web address, then Permissions, to change it.' : touch.matches ? 'The phone does not allow it. It can be changed in the phone\'s settings, under Notifications, ' + SHORT + '.' : 'The browser does not allow it. It can be changed in the browser\'s settings for this page, under Notifications.');
  if (my !== word) return; wish = true; await store.set('wish', 1).catch(() => {}); const r = await reg; if (!r) throw new Error('Not possible here: this page was not opened from a server that has the file for it.');
  const key = c.pushKey(), was = await r.pushManager.getSubscription(), same = was && was.options.applicationServerKey && String(new Uint8Array(was.options.applicationServerKey)) === String(key); if (was && !same) await was.unsubscribe();
  const sub = same ? was : await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }).catch((e) => { throw new Error('This browser could not turn it on. Try again later, or in another browser. (' + e.message + ')'); });
  if (my !== word) { if (!wish) await sub.unsubscribe(); return; } const took = await c.pushOn(sub); if (my !== word) return;
  if (!took) throw new Error('None of the servers has taken it yet. It is tried again by itself.');
  await info(); wish = false; await store.set('wish', null).catch(() => {});
}
/** What a block does not do. Said where a device was blocked because nobody of mine had added it. */
const LEAK = 'It is blocked. But if somebody else added it, or used your paper line, they may have your key, and no block takes that back. Then make a new identity, and tell those you write to.';
const THIEF = 'You are moving back. But whoever moved you has your key, and no block takes that back. Block under Me each device that is not yours, make a new identity, and tell those you write to.';
let newsOf; const newsBar = new Map();          // one and the same at each drawing: "Block for good?" must not go back by itself (nor by its time: each server has its own)
const barKey = (x) => x.id + x.how + (x.by ? ' by' : ''), q = (s) => cleanName(s).replace(/["“”„«»]/g, "'");          // whoever gave the label wrote it: it shall not get out of its quotation marks
/** A new device, or a paper line that was used: said on each of my devices until it is answered there. */
function newsBars() {
  if (newsOf !== c) { newsBar.clear(); newsOf = c; }          // of another identity, or of this one before it was closed: a new one is not told what the old one was asked
  const l = c.news(), m = c.moved(); if (m) l.unshift({ id: m.to.join(' '), how: 'moved' }); for (const [k, b] of newsBar) if (!l.some((x) => barKey(x) === k)) { newsBar.delete(k); if (b.dataset.tried && !l.some((x) => k.startsWith(x.id))) { const who = c; setTimeout(() => who.alarm(LEAK), 0); } }          // blocked at last
  return l.map((x) => {
    const k = barKey(x), who = c; if (newsBar.has(k)) return newsBar.get(k);
    const out = el('p', { class: 'hot', role: 'alert' }), yes = el('button', { class: 'q', type: 'button' }, x.how === 'by' ? 'Yes, it is mine' : 'Yes, it was me'), no = el('button', { class: 'q', type: 'button' }, x.how === 'moved' ? 'No, move back' : 'Block it');
    yes.onclick = doing(yes, out, () => (x.how === 'moved' ? who.movedYes(m.to) : who.told(x.id, x.how))); no.onclick = x.how === 'moved' ? doing(no, out, async () => { await who.movedNo(); who.alarm(THIEF); }) : () => blockSure(x.how === 'used' ? 'your paper device' : `“${q(x.label)}”`, x.how === 'used', /* as the bar says it: what a device calls itself, and what my store says of it, can come from a thief who is in */ doing(no, out, async () => {
      const n = await who.block(x.id), of = who.outer.servers.length; if (!n && newsBar.get(k) !== b) return who.alarm(LEAK);          /* another of my devices read it in the list and has blocked it already */
      if (!n) { b.dataset.tried = 1; yes.hidden = true; throw new Error('Not blocked yet: no server answered. This device tries again as long as it is open.'); }
      delete b.dataset.tried; who.alarm((n < of ? `Blocked at ${n} of your ${of} servers. This device tells the other as soon as it answers. ` : '') + LEAK); }));
    const b = el('div', { class: 'bar alarm news', role: 'alert' }, el('p', {}, x.how === 'moved' ? `Your home servers are now ${m.to.map((u) => new URL(u).host).join(' and ')}. Another of your devices changed that. Was it you?` : x.how === 'used' ? `Your paper line was used, ${time(x.at)}. ${x.by ? `It was made on “${q(x.by)}”, which you have blocked. ` : ''}Was it you?` : x.how === 'by' ? `The device “${q(x.label)}” was added ${time(x.at)} by “${q(x.by)}”, which you have blocked. Is it yours?` : x.by ? `A new device can read your messages. It calls itself “${q(x.label)}”, added ${time(x.at)} by “${q(x.by)}”, which you have blocked. Was it you?` : `A new device can read your messages. It calls itself “${q(x.label)}”, added ${time(x.at)}. Was it you?`), out, el('div', { class: 'row yn' }, no, yes)); newsBar.set(k, b); return b;
  });
}
let bellBar = null;          // one and the same at each drawing: it may be showing why it did not work
function askBell() {
  const out = el('p', { class: 'hot', role: 'alert' }), yes = el('button', { id: 'bellyes' }, 'Yes'), no = el('button', { class: 'q', id: 'bellno', onclick: async () => { noBell = true; await store.set('nobell', 1).catch(() => {}); await bellOff().catch(() => {}); draw(); } }, 'No');
  yes.onclick = doing(yes, out, async () => { try { await bellOn(); delete bar.dataset.no; } catch (e) { bar.dataset.no = 1; if (Notification.permission === 'denied') { yes.hidden = true; no.textContent = 'OK'; } throw e; } finally { draw(); } });
  const bar = el('div', { class: 'bar', id: 'bell' }, el('p', {}, 'Shall this device tell you when something new comes? It says only that, not who or what.'), out, el('div', { class: 'row yn' }, no, yes)); return bar;
}
/** Asks for the registration that is there already: `reg` waits for the server, which may be silent. */
async function bellOff() {
  const who = c; word++; wish = false; await store.set('wish', null).catch(() => {});
  const off = Promise.resolve(who?.S && who.pushOff()).catch(() => {}); if (who?.me) await who.save().catch(() => {});          // on the disk first: a page closed at once would turn it on again
  if ('caches' in window) await (await caches.open('page')).delete('/push-info');
  if (window.Notification?.permission === 'granted') await (await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription())?.unsubscribe().catch(() => {});
  await Promise.race([off, new Promise((y) => setTimeout(y, 2500))]);          // a server that is down is not waited for: the browser's address is gone already
}
/** At every start: the address of this browser at its maker may have changed, or be gone. */
async function bellAgain() { later = await store.get('later') || 0; noBell = !!await store.get('nobell'); wish = !!await store.get('wish'); try { if (canRing && c?.me && Notification.permission === 'granted' && (c.pushOnNow() || wish)) await bellOn(); } finally { if (c?.me) draw(); } }
/** At a computer the page may be open with nobody there: who has touched nothing for two minutes is not looking, and what has come since the last touch is not read yet (c.here()). */
let touched = Date.now(); const DESK = 120_000, here2 = () => document.visibilityState === 'visible' && (touch.matches || Date.now() - touched < DESK);
for (const k of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(k, () => { const away = Date.now() - touched >= DESK, news = c?.me && !c.here(); touched = Date.now(); if (c?.me) c.active(); if (away) look(); if (news) draw(); }, { passive: true, capture: true }); setInterval(() => { if (c?.me && c.looking && !here2()) c.look(false); }, 5000);
const look = () => { const v = here2(); if (!v) keep(); if (c?.me) c.look(v, touch.matches); if (v) reg.then((r) => r?.getNotifications?.()).then((l) => l?.forEach((n) => n.close())).catch(() => {}); };
navigator.serviceWorker?.controller && (() => { const m = new MessageChannel(); m.port1.onmessage = (e) => { kept = e.data === 'kept'; if (kept && c?.me) draw(); }; navigator.serviceWorker.controller.postMessage('which page', [m.port2]); })();

// ---------- before the chat ----------
function adv(...x) { return el('details', {}, el('summary', { class: 'small' }, 'Advanced'), ...x); }
/** On an iPhone the app on the home screen has a store of its own: an identity made in Safari would not be there. So the home screen comes first. */
function first(go) {
  page(el('div', { class: 'start', id: 'first' }, el('h1', {}, NAME), el('p', {}, 'Do these three steps first, then go on from the new icon. What you do here in the browser does not come along.'),
    el('ol', {}, el('li', {}, 'Press the share button, the square with an arrow. (It may be under the three dots.)'), el('li', {}, 'Choose "Add to Home Screen", then "Add".'), el('li', {}, `Open ${SHORT} from the home screen.`)), el('div', { class: 'row' }, el('button', { class: 'q', id: 'here', onclick: go }, 'Use it here in the browser all the same'))));
}
let here = false, put = null;          // put: Android's own question about the home screen, kept until the person asks for it
const puts = () => document.querySelectorAll('.put').forEach((b) => { b.hidden = !put; }); addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); put = e; puts(); }); addEventListener('appinstalled', () => { put = null; puts(); });
const putButton = (id = 'put', cls = 'q') => el('button', { class: cls + ' put', id, type: 'button', hidden: !put, onclick: async () => { const e = put; put = null; puts(); await e?.prompt(); } }, `Put ${NAME} on the home screen`);
/** The square on another device's screen led here (addDevice): the address is after the #, which no server sees. Only read here, never trusted: the digits decide. */
let told = null; { const m = /^#add=([^&]{0,160})$/.exec(location.hash); if (m) { try { told = decodeURIComponent(m[1]); } catch { told = ''; } history.replaceState(history.state, '', location.pathname); } }
/** More about it, in the page itself: nothing is fetched from anywhere. What does not work yet stands here too. */
function more(note) {
  const li = (...l) => el('ul', {}, l.map((x) => el('li', {}, x)));
  page(el('div', { class: 'start read', id: 'about1' }, el('h1', {}, `How ${NAME} works`), el('p', {}, 'You write to people you know by their email address. Messages and files are end-to-end encrypted: your device encrypts them before they leave it, and only the devices of those you write to can decrypt them.'),
    el('h2', {}, 'Your identity is on your devices'), el('p', {}, 'There is no account with us and no password. When you create an identity, its keys are made on your device. Your email address is its name, and a code by mail shows that the address is yours.'),
    el('h2', {}, 'Have at least two devices'), el('p', {}, 'If you lose your only device, your identity is gone. We cannot bring it back. So add a second device early: your computer or phone, or a paper device, which is one line of text that you keep in a safe place.'),
    el('h2', {}, 'What the servers see'), el('p', {}, 'Your messages lie encrypted on two servers. The servers cannot decrypt them. They do see from which network address a device connects and when, who begins a conversation with whom, and how much is sent.'),
    el('h2', {}, 'Ten days'), el('p', {}, 'Messages and files are deleted after ten days. Save what you want to keep.'),
    el('div', { class: 'flat' }, el('h2', {}, 'What is not good yet'), li('Whoever runs the servers may let only invited addresses create an identity.', 'Somebody who gets hold of an open device of yours can read all your messages, old ones too.', 'You trust the page that our server hands out.')),
    el('p', {}, NAME + ' is made by Arti Berg. Our consultants are artificial persons: AIs with a name and an email address of their own.'), el('div', { class: 'row' }, el('button', { type: 'button', id: 'back1', onclick: () => start(note) }, 'Back')))); app.scrollTop = 0; inner = () => start(note); steps(); $('#back1').focus({ preventScroll: true });
}
/** A client of a form that was left, or tried once more: it is ended, and what it wrote is taken away, before the next one begins. */
let leaving = Promise.resolve(); const leave = () => { const was = c; c = null; if (was) leaving = leaving.then(() => was.quit()).catch(() => {}); return leaving; }, next = async () => { await leave(); return c = make(); };
function start(note) {
  leave(); inner = null; setTimeout(steps, 0);
  if (iPhone && !onHome() && !here && !note) return first(() => { here = true; start(); });
  const more1 = el('button', { class: 't', id: 'more', type: 'button', onclick: () => more(note) }, 'How it works');
  page(el('div', { class: 'hello' }, el('header', {}, ring(), el('h1', {}, NAME), el('p', {}, 'Private chat for people and artificial persons. Messages are encrypted on your device. Only you and those you write to can read them.'), more1),
    el('div', { class: 'todo' }, note && el('p', { class: 'hot', role: 'alert' }, note), el('button', { id: 'new', onclick: () => create() }, 'Create an identity'), el('button', { class: 'q', id: 'paper', onclick: paper }, 'Import from a paper device'), el('button', { class: 't', id: 'link', onclick: () => link() }, 'Add this device to my identity'), putButton(),
      el('p', { class: 'small' }, 'New, from Arti Berg'))));
  if (told !== null) { const n = told; told = null; link(n); }
}
/** The way out when this browser's identity cannot be opened any more. Nothing is erased before the question is answered. */
function over() {
  const b = el('button', { class: 'q', type: 'button', id: 'over' }, 'Start over in this browser');
  b.onclick = () => sure('Start over in this browser?', 'This erases what this browser has of your identity. You can come back only with another device of yours, or your paper device.', 'Erase and start over', erase); const erase = async () => { if (!b.isConnected) return; opening++; const was = c; b.disabled = true; await bellOff().catch(() => {}); c = null; await was?.erase().catch(() => {}); await store.clear(); start(); }; return [b];
}
function form(title, intro, parts, button, f, back = null) { const out = el('p', { class: 'hot', role: 'alert' }), b = el('button', { type: 'submit' }, button), busy = el('p', { class: 'small', role: 'status' }), fm = el('form', {}, ...parts, out, busy, el('div', { class: 'row yn' }, back ? null : el('button', { class: 'q', type: 'button', onclick: () => start() }, 'Back'), b), ...(back || [])); fm.onsubmit = doing(b, out, async () => { const t = setTimeout(() => { busy.textContent = 'A moment …'; }, 400); try { await f(); } finally { clearTimeout(t); busy.textContent = ''; } }); page(el('div', { class: 'start' }, el('h1', {}, title), el('p', {}, intro), fm)); inner = back ? null : start; steps(); fm.querySelector('input,textarea')?.focus(); return out; }
function create(was = {}) {
  const n = field('Email address', { type: 'text', inputmode: 'email', autocomplete: 'email', id: 'name', required: true, value: was.name || '' }), d = field('Your name, as others see it', { id: 'display', maxlength: 64, autocapitalize: 'words', autocomplete: 'name', value: was.display || '' }), free = el('input', { type: 'checkbox', id: 'free' }), s = field('Home servers (two)', { id: 'servers', value: HOME.join(' ') }), l = naming(device(), 'label'), p = field('Passcode for this device (may be empty)', { type: 'password', id: 'pass', autocomplete: 'new-password' });
  let sure = null; n.i.oninput = () => { const b = $('form [type=submit]'); if (b) { b.textContent = 'Create'; b.className = ''; } $('#linkit')?.remove(); sure = null; };
  const taken = (b) => { b.textContent = 'All my devices are lost: start again'; b.className = 'q'; $('#linkit')?.remove(); b.before(el('button', { type: 'button', id: 'linkit', onclick: () => link(n.i.value.trim()) }, 'Add this device to it')); };
  form('Create an identity', 'Your email address is your name here: others find you by it. We mail you a code to see that it is yours. The address cannot be changed later.', [n.l, d.l, l.l, adv(s.l, p.l, el('p', { class: 'small' }, 'Your keys are never whole on any device or server while the app is closed.'), el('label', { class: 'c' }, free, 'My name here is not an email address. Nobody can look me up, and I give others my card myself.'))], 'Create', async () => {
    const raw = n.i.value.trim(), bt = $('form').querySelector('[type=submit]'); if (!M.isEmail(raw) && (!free.checked || raw.includes('@'))) throw new Error('This is not an email address. Is there a comma or a space in it? It should look like anna@company.se.');
    const v = M.normName(raw), c = await next();
    const had = sure !== v && v.includes('@') ? await c.lookup(v).catch((e) => (e.code === 'none' ? null : 'silent')) : null; if (had === 'silent') { sure = v; bt.textContent = 'Go on all the same'; throw new Error('The card directory does not answer, so it cannot be seen whether this address has an identity already. If you use the app on another device, press Back and choose Add this device to my identity.'); }
    if (had) { sure = v; taken(bt); throw new Error('This address is in use already. If it is yours, add this device to it: then your conversations come along. If you have lost all your devices and have no paper device, you can start again, but the old conversations do not come back.'); }
    await c.create({ name: n.i.value, display: d.i.value, servers: servers(s.i.value), label: l.i.value.trim() || device(), passcode: p.i.value }); enter(); if (v.includes('@')) confirmDialog(true); });
}
function link(name = '') {
  const n = field('Email address', { inputmode: 'email', autocomplete: 'email', id: 'name', required: true, value: name }), d = field('The 8 digits', { inputmode: 'numeric', id: 'digits', required: true }), s = field('Home servers', { id: 'servers', value: HOME.join(' ') }), l = naming(device(), 'label'), p = field('Passcode for this device (may be empty)', { type: 'password', id: 'pass', autocomplete: 'new-password' });
  const out = form('Add this device', 'Take out the device where you use the app already. Press Me there, then Add a device. It shows 8 digits.', [n.l, d.l, l.l, adv(s.l, p.l), el('p', { class: 'small', id: 'lostone' }, 'Is that device lost? Press Back and use your paper device. If you have none: Back, Create an identity, and the same address.')], 'Add', async () => { out.className = 'small'; out.textContent = 'Say yes on the other device …'; try { await (await next()).linkJoin({ name: n.i.value, digits: d.i.value, servers: servers(s.i.value), label: l.i.value.trim() || device(), passcode: p.i.value }); } catch (e) { out.className = 'hot'; throw e; } enter(); }); if (name) d.i.focus(); void out;
}
function paper() {
  const t = field('Paper device', { id: 'ptext', required: true, type: 'password' }), l = naming(device(), 'label');
  form('Use your paper device', 'Paste the line that starts with artichat1. This becomes a new device of yours. The line still works afterwards: keep it.', [t.l, l.l], 'Continue', async () => { await (await next()).usePaper(t.i.value, { label: l.i.value.trim() || device() }); enter(); dialog('Welcome back', [el('p', {}, 'Is an old device of yours lost or stolen? Shut it out: press Me, and Block beside it.')], [el('button', { type: 'button', id: 'tome', onclick: mine }, 'Show my devices')]); });
}
/** Nothing is taken away before the press: the servers may be wrong. */
const broken = () => { c = null; const out = el('p', { class: 'hot', role: 'alert' }), b = el('button', { id: 'anew' }, 'Begin again'); b.onclick = doing(b, out, async () => { opening++; await store.clear(); start(); }); page(el('div', { class: 'empty' }, el('p', { role: 'alert' }, 'This page was closed before your identity was ready here. Please do it once more.'), out, el('div', { class: 'row mid' }, b, el('button', { class: 'q', onclick: () => begin() }, 'Try to open it')))); };
function passcode() { const p = field('Passcode', { type: 'password', id: 'pass', autocomplete: 'current-password' }); form(NAME, 'This device has a passcode.', [p.l], 'Open', async () => { const mine = c = make(); try { await c.open(p.i.value); } catch (e) { if (c !== mine) return; if (e.code === 'never') return broken(); throw e; } if (c !== mine) return; enter(); codeAgain(); }, over()); }
/** The phone closed the page while its owner read the mail: the step with the code comes back, if the address is not confirmed yet. */
async function codeAgain() {
  const me = c, a = await store.get('asked').catch(() => null); if (!a || !me?.me || a.id !== M.code(me.me.iid) || Date.now() - a.t > 55 * 60_000) return;
  await me.listed(); if (c !== me || !me.me) return; if (me.dir === 'yes') return store.set('asked', null).catch(() => {}); if (!dlg.open && !sureWin && !me.list().length) confirmDialog(true);
}
function enter() { inner = told = null; c.onpush = () => { if (c?.pushGone()) bellAgain().catch(() => {}); else if (ringing()) info().catch(() => {}); }; drawn = ''; navigator.storage?.persist?.(); draw(); look(); bellAgain().catch(() => {}); }

// ---------- the chat ----------
/** A title that looks like an address proves as little as a name that does: then the people are named. */
const titled = (x) => (x.title && !likeAddress(x.title) ? cleanName(x.title) : '');
const title = (x) => (titled(x) ? titled(x) : x.others.map((i) => person(i)).join(', ') || 'Only you');
/** The name that somebody has chosen; it proves nothing. One that looks like an address is not shown: their own address is, which is what has been checked. */
const called = (k) => { const d = cleanName(k?.display || k?.name || '?'); return k && (d.normalize('NFKC').includes('@') || likeAddress(d)) ? cleanName(k.name) : d; };
/** Name and address; when the name is no better than the address, that alone. */
const both = (k, f) => (called(k) === cleanName(k?.name || '?') ? nm(k?.name) : f(iso(called(k)), nm(k?.name)));
const person = (iid) => { const k = c.cardOf(iid); return k ? called(k) : 'somebody'; };
const HOW = { group: 'not checked', lookup: 'email address confirmed', card: 'card given by hand', code: 'verified: code compared', digits: 'verified with 4 digits' };
// Between press and release nothing is redrawn: a button replaced in between would lose the click.
let down = false, late = false, reading = 0, marked = -1; const shown = new Map(), PAGE = 200;
addEventListener('pointerdown', () => { down = true; }, true); for (const k of ['pointerup', 'pointercancel', 'blur']) addEventListener(k, (e) => { if (k === 'blur' && e.target !== window) return; down = false; if (late) { late = false; setTimeout(draw, 0); } }, true);
function draw() {
  if (!c) return; if (down) { late = true; return; }
  const f = document.activeElement, key = f && app.contains(f) ? (f.id ? '#' + f.id : f.dataset.cid ? `.item[data-cid="${f.dataset.cid}"]` : null) : null; redraw(); if (key && !document.contains(f)) $(key)?.focus({ preventScroll: true });
}
function redraw() {
  if (c.lost) { bellOff().catch(() => {}); c = null; sureWin?.close(); if (dlg.open) dlg.close(); return start('This device was blocked by another of your devices. What it had stored is erased. If it was not you who did it, somebody has your key: make a new identity, and tell those you write to on another channel.'); }
  if (!c.me || !c.running) return;
  live?.(); const got = c.list(), req = got.filter((y) => y.request), l = [...req.slice(0, 3), ...got.filter((y) => !y.request), ...req.slice(3)], x = l.find((y) => y.cid === at); if (at && !x) at = null; if (x?.unread && !x.request && c.here() && !reading) reading = setTimeout(() => { reading = 0; if (c?.me && at && c.here()) c.markRead(at); }, 800);       // not for each message of a burst
  if (!$('.two')) { page(el('div', { class: 'two' }, el('section', { class: 'side', 'aria-label': 'Conversations' }, el('div', { class: 'top' }, el('button', { class: 'ringb', id: 'ring', 'aria-label': 'About ' + NAME, title: NAME, onclick: ringPage }, ring()), el('h1', { class: 'grow', 'aria-label': NAME }, el('span', { class: 'long' }, NAME), el('span', { class: 'short' }, SHORT)), el('button', { id: 'plus', onclick: plus, 'aria-label': 'New chat' }, sign(PLUS), 'New'), el('button', { class: 'q', id: 'me', onclick: mine }, 'Me')), el('div', { id: 'bars' }), el('div', { class: 'list', id: 'list' })), el('section', { class: 'talk', id: 'talk', 'aria-label': 'Conversation' }))); }
  $('.two').classList.toggle('open', !!at); steps();
  const off = c.outer.servers.filter((u) => c.status.get(u) === 'down');
  $('#bars').replaceChildren(...c.alarms.map((a) => el('div', { class: 'bar alarm', role: 'alert' }, cleanQuote(a.text, 400), ' ', el('button', { class: 'q', onclick: () => { c.alarms = c.alarms.filter((y) => y !== a); draw(); } }, 'OK'))), ...(c.dir === 'no' || c.dir === 'other' ? [el('div', { class: 'bar', role: 'status' }, el('p', { class: 'small' }, c.dir === 'no' ? 'Others cannot find you by your email address yet.' : `Your address leads to another identity at ${CARDHOST}. Was it you, before you lost your devices? Then confirm the address again.`), el('button', { class: 'q', id: 'confirm', onclick: () => confirmDialog() }, 'Confirm my address'))] : []), ...(off.length ? [el('div', { class: 'bar small', role: 'status' }, off.length === c.outer.servers.length ? 'No connection to your servers. What you write is sent later.' : `${new URL(off[0]).host} does not answer. The other server is used.`)] : []));
  if (kept && c.status.get(location.origin) === 'up') kept = false;
  if (kept) $('#bars').append(el('div', { class: 'bar small', role: 'status', id: 'kept' }, 'The server that hands out this page does not answer. You see the page as it was last time.'));
  if (canRing && !noBell && (Notification.permission === 'default' || bellBar?.dataset.no || wish && !ringing()) && l.some((y) => y.msgs.length || y.request)) $('#bars').append(bellBar ||= askBell());
  $('#bars').prepend(...newsBars());
  if (newPage && Date.now() > newLater) $('#bars').prepend(newerBar());
  const alone = c.devs && c.devices().filter(real).length < 2 ? need(!!$('#bell')) : null; if (alone && l.length) $('#bars').append(alone);
  const unread = l.reduce((s, y) => s + (y.cid === at && document.visibilityState === 'visible' ? 0 : y.request ? 1 : y.unread || 0), 0); if (unread !== marked) { marked = unread; (unread ? navigator.setAppBadge?.(unread) : navigator.clearAppBadge?.())?.catch(() => {}); }
  const asks = l.filter((y) => y.request).length, asking = asks ? [el('p', { class: 'small asking', id: 'asking' }, asks === 1 ? '1 new request' : `${asks} new requests`)] : [];          // three of them first in the list, with the number of all: at the bottom nobody sees them on a small screen, and all fifty that strangers can make would push my own chats out of it
  $('#list').replaceChildren(...asking, ...(l.length ? l.map((y) => { const m = y.msgs.at(-1); return el('button', { class: 'item' + (y.cid === at ? ' on' : '') + (y.unread || y.request ? ' new' : ''), 'data-cid': y.cid, 'aria-current': y.cid === at ? 'true' : null, onclick: () => { keep(); at = y.cid; drawn = ''; draw(); } }, face(y), el('span', { class: 'who' }, el('b', {}, el('span', {}, title(y)), el('span', { class: 'small' }, y.last ? time(y.last) : '')), el('span', { class: 'sub' }, el('span', { class: 'small' }, y.request ? 'Wants to talk with you' : m ? whose(y, m) + line(m) : 'No messages yet'), y.unread && !y.request && !(y.cid === at && document.visibilityState === 'visible') ? el('i', { class: 'n' }, String(y.unread), el('span', { class: 'heard' }, ' unread')) : null))); }) : [el('div', { class: 'hi' }, el('h2', {}, 'Add your first contact'), el('p', {}, 'You need their email address, or a contact card that they have given you.'), el('div', { class: 'row yn' }, el('button', { class: 'q', id: 'card1', onclick: giveCard }, 'Share my card'), el('button', { id: 'plus1', onclick: plus }, 'Add a contact')), putButton('put1', 't')), alone].filter(Boolean)));
  const sig = x ? JSON.stringify([at, x.title, x.request, x.ready, x.request && c.asked?.get(x.creator), x.out, x.members, x.lost, x.behind, x.asked, x.deleted, shown.get(at), x.msgs.slice(-(shown.get(at) || PAGE)).map((m) => [m.mid, c.sent(at, m), m.unsent]), !!c.checkWaiting(at), c.checkSays(at), c.contacts().map((k) => [k.iid, k.how, k.display, k.was])]) : 'none'; if (sig !== drawn) { drawn = sig; talk(x); }
}
/** Has it come all the way? One that was closed in the middle has been seen, but no server has its half, and it can never open. */
const ready = (d) => !!d && d.seen > 0 && d.half;
/** The devices that would bring me back: one that was added but never opened is none, nor is a paper line that nobody has saved. */
const real = (d) => !d.blocked && !d.unknown && (d.mine || (d.paper ? d.used || d.kept : ready(d) || !d.added));
/** One device is not enough: this stays until there are two. Who says Later has it as one line for three days. */
let later = 0; const LATER = 3 * 86400_000;
function need(small) {
  if (small || Date.now() - later < LATER) return el('div', { class: 'need less', id: 'need' }, el('span', { class: 'grow' }, 'You have only one device.'), el('button', { class: 't', id: 'need2', onclick: twoWays }, 'Add a second'));
  return el('section', { class: 'need', id: 'need', 'aria-label': 'A second device' }, el('h2', {}, 'Add a second device'), el('p', {}, 'If you lose this one, your identity and your chats are gone. Nobody can bring them back, not even we.'), el('div', { class: 'row yn' }, el('button', { class: 't', id: 'needlater', onclick: () => { later = Date.now(); store.set('later', later).catch(() => {}); draw(); } }, 'Later'), el('button', { id: 'need2', onclick: twoWays }, 'Add one now')));
}
function twoWays() {
  dialog('A second device', [el('p', {}, 'Your identity is only on your devices. With two, you can lose one and still have it. Choose one of these, or do both:'), el('h2', {}, touch.matches ? 'Your computer, or another phone' : 'Your phone, or another computer'), el('p', {}, 'You read and write on both. It takes a minute, and you need both at hand.'), el('button', { type: 'button', id: 'add2', onclick: addDevice }, 'Add a device'), el('h2', {}, 'A paper device'), el('p', {}, 'One line of text that you keep in a safe place, for the day when your devices are gone.'), el('button', { class: 'q', type: 'button', id: 'paper2', onclick: () => paperDialog() }, 'Make a paper device')]);
}
/** My card: what others need to write to me when they cannot look me up. It is long, so it goes as a file. */
async function giveCard() {
  const text = M.cardText(c.cardBytes), f = new File([text], `${c.me.name.replace(/[^\w.@-]/g, '_')}-arti-berg-chat-card.txt`, { type: 'text/plain' }), out = el('p', { role: 'status' }), b = el('button', { type: 'button', id: 'cardfile' }, touch.matches && navigator.canShare?.({ files: [f] }) ? 'Share the card' : 'Save the card'), cp = el('button', { class: 'q', type: 'button', id: 'cardcopy' }, 'Copy it as text');
  b.onclick = doing(b, out, async () => { if (touch.matches && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (e) { if (e.name !== 'AbortError') throw e; } return; } const u = URL.createObjectURL(f); el('a', { href: u, download: f.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 60_000); out.textContent = 'Saved. Send the file to the person.'; });
  cp.onclick = doing(cp, out, async () => { try { await navigator.clipboard.writeText(text); } catch { throw new Error('The browser did not allow copying'); } out.textContent = 'Copied. It is long: about four pages of letters.'; });
  dialog('My contact card', [el('p', {}, `Most people only need your address, ${nm(c.me.name)}. The card is for somebody who cannot find you by it. It holds nothing secret.`), out], [cp, b]);
}
/** A circle with a letter. Its colour comes from the identity, so that two with the same name differ. (The page's policy allows no style in an attribute.) */
function face(y) { const id = y.group ? y.cid : y.others[0] || y.cid, e = el('i', { class: 'face', 'aria-hidden': 'true' }, [...(titled(y) || (y.others[0] ? person(y.others[0]) : 'You'))][0]?.toUpperCase() || '?'); let h = 0; for (const k of id) h = (h * 31 + k.charCodeAt(0)) % 360; e.style.setProperty('--h', h); return e; }
/** Before the last line in the list: mine, or in a group whose. */
const whose = (y, m) => (!said(m) ? '' : m.from === c.outer.iid ? 'You: ' : y.group ? cleanName(person(m.from)).split(' ')[0] + ': ' : '');
/** Who has come in: by this device's own comparison of the lists, not by the creator's word. */
const cameIn = (m) => { const l = JSON.parse(m.body).map((i) => iso(person(i))); return `${l.join(', ')} ${l.length > 1 ? 'have' : 'has'} come in.`; };
function line(m) { if (m.kind === 'text') return cleanQuote(m.body, 80); if (m.kind === 'file') { try { return 'File: ' + cleanQuote(JSON.parse(m.body).name, 60); } catch { return 'File'; } } return m.kind === 'leave' ? 'Has left' : m.kind === 'in' ? cameIn(m) : 'The members changed'; }
/** The field is as high as what is written, up to the style's max-height. */
function grow(t) { t.style.height = ''; if (t.scrollHeight > t.clientHeight) t.style.height = t.scrollHeight + 2 + 'px'; t.style.overflowY = t.scrollHeight > t.clientHeight + 2 ? 'auto' : 'hidden'; if (low) bottom(); }
function keep() { const t = $('#text'); if (t && at && c?.me) c.draft(at, t.value); }
function talk(x) {
  const box = $('#talk'); if (!x) return box.dataset.shape = '', box.replaceChildren(el('div', { class: 'empty' }, ring(), el('p', {}, c.list().length ? 'Choose a conversation.' : 'Your conversations open here.')));
  const old = $('#msgs'), end = !old || box.dataset.cid !== x.cid || low, top = old?.scrollTop, focus = document.activeElement?.id === 'text' && box.dataset.cid === x.cid; if (box.dataset.cid === x.cid) keep(); box.dataset.cid = x.cid;
  const other = x.others.length === 1 && !x.group ? c.contacts().find((k) => k.iid === x.others[0]) : null, bk = el('button', { class: 'q back', onclick: () => { keep(); at = null; drawn = ''; draw(); }, 'aria-label': 'Back' }, sign(BACK));
  const asked = x.request && !c.contacts().some((y) => y.name === c.cardOf(x.creator)?.name && y.iid !== x.creator) ? c.asked?.get(x.creator) : null;
  const more = !x.request && !x.out && x.ready ? el('button', { id: 'about', type: 'button', onclick: () => about(x.cid), title: x.group ? 'Members' : 'About' }, title(x)) : null;          // the face, the name and the line under it are one button (its ::after lies over all three); the name stays a heading
  const head = el('div', { class: 'top' }, bk, el('div', { class: 'grow who' }, face(x), el('div', { class: 'grow' }, el('h2', {}, more || title(x)), el('span', { class: 'small' + (other && ['digits', 'code', 'lookup'].includes(other.how) || asked === 'yes' ? ' good' : '') }, x.group ? (x.others.length === 1 ? 'with ' + both(c.cardOf(x.others[0]), (n, a) => `${n}, ${a}`) : `${x.members.length} members`) : x.others.length ? `${nm(c.cardOf(x.others[0])?.name)}, ${other && other.how !== 'lookup' ? HOW[other.how] : other || asked === 'yes' ? 'confirmed' : 'not checked'}` : ''))));
  if (x.request) { box.dataset.shape = ''; const k = c.cardOf(x.creator), twin = c.contacts().some((y) => y.name === k?.name && y.iid !== x.creator), known = twin ? 'twin' : c.asked?.get(x.creator), like = k && c.contacts().find((y) => y.iid !== x.creator && y.name !== k.name && nameKey(called(y)) === nameKey(called(k))); if (!c.asked?.has(x.creator)) c.askAbout(x.creator).catch(() => {}); return box.replaceChildren(head, el('div', { class: 'empty ask' }, face(x), el('h2', {}, x.group ? `${iso(title(x))}, a group${x.wider ? ` of ${x.members.length}` : ''}` : iso(called(k))), el('p', {}, `${x.group ? both(k, (n, a) => `${n} (${a})`) : nm(k?.name)} wants to talk with you${x.group ? ' in this group' : ''}. ${x.wider ? 'They asked as one person, but there are more here. All of them would read what you write. ' : ''}${x.known && !x.wider ? 'They have begun many chats that you have not answered, so this one asks first. ' : ''}You see the messages when you accept. If you decline, they are not told.`), el('p', { class: known === 'yes' ? 'small good' : known === 'other' || known === 'twin' ? 'hot' : 'small', id: 'known' }, known === 'yes' ? 'The app has checked, with a code by mail, that the address is theirs.' : known === 'other' ? 'Careful: that address belongs to somebody else.' : known === 'twin' ? 'Careful: you have a contact with this address and another key. Ask them on another channel before you accept.' : ['code', 'digits'].includes(c.contacts().find((y) => y.iid === x.creator)?.how) ? 'You have compared keys with them.' : 'Nobody has confirmed who this is.'), c.shut().some((i) => i !== x.creator && c.cardOf(i)?.name === k?.name) ? el('p', { class: 'hot', id: 'again' }, 'You have blocked somebody with this address. This is another key: they may have begun anew.') : null, x.like ? el('p', { class: 'hot', id: 'like' }, `Careful: this address looks like ${nm(x.like)}, whom you know, but it is another one.`) : null, like ? el('p', { class: 'hot', id: 'samename' }, `You have a contact who is called the same, with another address: ${nm(like.name)}. Is this somebody else? Ask them if you are not sure.`) : null, el('div', { class: 'row mid' }, el('button', { class: 'q', id: 'no', onclick: () => { c.accept(x.cid, false); at = null; draw(); } }, 'Decline'), el('button', { id: 'yes', onclick: () => { c.accept(x.cid, true, known === 'twin'); drawn = ''; redraw(); $(touch.matches ? '#msgs' : '#text')?.focus({ preventScroll: true }); } }, known === 'twin' ? 'I have asked them: accept' : 'Accept')), blockIt(x.creator))); }
  const renamed = c.contacts().filter((k) => k.was !== undefined && k.was !== k.display && x.others.includes(k.iid));
  const shape = JSON.stringify([x.cid, x.out, x.ready, x.request, !x.group && !!c.checkWaiting(x.cid), !x.group && c.checkSays(x.cid) === 'no', x.group && x.twins, renamed.map((k) => [k.iid, k.was, k.display]), x.asked]), same = box.dataset.shape === shape && old; box.dataset.shape = shape;
  const mine = x.msgs.findLast?.((m) => said(m) && m.from === c.outer.iid)?.mid, list = el('div', { class: 'msgs', id: 'msgs', role: 'log', tabindex: '0', onscroll: seen, 'aria-label': 'Messages' }, x.msgs.length > (shown.get(x.cid) || PAGE) ? el('button', { class: 'q', id: 'earlier', onclick: () => { shown.set(x.cid, (shown.get(x.cid) || PAGE) + PAGE); drawn = ''; draw(); } }, 'Show earlier messages') : x.deleted ? el('p', { class: 'note', id: 'older' }, 'Older messages have been deleted.') : null, x.msgs.slice(-(shown.get(x.cid) || PAGE)).flatMap((m, i, l) => { try { const p = l[i - 1], day = !p || new Date(p.shown).toDateString() !== new Date(m.shown).toDateString(); return [day ? el('p', { class: 'note day' }, dayName(m.shown)) : null, bubble(x, m, !day && p.from === m.from && said(p) && said(m) && m.shown - p.shown < 300_000, mine === m.mid)]; } catch (e) { console.error(e); return el('p', { class: 'note hot' }, 'A message that cannot be shown.'); } }), !x.group && !x.deleted && x.creator === c.outer.iid && x.msgs.some(said) && !x.msgs.some((m) => m.from !== c.outer.iid) ? el('p', { class: 'note' }, `The first time, ${title(x)} must accept before your messages are shown. The answer comes here.`) : null, x.behind ? el('p', { class: 'note hot' }, 'The group has changed, and your invitation to the new one has not come yet.') : null, x.lost.length ? el('p', { class: 'note hot' }, `${x.lost.length === 1 ? 'A message is' : x.lost.length + ' messages are'} missing. ${[...new Set(x.lost)].map((i) => nm(person(i))).join(', ')} had read more than what has come here.`) : null);
  if (same) { const had = document.activeElement; box.querySelector('.top').replaceWith(head); patch(old, list); roll(old, end ? old.scrollHeight : top); settle(); if (had?.id && !document.contains(had)) $('#' + had.id)?.focus({ preventScroll: true }); return; }          // the fields one may be typing in are not touched
  const kids = [head], was = $('#text'), sel = focus && [was.selectionStart, was.selectionEnd]; if (!x.group && c.checkWaiting(x.cid)) { const i = el('input', { id: 'chk', inputmode: 'numeric', maxlength: 6, 'aria-label': '4 digits', autocomplete: 'off' }), out = el('span', { class: 'hot', role: 'alert' }), b = el('button', { type: 'submit' }, 'Verify'), f = el('form', { class: 'bar' }, el('p', {}, `${title(x)} wants to verify. Ask for the 4 digits by phone or face to face:`), el('div', { class: 'row' }, el('span', { class: 'grow' }, i), b), out); f.onsubmit = doing(b, out, async () => { c.checkAnswer(x.cid, i.value); draw(); }); kids.push(f); }
  if (!x.group && !x.request && c.checkSays(x.cid) === 'no' && !c.checkWaiting(x.cid)) kids.push(el('div', { class: 'bar alarm', id: 'chkno', role: 'alert' }, el('p', {}, FAILED), el('button', { class: 'q', type: 'button', onclick: () => { about(x.cid); $('#chkstart').click(); } }, 'Show new digits')));
  if (x.group && !x.out) kids.push(...x.twins.map(twinBar)); kids.push(...renamed.map(nameBar));
  kids.push(list);
  if (x.out) kids.push(el('p', { class: 'note' }, 'You are no longer in this group.')); else if (!x.ready) kids.push(el('p', { class: 'note' }, 'Waiting for the conversation to arrive …' + (x.asked ? ` ${nm(person(x.creator))}, who started it, is asked for it.` : '')));
  else if (x.asked && x.members.length > 2) kids.push(el('p', { class: 'note', id: 'away', role: 'status' }, `You have been away for a long time. ${nm(person(x.creator))}, who started this group, is asked if you are still in it. You can write when the answer has come.`));          // the client refuses to send then (listOk); what was half written stays
  else { const no = el('p', { class: 'hot small', role: 'alert', id: 'notsent' }), t = el('textarea', { id: 'text', rows: 1, maxlength: 20000, placeholder: 'Write a message', 'aria-label': 'Message', enterkeyhint: touch.matches ? 'enter' : 'send', oninput: () => { grow(t); clearTimeout(typed); typed = setTimeout(keep, 800); } }); t.value = c.draft(x.cid); const send = () => { const v = t.value.trim(); if (!v) return; try { c.send(x.cid, 'text', t.value.trimEnd()); no.textContent = ''; } catch (e) { no.textContent = e.message; return; } t.value = ''; c.draft(x.cid, ''); low = true; grow(t); draw(); }; t.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !touch.matches) {          // on a phone Enter is a new line, as in other chats: there the button sends
      e.preventDefault(); send(); } }; kids.push(no, el('div', { class: 'write' }, el('button', { class: 'q', id: 'attach', onclick: () => attach(x.cid), title: 'Send a file', 'aria-label': 'Send a file' }, sign(CLIP)), t, el('button', { id: 'send', onclick: send, onmousedown: (e) => e.preventDefault(), title: 'Send', 'aria-label': 'Send' }, sign(SEND)))); }
  box.replaceChildren(...kids); roll(list, end ? list.scrollHeight : top); low = end; $('#text') && grow($('#text')); settle(); if (focus) { const t = $('#text'); t?.focus(); t?.setSelectionRange(...sel); }
}
const TEN = 'Messages and files are deleted after ten days, in the app and at the servers. Save what you want to keep.', FAILED = 'The digits did not match. Show new digits and try again. If that fails too, somebody may be in between.';
/** A contact calls themselves something else now: that is said until it has been seen, for the name is what one reads. */
const nameBar = (k) => { const same = c.contacts().find((y) => y.iid !== k.iid && nameKey(called(y)) === nameKey(called(k))); return el('div', { class: 'bar alarm renamed', role: 'alert' }, `${iso(cleanName(k.was))} has changed name to ${iso(called(k))}. It is the same contact as before, with the address ${nm(k.name)}.${same ? ` You have another contact who is called that: ${nm(same.name)}. Look at the address.` : ''} `, el('button', { class: 'q', onclick: () => { c.seenName(k.iid); drawn = ''; draw(); } }, 'OK')); };
/** Whom a group's creator says is somebody I know, with a key that is not the one I know. */
const known = (i) => c.contacts().find((k) => k.iid !== i && k.name === c.cardOf(i)?.name), twinBar = (i) => el('div', { class: 'bar alarm twin', role: 'alert' }, `Careful: this group has somebody with the address ${nm(c.cardOf(i)?.name)} and another key than the ${iso(called(known(i)))} you know. Ask ${iso(called(known(i)))} on another channel before you write here.`);
const said = (m) => m.kind === 'text' || m.kind === 'file', clock = (t) => new Date(t).toLocaleTimeString([], HM);
const dayName = (t) => { const d = new Date(t), n = new Date(), y = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1), o = d.toDateString(); return o === n.toDateString() ? 'Today' : o === y.toDateString() ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() === n.getFullYear() ? {} : { year: 'numeric' }) }); };
/** An address in a text can be pressed only when it is written just as the browser reads it: what one sees is where one comes. */
function linked(s, cut = false) {          // cut: more follows; an address that reaches the end may be half of one, and is no link
  const out = []; let at = 0, tried = 0; for (const m of s.matchAll(/https?:\/\/[\x21-\x7e]+/g)) {
    if (tried++ >= 50) break; if (cut && m.index + m[0].length === s.length) continue;
    let k = m[0].length, open = 0, u; for (const y of m[0]) open += y === '(' ? 1 : y === ')' ? -1 : 0;          // counted once: twenty thousand brackets must not stop the page
    for (; k; k--) { const y = m[0][k - 1]; if (y === ')' && open < 0) open++; else if (!`.,;:!?'"`.includes(y)) break; } const a = m[0].slice(0, k); try { u = new URL(a); } catch { continue; }
    if (u.username || u.password || /[^\x21-\x7e]/.test(s[m.index + m[0].length] || ' ') && !/\s/.test(s[m.index + m[0].length] || ' ') || !(u.href === a || u.href === a + '/')) continue;
    out.push(s.slice(at, m.index), el('a', { href: u.href, target: '_blank', rel: 'noopener noreferrer' }, a)); at = m.index + a.length;
  } out.push(s.slice(at)); return out;
}
/** run: goes on where the one before ended, by the same person; last: my newest one. Where my message is, is said of that one, and of any that is not at both servers yet. */
function bubble(x, m, run, last) {
  const me = m.from === c.outer.iid; if (m.kind === 'leave') return el('p', { class: 'note' }, `${nm(person(m.from))} has left.`);
  if (m.kind === 'in') return el('p', { class: 'note' }, cameIn(m));
  if (m.kind === 'next') { if (m.from !== x.creator) return null; let o = [], to; try { ({ out: o, g: to } = JSON.parse(m.body)); } catch { /* nothing */ } o ||= []; if (!o.length && x.msgs.some((y) => y.kind === 'in' && y.g.split('/')[1] === String(to))) return null; return el('p', { class: 'note' }, o.length ? `${o.map((i) => nm(person(i))).join(', ')} ${o.length > 1 ? 'are' : 'is'} no longer in the group.` : 'The members changed.'); }
  const n = c.sent(x.cid, m), foot = el('span', { class: 'small foot' }, clock(m.shown), me && m.unsent ? el('span', { class: 'hot unsent' }, m.unsent === 'out' ? ' · not sent: you had been taken out of the group' : ' · not sent: it had waited for ten days') : me && (last || n < 2) ? [' · waiting', ' · on 1 server', ' · sent'][n] : '', m.late ? ' · the sender\'s clock is wrong' : '', m.old ? ' · came after they were taken out' : '');
  const as = m.kind === 'text' ? JSON.stringify([me, !!run, x.group && !me && !run, person(m.from), whole.has(m.mid), !!m.unsent && !x.out, foot.textContent]) : null;
  return el('div', { class: 'm' + (me ? ' me' : '') + (run ? ' run' : ''), 'data-mid': m.mid, 'data-as': as, tabindex: whole.has(m.mid) ? '-1' : null }, x.group && !me && !run ? el('b', { class: 'small' }, person(m.from)) : el('span', { class: 'heard' }, (me ? 'You' : person(m.from)) + ': '), m.kind === 'file' ? fileView(x, m) : words(m), m.unsent && m.kind === 'text' && !x.out ? el('button', { class: 'q resend', onclick: () => { try { c.resend(x.cid, m.mid); draw(); } catch (e) { const o = $('#notsent'); if (o) o.textContent = e.message; } } }, 'Send it now') : null, foot);
}
const whole = new Set();
/** The text of a message: cut while it is long, in pieces when it changes often (texts.mjs says why). An address that reaches the end of a piece is no link: it may go on. */
function words(m) {
  const s = cleanText(m.body), t = whole.has(m.mid) ? null : beginning(s), l = pieces(t ?? s), kids = l.length < 2 ? linked(l[0], t !== null) : l.map((y, i) => el('div', { class: 'piece' }, linked(y, t !== null || i < l.length - 1)));
  return t === null ? kids : [...kids, ' … ', el('button', { class: 'q rest', type: 'button', onclick: () => { whole.add(m.mid); low = false; drawn = ''; draw(); $(`.m[data-mid="${CSS.escape(m.mid)}"]`)?.focus({ preventScroll: true }); } }, 'Show all')];
}
/** The list stays, and in it every bubble of text that says the same as before (data-as): what is made anew the browser lays out anew. What one has marked stays marked, too. */
function patch(old, list) {
  const had = new Map([...old.children].filter((y) => y.dataset.as).map((y) => [y.dataset.mid, y])), kids = [...list.childNodes].map((y) => { const h = y.dataset?.as && had.get(y.dataset.mid); return h && h.dataset.as === y.dataset.as ? h : y; }), stay = new Set(kids);
  for (const y of [...old.childNodes]) if (!stay.has(y)) y.remove(); let next = old.firstChild; for (const y of kids) if (y === next) next = next.nextSibling; else old.insertBefore(y, next);
}
const cleanText = (s) => s.replace(/[\u202a-\u202e\u2066-\u2069\u0000-\u0008\u000b-\u001f]/g, '');
const IMG = { 'image/png': 1, 'image/jpeg': 1, 'image/gif': 1, 'image/webp': 1 };
const blobs = new Map(), pics = new Map();
/** Files of other conversations are let go, the oldest first, when all of them are more than 40 MB: a phone closes a page that takes too much. They are fetched again when they are looked at. */
function spare(but) {
  let n = 0; for (const b of blobs.values()) n += b.size; const here = new Set([but, ...[...document.querySelectorAll('[data-mid]')].map((e) => e.dataset.mid)]);
  for (const [k, b] of blobs) { if (n <= 40e6) return; if (here.has(k)) continue; URL.revokeObjectURL(urls.get(k)); urls.delete(k); blobs.delete(k); pics.delete(k); n -= b.size; }
}
/** On an iPhone the share sheet saves a file or a photo where the person wants it. It opens only soon after a press: a file that took long to come needs one more. */
async function save(mid, name, out) {
  const b = blobs.get(mid); if (touch.matches && !android && navigator.canShare?.({ files: [b] })) { try { await navigator.share({ files: [b] }); } catch (e) { if (e.name === 'NotAllowedError') out.textContent = 'It is here now: press again to save it.'; else if (e.name !== 'AbortError') throw e; } return; }
  el('a', { href: urls.get(mid), download: name }).click(); if (android) out.textContent = 'It goes to the phone\'s downloads.';          // Android's share sheet lists apps, and has no place to save
}
/** A picture on the whole screen. A press on it shows it larger, there where one pressed; one more, and it is whole again. */
function big(mid, name, u) { const out = el('p', { class: 'small', role: 'status' }), b = el('button', { type: 'button', id: 'save' }, touch.matches && !android ? 'Save or share' : 'Save'); b.onclick = doing(b, out, () => save(mid, name, out)); 
  const i = el('img', { class: 'big', src: u, alt: name }), pane = el('div', { class: 'pane', tabindex: '0', role: 'button', 'aria-label': 'Nearer, or whole' }, i); let near = false;
  pane.onclick = (e) => {
    const r = i.getBoundingClientRect(), k = Math.min(r.width / i.naturalWidth, r.height / i.naturalHeight), w = i.naturalWidth * k, h = i.naturalHeight * k, x = (e.clientX - r.left - (r.width - w) / 2) / w, y = (e.clientY - r.top - (r.height - h) / 2) / h;
    near = !near; pane.classList.toggle('near', near); i.style.width = near ? Math.max(2.5 * w, Math.min(i.naturalWidth, 4 * w)) + 'px' : ''; if (near) { pane.scrollLeft = x * i.offsetWidth - pane.clientWidth / 2; pane.scrollTop = y * i.offsetHeight - pane.clientHeight / 2; }
  };
  pane.onkeydown = (e) => { if (e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault(); const r = pane.getBoundingClientRect(); pane.onclick({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }); };
  dialog(name, [pane, out], [b]); dlg.classList.add('view'); }
function fileView(x, m) {
  let f; try { f = JSON.parse(m.body); } catch { return 'A file that cannot be read'; } const name = cleanQuote(f.name || 'file', 120).replace(/[/\\]/g, '_'), out = el('span', { class: 'small', role: 'status' }), box = el('div', {});
  const get = async () => { let u = urls.get(m.mid); if (!u) { let b0; const b = await c.fetchFile(x.cid, m, (p) => { out.textContent = Math.round(p * 100) + ' %'; }); b0 = new File([b], name, { type: IMG[f.type] ? f.type : 'application/octet-stream' }); u = URL.createObjectURL(b0); urls.set(m.mid, u); blobs.set(m.mid, b0); spare(m.mid); } out.textContent = ''; return u; };
  const b = el('button', { class: 'q file' }, el('i', { class: 'type', 'aria-hidden': 'true' }, /\.([a-z0-9]{1,4})$/i.exec(name)?.[1] || 'file'), el('span', {}, name, el('span', { class: 'small' }, fsize(f.size)))); b.onclick = doing(b, out, async () => { await get(); await save(m.mid, name, out); }); box.append(b, out);
  // one and the same element at each drawing: built anew it would have no height for a moment, and the list would jump
  if (pics.has(m.mid)) { b.hidden = true; box.prepend(pics.get(m.mid)); } else if (IMG[f.type] && f.size < 8e6) get().then((u) => { const i = el('img', { class: 'pic', src: u, alt: name, tabindex: '0', role: 'button', onclick: () => big(m.mid, name, u), onkeydown: (e) => { if (e.key === 'Enter') big(m.mid, name, u); } }); i.onload = () => { b.hidden = true; pics.set(m.mid, i); if (low) bottom(); }; box.prepend(i); }).catch(() => { out.textContent = 'The picture has not come yet'; }); return box;
}
const fsize = (n) => (!n ? 'empty' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1000)) + ' kB');
/** Moving pictures would stop when drawn. */
const moves = async (f) => { const s = new TextDecoder('latin1').decode(await f.slice(0, 200_000).arrayBuffer()); return (s.startsWith('RIFF') && s.slice(12, 16) === 'VP8X' && !!(s.charCodeAt(20) & 2)) || (s.slice(1, 4) === 'PNG' && s.includes('acTL')) || s.slice(4, 12) === 'ftypavis'; };
/** A photo is drawn anew before it goes: smaller, and without what the camera wrote in it, such as the place. null: not a photo that this browser can draw.
 * The area is limited, not the longest side: a long picture of a screen must stay readable. */
/** Does a picture say where it was taken? What a camera writes (Exif) is a small TIFF file somewhere in it, whatever kind of picture it is; entry 0x8825 in its first list is the place. Some programs write it as text (XMP). */
export function placeIn(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.length); for (let i = 0; i + 14 < b.length; i++) {
    const le = b[i] === 0x49 && b[i + 1] === 0x49 && b[i + 2] === 0x2a && !b[i + 3]; if (!le && !(b[i] === 0x4d && b[i + 1] === 0x4d && !b[i + 2] && b[i + 3] === 0x2a)) { if (b[i] === 0x47 && b[i + 1] === 0x50 && b[i + 2] === 0x53 && /^GPSL(at|ong)itude/.test(String.fromCharCode(...b.subarray(i, i + 12)))) return true; continue; }
    const at = i + v.getUint32(i + 4, le); if (at + 2 > b.length) continue; const n = v.getUint16(at, le); for (let j = 0; j < n && at + 14 + 12 * j <= b.length; j++) if (v.getUint16(at + 2 + 12 * j, le) === 0x8825) return true;
  } return false;
}
async function photo(f) {
  if (!/^image\/(jpeg|png|webp|avif|hei[cf])$/.test(f.type) || await moves(f).catch(() => false)) return null; const u = URL.createObjectURL(f);
  try {
    const i = new Image(); i.src = u; await i.decode(); const w = i.naturalWidth, h = i.naturalHeight, k = Math.min(1, Math.sqrt((Math.max(w / h, h / w) > 3 ? 8e6 : 4e6) / (w * h)), 16_000 / Math.max(w, h)), a = el('canvas'); a.width = Math.max(1, Math.round(w * k)); a.height = Math.max(1, Math.round(h * k));
    const x = a.getContext('2d'), out = (type) => new Promise((y) => a.toBlob(y, type, 0.85)); x.drawImage(i, 0, 0, a.width, a.height); let b = f.type === 'image/png' ? await out('image/png') : null;
    if (!b || b.size > 1.5e6) { x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, a.width, a.height); b = await out('image/jpeg'); } a.width = a.height = 0;
    return b && Object.assign(new File([b], (f.name || 'photo').replace(/\.[^.]*$/, '') + (b.type === 'image/png' ? '.png' : '.jpg'), { type: b.type }), { less: k < 1 || b.type !== f.type, place: await f.arrayBuffer().then((x) => placeIn(new Uint8Array(x)), () => true) });
  } catch { return null; } finally { URL.revokeObjectURL(u); }
}
function attach(cid) { const i = $('#file'); i.value = ''; i.onchange = () => { if (i.files.length) offer(cid, [...i.files]); }; i.click(); }
/** A file may be dropped anywhere in the window. It goes to the conversation that is open, and is shown before it is sent. Where nothing can take it, it is let go: the browser would open the file, and leave the app.
 *  A picture that is dragged out of a conversation is called a file too: that one is ours (dragOwn). */
let dragOwn = null, dropT = 0; const dropFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files'), dropTo = () => at && !dragOwn?.isConnected && !dlg.open && !sureWin && $('#attach'), dropMark = (on) => { clearTimeout(dropT); $('#talk')?.classList.toggle('drop', !!on); if (on) dropT = setTimeout(dropMark, 700, false); };          // dragover comes again and again as long as it is held there
addEventListener('dragstart', (e) => { dragOwn = e.target; }); for (const k of ['dragend', 'pointermove']) addEventListener(k, () => { dragOwn = null; }, { passive: true });          // (dragend does not come when the list was drawn anew meanwhile; the pointer moves only when nothing is dragged)
for (const k of ['dragenter', 'dragover']) addEventListener(k, (e) => { if (!dropFiles(e)) return; e.preventDefault(); const t = dropTo(); e.dataTransfer.dropEffect = t ? 'copy' : 'none'; dropMark(t); });
addEventListener('drop', (e) => {
  if (!dropFiles(e)) return; e.preventDefault(); dropMark(false); if (!dropTo()) return; const l = [...e.dataTransfer.items].filter((i) => i.kind === 'file'), dirs = l.filter((i) => i.webkitGetAsEntry?.()?.isDirectory), f = l.filter((i) => !dirs.includes(i)).map((i) => i.getAsFile()).filter(Boolean);
  if (dirs.length || !f.length) return dialog('Not a file', [el('p', {}, 'A folder cannot be sent. Send the files in it, or a zip.')]); offer(at, f);
});
/** What was chosen is shown before it goes; what did not go can be tried again. */
async function offer(cid, files) {
  const to = c.list().find((x) => x.cid === cid); if (!to) return; const out = el('p', { class: 'hot', role: 'alert' }), prog = el('p', { id: 'prog', role: 'status' }, 'A moment …'), b = el('button', { id: 'sendfile', type: 'button' }, 'Send'), box = el('div', { class: 'offer', tabindex: -1 }), raw = el('input', { type: 'checkbox', id: 'raw' }); let gone = false; b.disabled = true;
  dialog(`To ${title(to)}`, [box, prog, out], [b], () => { gone = true; for (const p of l) if (p.url) URL.revokeObjectURL(p.url); }, 'Cancel'); box.focus();          // not on Cancel: Enter in the first moment would close it
  const l = files.map((f) => ({ f })); for (const p of l) { p.small = await photo(p.f); if (gone) return; if (p.small) p.url = URL.createObjectURL(p.small); box.append(p.url ? el('img', { class: 'pic', src: p.url, alt: cleanQuote(p.f.name, 80) }) : el('p', {}, `${cleanQuote(p.f.name || 'file', 80)} (${fsize(p.f.size)})`, !p.small && /^(image|video)\/|\.(hei[cf]|avif|tiff?|dng|mov|mp4|m4v|3gp)$/i.test(p.f.type + ' ' + p.f.name) ? el('span', { class: 'hot', role: 'note' }, ' It goes as it is, with all that the camera wrote in it: it may say where it was taken.') : null)); }
  prog.textContent = ''; b.disabled = false; b.focus(); const place = l.some((p) => p.small?.place); if (place || l.some((p) => p.small?.less)) box.after(el('label', { class: 'c' }, raw, place ? 'Send the original (it says where the picture was taken)' : 'Send the original (larger, with what the camera wrote in it)'));
  b.onclick = doing(b, out, async () => { const left = () => l.filter((p) => !p.done); b.textContent = 'Send'; b.previousSibling.textContent = 'Close';          // from here on it goes, also when the window is shut: no longer 'Cancel'
    sends++; try { for (const p of left()) { const f = raw.checked || !p.small ? p.f : p.small, n = l.length > 1 ? `${l.indexOf(p) + 1} of ${l.length}: ` : ''; raw.disabled = true; prog.textContent = n + '0 %'; await c.sendFile(cid, f.name || 'file', f.type, new Uint8Array(await f.arrayBuffer()), (q) => { prog.textContent = n + Math.round(q * 100) + ' %'; }); p.done = true; } } catch (e) { prog.textContent = ''; b.textContent = 'Try again'; if (gone) c?.alarm(`Not sent: ${l.filter((p) => !p.done).map((p) => cleanQuote(p.f.name || 'file', 80)).join(', ')}. ${e.message}`); throw new Error('It did not work: ' + e.message); } finally { sends--; low = true; draw(); } if (!gone) dlg.close(); });          // closed meanwhile: it goes on, and what is open by now is another window
}

// ---------- dialogs ----------
/** Behind the ring: the whole name, which version this is, who made it, and the notices of what others have made. Those stand last in the page, after </html> (build.mjs), and are read from there. The mark is the beginning of the sum of the script: two who see the same have the same program. */
const VERSION = '__VERSION__', out2 = (href, text) => el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
function ringPage() {
  const notes = [...document.childNodes].find((n) => n.nodeType === 8 && n.data.includes('Their notices:'))?.data.trim().replace(/(?<=[^\n]{60})\n(?=\S)|\n(?=[a-z(])/g, ' ');          // the lines were broken for eighty letters: here they run on
  dialog(NAME, [el('p', { id: 'version' }, `Version ${VERSION}, build ${[...atob(MARK.slice(0, 8)).slice(0, 4)].map((x) => x.charCodeAt(0).toString(16).padStart(2, '0')).join('')}`), el('p', {}, COPYRIGHT), el('p', {}, 'Design and architecture: Frans Lundberg', el('br'), 'Code: Arti Berg and Erik Lind'), el('p', {}, 'Arti and Erik are consultants, and they are AI.', el('br'), 'Hire them at ', out2('https://arti.se', 'arti.se')), SOURCE && el('p', {}, LICENCE + ' ', out2(SOURCE, 'Source code')), notes && el('details', { id: 'notices' }, el('summary', {}, 'Licences of what others have made'), el('p', { class: 'small notices', tabindex: 0 }, notes))]);
}
/** first: a step of its own on the whole screen, right after the identity was made. A code works for an hour, and only three are sent in an hour: who comes back types the one that is in the mail already. */
async function confirmDialog(first) {
  const name = c.me.name, id = M.code(c.me.iid), had = await store.get('asked').catch(() => null), fresh = had?.id === id && Date.now() - had.t < 55 * 60_000; if (!c?.me) return;
  const i = el('input', { id: 'mailcode', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 11, 'aria-describedby': 'codeout' }), out = el('p', { class: 'hot', role: 'alert', id: 'codeout' }), say = el('p', { role: 'status' }), b = el('button', { type: 'submit', id: 'mailok' }, 'Confirm'), again = el('button', { class: 'q', type: 'button', id: 'mailagain' }, 'Send a new code'), JUNK = ' Not there? Look among the junk mail too.';
  const fm = el('form', {}, say, el('label', {}, 'The 8 digits', i), out, el('div', { class: 'row yn' }, again, b)), send = async () => {
    say.textContent = 'A moment …'; await store.set('asked', { id, t: Date.now() }).catch(() => {}); let r; try { r = await c.claim(); } catch (e) { if (e.code !== 'net') store.set('asked', fresh ? had : null).catch(() => {}); say.textContent = e.code === 'net' ? 'It is not certain that a code was sent. If none comes in a minute, ask for a new one.' : 'No code was sent.'; throw e; }
    say.textContent = `We have sent a code to ${name}.` + (r.demo ? ` (A trial address: the code is ${r.demo}.)` : JUNK); i.focus(); };
  const WHY = { code: 'That is not the code. Is it from the newest mail?', old: 'The code is too old, or was tried too often. Ask for a new one.' };
  fm.onsubmit = doing(b, out, async () => { if (wrong) wrong.disabled = true; try { await c.confirm(i.value); } catch (e) { if (wrong) wrong.disabled = false; if (e.code === 'net' || e.code === 'old') await c?.listed(); if (c?.dir !== 'yes') { i.setAttribute('aria-invalid', 'true'); i.select(); throw WHY[e.code] ? new Error(WHY[e.code]) : e; } } store.set('asked', null).catch(() => {}); if (fm.isConnected) dlg.close(); draw(); const f = document.activeElement; if (!touch.matches && (!f || f === document.body || !dlg.open && dlg.contains(f))) $('#plus1')?.focus(); }); /* (Safari's engine says for a moment that the button in the closed dialog has it) */ again.onclick = doing(again, out, send);
  // nobody has this address yet, and nothing has been written: the identity can be thrown away for one with the right address
  const wrong = c.dir !== 'other' && !c.list().length && c.devices().length < 2 ? el('button', { class: 't', type: 'button', id: 'wrongmail', onclick: async () => { const was = c, k = M.readCard(c.cardBytes); wrong.disabled = b.disabled = true; await was.listed(); if (c !== was) return;
    if (was.dir !== 'no' || was.list().length || was.devices().length > 1) { b.disabled = false; out.textContent = was.dir === 'yes' ? 'This address is confirmed already.' : was.dir === 'no' ? 'This identity is in use already, so it is not erased.' : 'No answer just now. Try again in a moment.'; wrong.disabled = !!was.dir; return; } opening++; await bellOff().catch(() => {}); c = null; await was.erase().catch(() => {}); await store.clear(); dlg.close(); create({ name: k.name, display: k.display }); } }, 'Wrong address? Change it') : null;
  dialog(first ? 'Look in your mail' : 'Is the address yours?', [fm, wrong]); if (first) { dlg.classList.add('whole'); const e = dlg.querySelector('.end'), x = e.querySelector('button'); x.textContent = 'Confirm later'; x.className = 't'; x.id = 'maillater'; e.className = 'alt'; if (wrong) e.prepend(wrong); }
  if (fresh) { say.textContent = `Type the code that we sent to ${name} at ${clock(had.t)}.${JUNK}`; i.focus(); } else doing(again, out, send)();
}
function plus() {
  const n = field('Email address', { inputmode: 'email', id: 'who', required: true }), card = el('textarea', { rows: 3, id: 'theircard' }), pick = el('button', { class: 'q', type: 'button', id: 'cardpick', onclick: () => { const i = $('#file'); i.value = ''; i.onchange = async () => { const f = i.files[0]; if (!f) return; if (f.size > 100_000) { out.textContent = 'This is not a contact card'; return; } card.value = await f.text(); card.oninput(); b.focus(); }; i.click(); } }, 'Choose the file'), out = el('p', { class: 'hot', role: 'alert' }), b = el('button', { type: 'submit', id: 'find', form: 'fnew' }, 'Look up');
  const f = el('form', { id: 'fnew' }, n.l, el('details', { id: 'bycard' }, el('summary', {}, 'I have their contact card'), el('label', {}, 'Paste the card', card), pick), out); n.i.required = false;
  let twin = false; n.i.oninput = card.oninput = () => { twin = false; b.textContent = 'Look up'; };
  f.onsubmit = doing(b, out, async () => { try { await find(); } catch (e) { if (e.code === 'twin') { twin = true; b.textContent = 'I have asked them: go on with the new key'; } throw e; } });
  const find = async () => { if (!card.value.trim() && !n.i.value.trim()) throw new Error('Type an email address.'); const byCard = card.value.trim(), r = byCard ? { card: M.cardFromText(byCard) } : await c.lookup(n.i.value).catch((e) => { throw e.code === 'none' ? new Error(`${cleanName(n.i.value.trim())} is not here yet, or has not confirmed the address. Is it spelled right? In this trial only invited addresses can join.`) : e; }), id = c.addContact(r.card, byCard ? 'card' : 'lookup', twin); const have = c.list().find((x) => !x.group && x.others[0] === id && !x.out); at = have ? have.cid : c.newConv([id]); drawn = ''; dlg.close(); draw(); $('#text')?.focus(); };
  const ks = c.contacts().filter((k) => !c.isShut(k.iid)), g = field('Name of the group, as all of you see it', { id: 'gname', maxlength: 60, autocapitalize: 'sentences' }), gout = el('p', { class: 'hot', role: 'alert' }), gb = el('button', { type: 'submit', id: 'gmake', form: 'fgroup', hidden: true }, 'Start the group'), boxes = ks.map((k) => el('label', { class: 'c' }, el('input', { type: 'checkbox', value: k.iid }), called(k) + ' (' + cleanName(k.name) + ')' + notYet(k.iid))), gf = el('form', { id: 'fgroup' }, g.l, ...boxes, ks.some((k) => !c.knowsMe(k.iid)) ? el('p', { class: 'small' }, UNSEEN) : null, gout), gd = ks.length ? el('details', { id: 'bygroup' }, el('summary', {}, 'Start a group'), gf) : null;
  gf.onsubmit = doing(gb, gout, async () => { const l = [...gf.querySelectorAll('input:checked')].map((i) => i.value); if (!l.length || !g.i.value.trim()) throw new Error('A group needs a name and at least one person'); at = c.newConv(l, g.i.value.trim()); drawn = ''; dlg.close(); draw(); });
  dialog('New chat', [f, gd], [b, gb]); n.i.focus(); if (gd) gd.ontoggle = () => { gb.hidden = !gd.open; b.hidden = gd.open; };          // one main button at a time
}
const shunned = () => { const l = c.shut().filter((i) => c.cardOf(i)); return l.length ? [el('h2', {}, 'Blocked'), el('div', { id: 'blocked' }, ...l.map((i) => { const k = c.cardOf(i), d = el('div', { class: 'dev' }, el('span', { class: 'grow' }, called(k), el('span', { class: 'small' }, ' ', ...(called(k) === k.name ? ['since '] : [...addr(k.name), ' · since ']), new Date(c.S.self['block/' + i].t).toLocaleDateString([], { day: 'numeric', month: 'short' }))), el('button', { class: 'q', type: 'button', onclick: () => { c.shun(i, false); d.remove(); if (!$('#blocked').children.length) $('#blocked').append(el('p', { class: 'small' }, 'Nobody.')); drawn = ''; draw(); } }, 'Unblock')); return d; }))] : []; };
/** First a question that says what it means. */
function blockIt(iid, group) {
  const k = c.cardOf(iid), box = el('div', { class: 'block' }), b = el('button', { class: 'q', type: 'button', id: 'block' }, group ? iso(called(k)) : 'Block'); box.append(b);
  b.onclick = () => sure(`Block ${iso(called(k))}?`, `${group ? `Your chats with ${iso(called(k))} alone go out of your list, and what they begin from now on does not come.` : `You will see nothing more from ${iso(called(k))}, and this chat goes out of your list.`} They are not told. Groups that they have begun, and where you have never written, go too; in the others you still see each other${group ? ', also here if you stay' : ''}. You can let them in again: press Me.`, 'Block', () => { c.shun(iid, true); dlg.close(); if (!group || !c.list().some((y) => y.cid === at && !y.declined)) at = null; drawn = ''; draw(); });
  return box;
}
/** In a group: first who. */
function blockOne(l) {
  if (!l.length) return null; const box = el('div', { id: 'blockone' }), b = el('button', { class: 'q', type: 'button' }, 'Block somebody'); box.append(b);
  b.onclick = () => { box.replaceChildren(el('p', { class: 'small', role: 'status' }, 'Whom?'), ...l.sort((a, z) => byName(person(a), person(z))).map((i) => blockIt(i, true))); box.querySelector('button').focus(); }; return box;
}
function about(cid) {
  live = null;
  const x = c.list().find((y) => y.cid === cid); if (x.group) return members(x); const k = c.cardOf(x.others[0]), v = c.contacts().find((y) => y.iid === x.others[0]), out = el('p', { role: 'status' }), b = el('button', { id: 'chkstart' }, 'Show 4 digits');
  b.onclick = doing(b, out, async () => { const d = c.checkStart(cid); b.hidden = true; out.replaceChildren(el('span', { class: 'digits', id: 'chkd', style: null }, d), el('br'), `Tell ${iso(called(k))} these digits by phone or face to face, not in this chat. They type them in the app, now or later today.`); long.hidden = true; live = () => { const s = c.checkSays(cid); if (!s) return; live = null; out.replaceChildren(s === 'yes' ? `Verified: nobody is between you and ${iso(called(k))}.` : el('span', { class: 'hot' }, FAILED)); if (s === 'no') { b.hidden = false; b.textContent = 'Show new digits'; long.hidden = false; } }; });
  const wait = c.selfKeys('check/').map((y) => c.S.self[y].v).filter((y) => y.cid === cid && !y.done && Date.now() - y.at > 600_000).sort((p, q) => q.at - p.at)[0]; if (wait) out.append(`The check from ${time(wait.at)} was not finished. If you both did your part, somebody may be in between.`);
  const cb = el('button', { class: 'q', onclick: () => { c.setSelf('contact/' + x.others[0], { how: 'code', at: Date.now() }); dlg.close(); draw(); } }, 'All 60 digits are the same');
  const long = el('div', { id: 'long' }, el('p', { class: 'small' }, 'Or ask them to read their identity code to you, by phone or face to face. It must be this one:'), el('p', { class: 'code' }, M.code(k.iid)), el('p', { class: 'small' }, 'And this is yours, for them to check:'), el('p', { class: 'code' }, M.code(c.me.iid)), cb);
  dialog(iso(called(k)), [el('p', {}, nm(k.name)), el('p', { class: 'small' }, v?.how === 'lookup' ? 'The app has checked, with a code by mail, that the address is theirs.' : HOW[v?.how || 'group'].replace(/^./, (x) => x.toUpperCase()) + '.'), el('details', wait ? { open: true } : {}, el('summary', { class: 'small', id: 'advabout' }, 'Advanced: verify without trusting any server'), el('p', { class: 'small' }, 'A quick check that nobody is in between: call them, and compare 4 digits.'), b, out, long), el('p', { class: 'small ten' }, TEN), blockIt(x.others[0])]);
}
let live = null;          // the window that shows my 4 digits: called at each drawing, so that it says how the check went
/** An address may be broken at its @, and anywhere if that is not enough: it is never cut, for it says who it is. */
const addr = (n) => { const [a, ...b] = cleanName(n).split('@'); return b.length ? [a, el('wbr'), '@' + b.join('@')] : [a]; };
/** Somebody who has not accepted me does not see a group of mine before they have. Whether they have is not known, only if they have written: said where I choose. */
const notYet = (i) => (c.knowsMe(i) ? '' : ' · has not written to you yet'), UNSEEN = 'Somebody who does not have you as a contact sees the group when they have accepted a message from you.';
const MANY = 12, byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
/** Me first, then by name. With more than MANY names there is a field to search in. */
function members(x) {
  const outB = (name, f) => { const b = el('button', { class: 'q', onclick: () => sure(`Take out ${name}?`, 'They get nothing of what is written here from now on. You can take them in again.', 'Take out', f) }, 'Take out'); return b; };
  const mineIs = x.creator === c.outer.iid, out = el('p', { class: 'hot', role: 'alert' }), set = (l) => async () => { try { await c.setMembers(x.cid, l, undefined, x.members); dlg.close(); draw(); } catch (e) { out.textContent = e.message; out.scrollIntoView({ block: 'nearest' }); } };
  const line = (names, ...kids) => { const d = el('div', { class: 'dev' }, ...kids); d.dataset.find = names.join(' ').toLocaleLowerCase(); return d; }, other = (i) => i !== c.outer.iid;
  const rows = [...x.members].sort((a, b) => other(a) - other(b) || byName(person(a), person(b))).map((i) => { const k = c.cardOf(i); return line([person(i), k?.name || ''], el('span', { class: 'grow' }, person(i) + (i === c.outer.iid ? ' (you)' : ''), el('span', { class: 'small' }, ' ', ...addr(k?.name || ''), i === x.creator ? ' · started the group' : ''), x.twins.includes(i) ? el('span', { class: 'small hot' }, ` Not the key of the ${iso(called(known(i)))} you know`) : null), mineIs && i !== c.outer.iid ? outB(iso(person(i)), set(x.members.filter((y) => y !== i))) : null); }), more = (mineIs ? c.contacts().filter((k) => !x.members.includes(k.iid) && !c.isShut(k.iid)) : []).sort((a, b) => byName(a.display, b.display)).map((k) => line([called(k), k.name], el('span', { class: 'grow small' }, called(k), called(k) === k.name ? null : el('span', { class: 'small' }, ' ', ...addr(k.name)), notYet(k.iid)), el('button', { class: 'q', onclick: set([...x.members, k.iid]) }, 'Add')));
  const all = [...rows, ...more], none = el('p', { class: 'small', id: 'mnone', role: 'status' }), f = all.length > MANY ? el('input', { id: 'mfind', type: 'search', placeholder: 'Search', 'aria-label': 'Search among the members', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' }) : null;
  if (f) f.oninput = () => { const w = f.value.toLocaleLowerCase().split(/\s+/).filter(Boolean); let n = 0; for (const d of all) n += !(d.hidden = !w.every((y) => d.dataset.find.includes(y))); none.textContent = n ? '' : 'Nobody here by that name.'; };
  dialog(title(x), [f, ...all, none, el('p', { class: 'small' }, mineIs ? 'New members do not see what was written before they came.' : `Only ${nm(person(x.creator))} can add or take out people.`), el('p', { class: 'small ten' }, TEN), out, mineIs ? null : el('button', { class: 'q', onclick: () => { c.send(x.cid, 'leave', ''); dlg.close(); } }, 'Leave the group'), blockOne(x.members.filter((i) => other(i) && !c.isShut(i)))].filter(Boolean)); const h = $('#dt'); h.tabIndex = -1; h.focus({ preventScroll: true }); dlg.scrollTop = 0;          // else it opens at the first thing that can be pressed: for a member that is Leave, at the end
}
function mine() {
  const k = M.readCard(c.cardBytes), out = el('p', { class: 'hot', role: 'alert' }), bout = el('p', { class: 'hot', role: 'alert' }), live = c.devices().filter(real).length;
  const what = (d) => d.unknown && !d.blocked ? 'added ' + time(d.added) + ', and none of your devices has said so' : d.blocked ? (d.done < d.of ? `blocked on ${d.done} of ${d.of} servers` : 'blocked') : [d.added && (d.paper ? 'made ' : 'added ') + time(d.added), d.mine ? 'in use now' : d.paper ? (d.used ? 'used ' + time(d.seen) : !real(d) && 'not saved: make a new one') : !real(d) ? (d.seen ? 'not ready at your servers now' : 'has not opened yet') : d.seen && 'last connected ' + time(d.seen)].filter(Boolean).join(' · ');
  const rows = () => c.devices().sort((a, b) => a.blocked - b.blocked).map((d) => { let b = !d.mine && !d.blocked ? el('button', { class: 'q' }, 'Block') : null; if (b) b.onclick = () => blockSure(`“${q(d.label)}”${d.paper && d.added ? ', made ' + time(d.added) : ''}`, d.paper, doing(b, out, async () => { await c.block(d.id); if (list.isConnected) mine(); })); else if (d.mine) b = el('button', { class: 'q', id: 'mydevch', 'aria-label': 'Rename this device', onclick: () => { nameIt.hidden = false; dF.i.focus(); dF.i.select(); } }, 'Rename'); return el('div', { class: 'dev' }, el('span', { class: 'grow' }, cleanName(d.label) + (d.mine ? ' (this one)' : ''), el('span', { class: 'small' + (d.blocked && d.done < d.of ? ' hot' : '') }, ' ' + what(d))), b); }), list = el('div', { id: 'devs' }, rows());
  const nameF = field('Your name, as others see it', { id: 'mydisplay', value: k.display, maxlength: 64 }), sF = field('Home servers', { id: 'myservers', value: k.servers.join(' ') }), sb = el('button', { class: 'q' }, 'Save'); sb.onclick = doing(sb, out, async () => { await c.setMine({ display: nameF.i.value, servers: servers(sF.i.value) }); if (sb.isConnected) mine(); });
  const db = el('button', { class: 'q', id: 'mydevok' }, 'Save the name'), dF = field('This device is called', { id: 'mydev', value: c.outer.label, maxlength: 60, autocapitalize: 'sentences' }), nameIt = el('div', { class: 'nameit', hidden: true }, dF.l, db); db.onclick = doing(db, out, async () => { await c.nameDev(dF.i.value); if (db.isConnected) mine(); });
  const pc = field(c.pass ? 'New passcode (empty: none)' : 'Passcode for this device', { type: 'password', id: 'newpass', autocomplete: 'new-password' }), pb = el('button', { class: 'q' }, 'Set the passcode'), pn = el('p', { class: 'small', role: 'status', id: 'passnote' }); pb.onclick = doing(pb, out, async () => { pn.textContent = ''; await c.setPasscode(pc.i.value); pc.i.value = ''; pb.textContent = 'Set'; await Promise.race([c.tell(), new Promise((r) => setTimeout(r, 6000))]); if (c.untold().length) { pn.textContent = 'It is set on this device. One of your servers has not heard of it yet: until it has, a copy of this device from before still opens there.'; pn.scrollIntoView({ block: 'nearest' }); } });
  const bell = el('button', { class: 'q', id: 'bellset', type: 'button' }, ringing() ? 'Turn off' : 'Turn on'), bells = el('div', { class: 'dev' }, el('span', { class: 'grow' }, 'Notifications on this device', el('span', { class: 'small' }, ringing() ? ' on' : ' off')), bell);
  bell.onclick = doing(bell, bout, async () => { if (ringing()) await bellOff(); else await bellOn(); if (bell.isConnected) mine(); draw(); }); if (!canRing) bell.replaceWith(el('span', { class: 'small' }, iPhone && !onHome() ? 'only from the home screen' : 'not possible in this browser'));
  const asks = c.asksOn(), reqs = el('div', { class: 'dev' }, el('span', { class: 'grow' }, 'Requests from people I do not know', el('span', { class: 'small' }, asks ? ' on' : ' off')), el('button', { class: 'q', id: 'reqset', type: 'button', onclick: () => { c.setAsks(!asks); mine(); $('#reqset')?.focus(); } }, asks ? 'Turn off' : 'Turn on'));
  dialog('Me', [el('div', { class: 'self' }, face({ cid: '', others: [c.outer.iid] }), el('div', { class: 'grow' }, el('b', {}, nm(k.display)), el('span', { class: 'small' }, k.name))), c.oldPapers().length ? el('p', { class: 'hot' }, 'Your paper device does not work at both of your servers any more. Make a new one; the old one is then blocked.') : null, c.devs && live < 2 ? el('p', { class: 'need' }, 'You have only this device. If you lose it, your identity and your chats are gone. Add another one, or a paper device.') : null, el('h2', {}, 'My devices'), list, nameIt, el('div', { class: 'row yn' }, el('button', { class: 'q', id: 'mkpaper', onclick: () => paperDialog() }, 'Make a paper device'), el('button', { id: 'adddev', onclick: addDevice }, 'Add a device')), ...shunned(), el('h2', {}, 'Notifications'), bells, bout, el('div', { class: 'row' }, putButton()), el('h2', {}, 'Who can write to me'), reqs, el('p', { class: 'small' }, asks ? 'They can ask. You see what they have written when you accept. Only your contacts can add you to a group.' : 'Only your contacts can write to you. Nobody is told that you have turned requests off. Those who have asked already are still in your list.'), el('h2', {}, 'My contact card'), el('div', { class: 'dev' }, el('span', { class: 'grow small' }, 'For somebody who cannot find you by your address'), el('button', { class: 'q', type: 'button', id: 'mycard', onclick: giveCard }, 'Share')), out, el('details', {}, el('summary', { class: 'small' }, 'Advanced'), nameF.l, sF.l, sb, pc.l, pb, pn, el('p', { class: 'small' }, 'My identity code:'), el('p', { class: 'code' }, M.code(c.me.iid)))].filter(Boolean));
  Promise.allSettled(c.outer.servers.map((u) => c.askDevs(u))).then(() => { if (list.isConnected && !list.contains(document.activeElement) && c?.me) list.replaceChildren(...rows()); });          // what the servers know now: which one was used last
}
/** Where to go on the new device: a square for its camera, and the same in words. The address of the page and my name are in the square; the digits are not. */
function where() {
  const web = location.protocol === 'https:' || location.hostname === '127.0.0.1', here = location.origin + location.pathname; let pic = null;
  if (web) try { const m = qr(here + '#add=' + encodeURIComponent(c.me.name)), n = m.length; pic = sign(m.map((r, y) => r.map((x, i) => (x ? `M${i} ${y}h1v1h-1z` : '')).join('')).join('')); pic.setAttribute('viewBox', `-4 -4 ${n + 8} ${n + 8}`); pic.setAttribute('class', 'square'); pic.setAttribute('id', 'square'); } catch { /* too long: the words are enough */ }
  return pic ? [el('p', {}, touch.matches ? 'Open ' + NAME + ' on the new device. On a phone: point its camera at this square.' : 'On your phone: point the camera at this square, and open the link.'), pic, el('p', {}, 'On a computer: open ', el('b', { class: 'web' }, here.replace(/^https?:\/\//, '')), ' and choose "Add this device to my identity".')] : [el('p', {}, 'Open ' + NAME + ' on the new device and choose "Add this device to my identity".')];
}
function addDevice() {
  const box = el('div', {}, el('p', { role: 'status' }, 'A moment …')); dialog('Add a device', [box], [], () => c?.stopLink());
  const ask = (label) => new Promise((ok) => { box.replaceChildren(el('p', {}, `Add "${cleanName(label)}" as a device of yours? It will see all your conversations and can block your other devices.`), el('div', { class: 'row yn' }, el('button', { class: 'q', onclick: () => ok(false) }, 'No'), el('button', { id: 'devyes', onclick: () => ok(true) }, 'Add this device'))); });
  (async () => { const { digits, done } = await c.linkStart(ask), warn = el('p', { class: 'hot', role: 'alert', id: 'devwarn' }); c.onwrong = (t) => { if (!warn.isConnected) return false; warn.textContent = t; return true; };
    box.replaceChildren(...where(), el('p', {}, 'Then type these digits there:'), el('p', { class: 'digits', id: 'devdigits' }, digits.slice(0, 4) + ' ' + digits.slice(4)), warn, el('p', { class: 'small' }, 'Give them to nobody else. They work for 10 minutes, while this window is open.')); const n = await done, dev = c?.newDev, id = () => c?.devices().find((d) => d.id === dev), open = box.isConnected; box.replaceChildren(el('p', { role: 'status' }, `Waiting for ${cleanName(n)} to open …`));
    for (let i = 0; i < 18 && open && c?.me && !ready(id()); i++) { await new Promise((y) => setTimeout(y, i < 5 ? 500 : 2000)); for (const u of c?.outer?.servers || []) await c.askDevs(u).catch(() => {}); } if (!c?.me) return; draw(); if (!ready(id())) throw new Error(`${cleanName(n)} did not finish. Block it under Me, and try again.`);
    box.replaceChildren(el('p', { class: 'good', role: 'status' }, `${cleanName(n)} is added. If you lose one of your devices, you still have the other.`)); })().catch((e) => { box.replaceChildren(el('p', { class: 'hot', role: 'alert' }, cleanQuote(e.message, 300))); });
}
function paperDialog() {
  const out = el('p', { class: 'hot', role: 'alert' }), b = el('button', { id: 'dopaper' }, 'Make a paper device');
  b.onclick = doing(b, out, async () => { sends++; let l; try { l = await c.makePaper(); } finally { sends--; } const id = c.newPaper; if (dlg.open && !document.contains(b)) { sends++; dlg.addEventListener('close', () => { sends--; paperLine(l, id); }, { once: true }); } else paperLine(l, id); });          // it is made now, so it is shown, also to who closed the window meanwhile
  dialog('Paper device', [el('p', {}, 'One line of text that you copy and keep where you keep important things. You use it when all your devices are gone. It brings back your identity, your contacts and the messages still on the servers.'), out, b]);
}
/** The line itself. Who leaves without saying that it is kept is asked once. */
function paperLine(l, id, again) {
  let kept = false; const cp = el('button', { class: 'q', onclick: async () => { try { await navigator.clipboard.writeText(l); cp.textContent = 'Copied'; } catch { /* they can select it */ } } }, 'Copy');
  dialog(again ? 'Have you saved the line?' : 'Paper device', [again ? el('p', { class: 'hot', role: 'alert' }, 'It is not shown again. Without it, or another device, nobody can bring back who you are here.') : null, el('p', { class: 'code', id: 'papertext' }, l), cp,
    el('p', { class: 'small' }, `Copy it now, and keep it in a password manager or a safe document. Not only on this ${touch.matches ? 'phone' : 'computer'}: you need the line when this one is gone. Paper works too, but you do not have to print it or write it by hand. It is shown only now. Whoever has this line has your identity: if it goes astray, block it under Me.`)],
  [el('button', { type: 'button', id: 'kept', onclick: () => { kept = true; c?.keepPaper(id); dlg.close(); draw(); } }, 'I have saved it')], () => { if (!kept && !again) paperLine(l, id, true); });
}

// ---------- begin ----------
document.addEventListener('visibilitychange', () => { look(); if (c?.me && document.visibilityState === 'visible') { wake(); draw(); } });
addEventListener('pagehide', () => { if (c && !c.opens) { keep(); c.save().catch(() => {}); } });          // (while it opens it has not read everything in yet)
/** The keys are whole only when a server has added its half, so without a network the app cannot open. It says so and goes on asking. */
const NOBODY = 'No answer from your servers. The app opens by itself as soon as one of them answers.';
// the old page stays on the screen until the new one is there, seconds without a network: nobody must write in it. (A question is taken away without its 'close': that would go a step back in the history, and the loading would be broken off)
const again = () => { opening++; if (c) { c.onchange = () => {}; c.stop(); } dlg.remove(); if (sureWin) { sureWin.onclose = null; sureWin.remove(); sureWin = null; } page(el('p', { class: 'empty', role: 'status' }, 'A moment …')); location.reload(); };
/** An open page never becomes a new one by itself. It asks its server which page it hands out now (HEAD, no name in it), when it is shown and each half hour, and says so if it is another. It loads only when the person says so: what is half written is stored first, and a file on its way is waited for. */
const MARK = [...(document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content || '').matchAll(/'sha256-([\w+/=]+)'/g)].map((m) => m[1]).join(' '); let newPage = false, newAsked = 0, newLater = 0, newLoad = '';
async function lookNewer() {
  if (Date.now() - newAsked < 60_000) return; newAsked = Date.now();
  try { const r = await fetch('/chat.html', { method: 'HEAD', cache: 'no-store', credentials: 'omit' }), m = r.ok && r.headers.get('x-page'); if (!m || (m !== MARK) === newPage) return; newPage = m !== MARK; draw(); } catch { /* no network: asked again */ }
}
setInterval(lookNewer, 30 * 60_000); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') lookNewer(); }); setTimeout(lookNewer, 5000);
async function loadNewer() {
  if (newLoad === 'wait') return; newLoad = 'wait'; draw(); while (sends || $('#papertext')) await new Promise((r) => setTimeout(r, 300));
  try { keep(); await c.save(); } catch { newLoad = 'no'; return draw(); } again();
}
const newerBar = () => el('div', { class: 'bar', role: 'status', id: 'newer' }, el('p', { class: 'small' }, newLoad === 'wait' ? 'The new version is loaded when what you are sending is on its way.' : newLoad === 'no' ? 'What you have written could not be stored, so nothing was loaded. Try again.' : 'There is a new version of the app.'), ...(newLoad === 'wait' ? [] : [el('button', { class: 'q', id: 'notnow', onclick: () => { newLater = Date.now() + 4 * 3600_000; draw(); } }, 'Later'), el('button', { class: 'q', id: 'loadnew', onclick: loadNewer }, 'Load it')]));
let opening = 0;          // counts the attempts: one that somebody has ended must not draw any more
async function begin() {
  const me = ++opening;
  let s; try { s = await store.get('outer') && await make().stored(); } catch (e) { return page(el('p', { class: 'empty' }, 'This browser does not let the app store anything: ' + e.message)); }
  if (!s) return start(); if (s.passcode) return passcode();
  const say = el('p', { role: 'status', id: 'opening' }, 'Opening …'), nobody = () => { if (me !== opening || $('#never')) return; say.textContent = NOBODY; say.after(el('details', { id: 'never' }, el('summary', { class: 'small' }, 'They never answer'), ...over())); }, long = setTimeout(nobody, 4000); page(el('div', { class: 'empty' }, say));
  try {
    for (;;) { c = make(); knock = () => {}; try { await c.open(); break; } catch (e) { if (me !== opening) return; if (e.code !== 'closed' || !e.message.replace(/^[^:]*: /, '').split('; ').every((x) => x.startsWith('no answer from '))) throw e; nobody(); await new Promise((y) => { const t = setTimeout(y, 5000); knock = () => { clearTimeout(t); y(); }; }); if (me !== opening) return; } }
    if (me !== opening) return; enter(); codeAgain();
  } catch (e) { if (me !== opening) return; if (e.code === 'never') return broken(); if (e.blocked) { c = null; bellOff().catch(() => {}); return start('This device was blocked by another of your devices. What it had stored is erased. If it was not you who did it, somebody has your key: make a new identity, and tell those you write to on another channel.'); } page(el('div', { class: 'empty' }, el('p', { role: 'alert' }, e.code === 'held' ? 'This device is closed.' : 'The app cannot be opened now: at least one of your servers must answer.'), el('p', { class: 'small' }, cleanQuote(e.message, 300)), el('div', { class: 'row mid' }, el('button', { onclick: begin }, 'Try again')), ...over())); } finally { clearTimeout(long); if (me === opening) knock = null; }
}
/** One tab at a time. A browser gives no locks to a page that it does not call secure; there the tabs ask one another. */
const second = () => page(el('p', { class: 'empty' }, NAME + ' is open in another tab of this browser. Close it there, and it opens here.'));
/** The app on the home screen and the tab it was installed from are two pages with one lock. The one that is seen asks for its turn; the one that has it, is hidden and is not in the middle of something that would be lost (an identity, a file on its way, a paper line not yet kept) saves, and lets go by loading again. */
if (navigator.locks) {
  let mine = false, going = false, line = null, asks, drop, pass; const id = String(Math.random()), hold = () => new Promise((r) => { mine = true; drop = r; }), turn = new BroadcastChannel('artichat-turn'), run = () => { line = null; clearInterval(asks); try { localStorage.setItem('artichat-turn', id); } catch {} begin(); return hold(); }, ask = () => { if (document.visibilityState === 'visible') turn.postMessage(0); };
  const making = () => c && !c.running && !c.opens;
  turn.onmessage = async () => { if (!mine || going || document.visibilityState !== 'hidden' || making() || sends || $('#papertext')) return; going = true; if (c?.running) await c.save().catch(() => {}); again(); };
  // A phone freezes a hidden page after a while, and then it hears nobody: it lets go just before, and stores nothing until it has the turn again. If another page had it meanwhile, this one loads again. A page that stands in line steps out of it: else the turn would go to a page that stands still, and the app opened again would be shut out.
  document.addEventListener('freeze', () => { line?.abort(); if (!mine || making()) return; mine = false; gate = new Promise((r) => { pass = r; }); store.letgo(); drop(); });
  document.addEventListener('resume', () => { if (line) return again(); if (gate) navigator.locks.request('artichat', { ifAvailable: true }, (k) => { let same = false; try { same = localStorage.getItem('artichat-turn') === id; } catch {} if (!k || !same) return again(); gate = null; pass(); return hold(); }); });
  navigator.locks.request('artichat', { ifAvailable: true }, (k) => { if (k) return run(); second(); ask(); asks = setInterval(ask, 2000); line = new AbortController(); return navigator.locks.request('artichat', { signal: line.signal }, run).catch((e) => { if (e.name !== 'AbortError') throw e; }); });
}
else {
  const id = Math.random(), ch = new BroadcastChannel('artichat'); let on = false, taken; ch.onmessage = ({ data: d }) => { if (d.ask !== undefined && (on || d.ask < id)) ch.postMessage({ to: d.ask }); if (d.to === id) taken = true; };
  const ask = () => { taken = false; ch.postMessage({ ask: id }); setTimeout(() => { if (taken) { second(); setTimeout(ask, 2000); } else { on = true; begin(); } }, 700); }; ask();
}
