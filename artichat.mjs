#!/usr/bin/env -S node --no-warnings
// artichat: Arti Berg Chat without a browser, for programs and artificial persons. Same core as the page (src/client.mjs). `artichat help` tells the rest.
import { Client } from './src/client.mjs';
import * as M from './src/proto.mjs';
import { cleanName, cleanQuote } from './src/names.mjs'; import { refusal } from './src/says.mjs'; import { ask as send, limits } from './src/wire.mjs'; import { edge } from './src/edge.mjs';
import { mkdirSync, readFileSync, writeFileSync, renameSync, rmSync, openSync, writeSync, fsyncSync, closeSync, existsSync, readdirSync, statSync, lstatSync, realpathSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, basename, resolve } from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { homedir, hostname, tmpdir } from 'node:os';
import { createServer, connect } from 'node:net';
import { execFile, execFileSync } from 'node:child_process';
/** The page shows a file as a picture only when it is called one. What it is, its first bytes say, not its name. */
const fileFacts = (m) => { try { const f = JSON.parse(m.body); return { name: String(f.name ?? ''), type: String(f.type ?? '') }; } catch { return {}; } };
const picType = (b) => { const h = Buffer.from(b.subarray(0, 12)).toString('latin1'); return h.startsWith('\x89PNG') ? 'image/png' : h.startsWith('\xff\xd8\xff') ? 'image/jpeg' : h.startsWith('GIF8') ? 'image/gif' : h.startsWith('RIFF') && h.endsWith('WEBP') ? 'image/webp' : ''; };
const HELP = `artichat: Arti Berg Chat from the command line
  artichat new EMAIL [--display NAME] [--label DEVICE]    a new identity; a code is mailed (--new-key: when the address has one already, whose devices are lost;
                                                    --again, also for link: when the last try was broken off before it was finished)
  artichat code [CODE]                                    confirm the address with the code; without CODE: mail a new one
  artichat link EMAIL DIGITS [--label DEVICE]             this becomes a device of an identity you have (8 digits from the other device)
  artichat add-device                                     shows 8 digits for a new device, asks before it is added
  artichat paper                                          makes a paper device and prints its line ONCE: it is a secret
  artichat open-paper - [--label DEVICE] < FILE           this becomes a device of an identity whose paper line is in FILE (all the other devices may be lost)
  artichat check [--wait SECONDS] [--json]                new messages, each shown once; exit 3: nothing new
  artichat list                                           conversations; the number in front is used below
  artichat tail N [COUNT]                                 the last messages of a conversation
  artichat send WHO TEXT...    (TEXT "-": from stdin)     WHO: a number from list, or an email address
  artichat file WHO PATH                                  sends a file
  artichat get N FILENUMBER DIR                           stores file FILENUMBER (as tail shows it) in DIR
  artichat accept N [--new-key] | artichat decline N            answers somebody who wants to talk with you
  artichat digits N                                       starts a check: gives 4 digits, tell them to the other one by another channel, never in the chat
  artichat digits N 1234                                  answers a check: the 4 digits that they have told you by another channel
  artichat group TITLE EMAIL EMAIL...                     starts a group
  artichat add EMAIL [--new-key]                          looks somebody up; --new-key: also when a contact has that address with another key (ask them first!)
  artichat who                                            contacts, and how each is known
  artichat block-person EMAIL | artichat unblock-person EMAIL   see nothing more of them; they are not told
  artichat devices | artichat block DEVICE                      your devices
  artichat status                                         identity, servers
  artichat serve [--notify COMMAND]                       stays, keeps the connection, answers the commands above at once; COMMAND runs (with a
                                                    short text as its argument) when something new has come and nobody has read it for 5 s
Files: $ARTICHAT_HOME (default ~/.local/share/artichat), servers in its config.json {"servers": [...], "cards": "..."}.
What others write is shown behind "| " on each line; everything else is this program's own words.`;
// where a command's words go: this terminal, or whoever asked the resident one (several at a time)
const ctx = new AsyncLocalStorage(), io = new Proxy({}, { get: (_, k) => ctx.getStore()[k], set: (_, k, v) => { ctx.getStore()[k] = v; return true; } });
const say = (s) => io.out(String(s)), die = (t, c = 1) => { io.err('artichat: ' + t); io.code = c; throw Object.assign(new Error(t), { told: true }); };
const dir = process.env.ARTICHAT_HOME || join(homedir(), '.local/share/artichat'); mkdirSync(dir, { recursive: true, mode: 0o700 });
const cfg = existsSync(join(dir, 'config.json')) ? JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8')) : { servers: ['http://127.0.0.1:8096', 'http://127.0.0.1:8097'], cards: 'http://127.0.0.1:8098' };
// (writeFileSync: writeSync may write a part, when the disk is full, and says so with a number and no error)
const put = (name, data) => { const p = join(dir, name), t = p + '.new', fd = openSync(t, 'w', 0o600); try { writeFileSync(fd, data); fsyncSync(fd); } finally { closeSync(fd); } renameSync(t, p); };
const file = (k) => k.replace('/', '-'), store = { get: async (k) => { try { const b = readFileSync(join(dir, file(k))); return k === 'outer' ? b.toString('utf8') : new Uint8Array(b); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }, set: async (k, v) => put(k, v), many: async (l) => { for (const [k, v] of l) put(file(k), v); }, keys: async (p) => readdirSync(dir).filter((n) => n.startsWith(file(p)) && !n.endsWith('.new')).map((n) => p + n.slice(p.length)), clear: async () => { for (const n of readdirSync(dir)) if (['outer', 'inner', 'shown.json', 'numbers.json'].includes(n) || n.startsWith('c-')) rmSync(join(dir, n), { force: true }); } };      // many: conversations first, then what names them
const call = edge(send, cfg.cards);
async function net(url, op, body, { signal } = {}) {
  try { return await call(url, op, body, { signal, limits: limits(op, body) }); } catch (e) { if (!e.more) throw e; const [code, text] = refusal(op, e.code); throw Object.assign(new Error(text), { code, proof: e.proof, left: e.left, word: e.word, pk: e.pk }); }
}
// one artichat at a time for one identity: the lock names a process; a dead one is taken over
/** When a process began, as one word: from /proc, or from ps where there is none (a Mac). '' if it is not there. */
const born = (pid) => { try { return readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ').at(-1).split(' ')[19]; } catch { if (existsSync('/proc/self/stat')) return ''; } try { return execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { PATH: '/bin:/usr/bin', LC_ALL: 'C', TZ: 'UTC' }, stdio: ['ignore', 'pipe', 'ignore'] }).trim().replace(/\s+/g, '_'); } catch { return ''; } }, lock = join(dir, 'lock');
/** A lock left by a program that is gone is removed by one at a time, and only if it is still that one: else two could come in together. */
function takeOver(text) { const t = lock + '.take'; try { closeSync(openSync(t, 'wx', 0o600)); } catch { try { if (Date.now() - statSync(t).mtimeMs > 10000) rmSync(t, { force: true }); } catch { /* gone */ } return; } try { if (readFileSync(lock, 'utf8') === text) rmSync(lock, { force: true }); } catch { /* gone */ } finally { rmSync(t, { force: true }); } }
/** -> undefined with the lock, or the answer of a resident artichat that came up in the meantime. */
async function hold(again) { for (let i = 0; i < 600; i++) { const there = i % 5 === 1 && again ? await again() : null; if (there) return there; try { const fd = openSync(lock, 'wx', 0o600); writeSync(fd, `${process.pid} ${born(process.pid)}`); closeSync(fd); process.on('exit', () => rmSync(lock, { force: true })); return; } catch (e) { if (e.code !== 'EEXIST') throw e; let pid = 0, at = '', text = ''; try { text = readFileSync(lock, 'utf8'); if (!text && Date.now() - statSync(lock).mtimeMs < 2000) { await new Promise((r) => setTimeout(r, 50)); continue; } [pid, at] = text.split(' '); pid = Number(pid); } catch { continue; } let alive = pid > 0; try { process.kill(pid, 0); } catch (x) { alive = x.code === 'EPERM'; } if (alive && at && born(pid) && born(pid) !== at) alive = false;      // the number belongs to another process now
      if (!alive) takeOver(text); await new Promise((r) => setTimeout(r, 100)); } } die('another artichat has been running for a minute'); }
const c = new Client({ net, store, cards: cfg.cards, log: process.env.ARTICHAT_DEBUG ? (...a) => console.error('  ', ...a) : () => {} }), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(f, ms) { const t = Date.now(); for (;;) { const v = f(); if (v) return v; if (Date.now() - t > ms) return null; await sleep(50); } }
/** Everything the servers have is here: each server that answers has been read to its end after `from`: a number of c.tick(), not a time. */
const synced = (from, ms = 15000) => until(() => { const l = c.outer.servers; return l.every((u) => (c.level?.get(u) || 0) >= from || c.status.get(u) === 'down') && l.some((u) => (c.level?.get(u) || 0) >= from) && Object.values(c.S.convs).filter((v) => c.heard(v)).every((v) => v.gens.every((g) => g.servers.every((u) => (c.level?.get(u) || 0) >= from || c.status.get(u) === 'down'))); }, ms);
const pushed = (ms = 20000) => until(() => !Object.entries(c.S.boxes).some(([k, b]) => Object.values(b.todo).some((x) => !(x.keep === 0 && c.genOf(k)[0] && !c.heard(c.genOf(k)[0])) && x.to.some((u) => c.status.get(u) !== 'down' && !c.failed.has(u)))) && !c.S.tickets.some((t) => c.status.get(t.url) !== 'down' && !c.failed.has(t.url)) && !c.S.done?.some((d) => c.status.get(d.url) !== 'down'), ms);
const word = (s) => cleanName(String(s)).replace(/[|<>"\u01c0\u2223\uff5c]/g, '_'), person = (i) => { if (i === c.outer.iid) return 'you'; const k = c.cardOf(i); return k ? `${word(k.name)}${k.display && k.display !== k.name ? ` "${word(k.display)}"` : ''}` : 'somebody unknown'; }, HOW = { group: 'NOT CHECKED', lookup: 'address confirmed by the card directory', card: 'card given by hand', code: 'verified by code', digits: 'verified with 4 digits' };
const known = (i) => { const k = c.contacts().find((x) => x.iid === i); return k ? HOW[k.how] : 'NOT A CONTACT'; }, titleOf = (x) => (x.title ? `group "${word(x.title)}" with ` : '') + (x.others.map(person).join(', ') || 'only you'), when = (t) => new Date(t).toLocaleString('sv-SE').slice(0, 16), quote = (s) => String(s).split(/\r\n|[\n\r\v\f\u0085\u2028\u2029]/).map((l) => '| ' + cleanQuote(l, 20000)).join('\n');
const numbers = () => { let m = {}; try { m = JSON.parse(readFileSync(join(dir, 'numbers.json'), 'utf8')); } catch { /* none yet */ } let n = Math.max(0, ...Object.values(m)); for (const x of [...c.list()].reverse()) m[x.cid] ||= ++n; put('numbers.json', JSON.stringify(m)); return m; };
const conv = (n) => { const m = numbers(), x = c.list().find((y) => m[y.cid] === Number(n)); return x || die(`no conversation ${n} (see artichat list)`); };
const files = (x) => x.msgs.filter((m) => m.kind === 'file'), body = (x, m) => { try { return body1(x, m); } catch { return 'a message that cannot be shown'; } }, body1 = (x, m) => { if (m.kind === 'text') return quote(m.body); if (m.kind === 'file') { let f = {}; try { f = JSON.parse(m.body); } catch { /* bad */ } return `file ${files(x).indexOf(m) + 1} (${Number(f.size) || 0} bytes), its name:\n${quote(f.name || '')}`; } if (m.kind === 'in') return `in the conversation from now on: ${JSON.parse(m.body).map((i) => c.cardOf(i)?.name || 'somebody').map(quote).join(', ')}`; return m.kind === 'leave' ? 'has left the group' : 'the members changed'; };
const show = (x, m, n) => `${n} | ${titleOf(x)} | from ${person(m.from)}${m.from === c.outer.iid ? '' : ' | ' + known(m.from)} | ${when(m.shown)}${m.late ? ' | THE SENDER\'S CLOCK IS WRONG' : ''}${m.old ? ' | CAME AFTER THEY WERE TAKEN OUT' : ''}\n${body(x, m)}`;
async function target(who) {
  if (/^\d+$/.test(who)) { const x = conv(who); if (x.request) die('they wait for your answer first: artichat accept ' + who); if (x.out) die('you are no longer in this group'); if (!x.ready) die('this conversation has not arrived yet'); return x.cid; }
  const k = c.byName(who), id = k ? k.iid : c.addContact((await c.lookup(who)).card, 'lookup'), x = c.list().find((y) => !y.group && y.others[0] === id && !y.out); if (x?.request) c.accept(x.cid, true); if (x && !(await until(() => c.list().find((y) => y.cid === x.cid)?.ready, 15000))) die('the conversation has not arrived yet, try again soon'); return x ? x.cid : c.newConv([id]);
}
const sent = async (cid, mid) => { const m = () => c.S.convs[cid].msgs[mid]; await until(() => c.sent(cid, m()) === 2 || (c.sent(cid, m()) && c.S.convs[cid].gens.at(-1).servers.some((u) => c.status.get(u) === 'down')), 20000); await pushed(3000); const n = c.sent(cid, m()); if (!n) die('on no server yet: it is kept here and sent the next time artichat runs', 4); say(n === 2 ? 'sent' : 'sent (one server is down)'); };
const CMDS = {
  async new([email]) { if (!email) die('artichat new EMAIL'); if (email.includes('@')) { if (!M.isEmail(M.normName(email))) die('that is not an email address'); const had = opt.newKey ? null : await c.lookup(email).catch((e) => (e.code === 'none' ? null : 'silent')); if (had === 'silent') die('the card directory does not answer, so it cannot be seen whether the address has an identity already. Try later, or go on with --new-key'); if (had) die('that address leads to an identity already. Is it yours? Then: artichat add-device there, artichat link here. If all its devices are lost: artichat new EMAIL --new-key'); } if (await store.get('outer')) die('there is an identity here already: ' + JSON.parse(await store.get('outer')).name); const display = opt.display, label = opt.label || 'artichat on ' + hostname(); await c.create({ name: email, display, servers: cfg.servers, label }); await pushed(); say('created ' + c.me.name); if (c.me.name.includes('@')) { const r = await c.claim(); say(r.demo ? 'trial address, the code is ' + r.demo : 'a code is mailed: artichat code CODE'); } say('Have a second device or a paper device (artichat paper): if this one is lost, the identity is lost.'); },
  async link([email, ...l]) { const digits = l.join(''); if (!digits) die('artichat link EMAIL DIGITS'); if (await store.get('outer')) die('there is an identity here already'); io.err('waiting for a yes on the other device'); await c.linkJoin({ name: email, digits, servers: cfg.servers, label: opt.label || 'artichat on ' + hostname() }); await synced(c.tick()); await pushed(); for (const x of c.list()) for (const m of x.msgs) seen[m.mid] = 1; saveSeen(); say('added: ' + c.me.name); },
  async code([code]) { if (!code) { const r = await c.claim(); return say(r.demo ? 'trial address, the code is ' + r.demo : 'a code is mailed to ' + c.me.name); } await c.confirm(code); say(c.me.name + ' leads to you now'); },
  async 'add-device'() { if (!io.tty) die('stop artichat serve first: this asks a question'); const { createInterface } = await import('node:readline/promises'); const { digits, done } = await c.linkStart(async (l) => { const r = createInterface({ input: process.stdin, output: process.stdout }), a = await r.question(`Add "${cleanName(l)}"? (yes/no) `); r.close(); return a.trim() === 'yes'; }); say(digits); say(cleanName(await done) + ' is added'); await sleep(1500); await pushed(); },
  /** The line comes on stdin and never as an argument: everybody on the computer sees those. */
  async 'open-paper'([a, more]) { if (a !== '-' || more) die('artichat open-paper - < FILE (the line is a secret: not on the command line)'); const line = String(io.stdin() ?? '').trim(); if (!line) die('no line on stdin'); if (await store.get('outer')) die('there is an identity here already'); await c.usePaper(line, { label: opt.label || 'artichat on ' + hostname() }); await synced(c.tick()); await pushed(); let n = 0; for (const x of c.list()) { const upto = c.S.self['read/' + x.cid]?.v.t || 0; for (const m of x.msgs) if (m.from === c.outer.iid || (m.shown ?? m.t) <= upto) seen[m.mid] = 1; else n++; } saveSeen(); say('opened: ' + c.me.name + (n ? `; ${n} not read by any device: artichat check` : '')); },
  async paper() { const t = await c.makePaper(); await pushed(); say(t); },
  /** What it shows is noted as shown only when it has arrived: whoever asked may be gone (killed by a time limit). Until then it is kept from other checks. */
  async check() {
    const wait = Number(opt.wait) || 0, end = Date.now() + wait * 1000, out = [], free = () => { for (const x of out) taken.delete(x[0]); }; try { for (;;) { const m = numbers(); for (const x of c.list().reverse()) { if (x.request) { const id = askId(x); if (!seen[id] && !taken.has(id)) { taken.add(id); let v; try { v = await c.askAbout(x.creator); } catch (e) { taken.delete(id); throw e; } out.push([id, `${m[x.cid]} | REQUEST: ${person(x.creator)} wants to talk${x.title ? ` in the group "${word(x.title)}"` : ''}${x.wider ? ` IN A GROUP OF ${x.members.length}: they asked as one person, and all would read what you write: ${titleOf(x)}` : ''} | ${x.twin ? 'CAREFUL: YOU HAVE A CONTACT WITH THIS ADDRESS AND ANOTHER KEY, ask them on another channel first' : v === 'yes' ? 'the card directory confirms the address' : v === 'other' ? 'THE ADDRESS BELONGS TO SOMEBODY ELSE' : 'NOT CHECKED'} | artichat accept ${m[x.cid]}${x.twin ? ' --new-key' : ''}, or decline`, { n: m[x.cid], request: true, twin: x.twin, from: c.cardOf(x.creator)?.name, confirmed: v === 'yes' }]); } continue; }
      for (const y of x.msgs) if (!seen[y.mid] && !taken.has(y.mid) && y.from !== c.outer.iid) taken.add(y.mid) && out.push([y.mid, show(x, y, m[x.cid]), { n: m[x.cid], group: x.title || null, from: c.cardOf(y.from)?.name, display: c.cardOf(y.from)?.display, known: c.contacts().find((k) => k.iid === y.from)?.how || null, at: y.shown, kind: y.kind, text: y.kind === 'text' ? y.body : null, file: y.kind === 'file' ? files(x).indexOf(y) + 1 : null, ...(y.kind === 'file' ? fileFacts(y) : {}) }]); }
      if (io.gone) return free(); if (out.length || Date.now() >= end) break; if (closing && !io.tty) { io.again = true; return; } await sleep(200); } } catch (e) { free(); throw e; }
    if (opt.json) say(JSON.stringify(out.map((x) => x[2]))); else for (const x of out) say(x[1]); if (!out.length) { io.code = 3; return; }
    io.arrived = async () => { for (const x of out) seen[x[0]] = 1; saveSeen(); free(); for (const x of c.list()) if (!x.request && !x.msgs.some((y) => !seen[y.mid] && y.from !== c.outer.iid)) c.markRead(x.cid); await pushed(5000); }; io.lost = free;
  },
  async list() { const m = numbers(); for (const x of c.list()) say(`${m[x.cid]} | ${titleOf(x)}${x.group ? '' : ' | ' + known(x.others[0])}${x.request ? ' | WANTS TO TALK: artichat accept ' + m[x.cid] : ''}${x.out ? ' | you are not in it any more' : ''}${x.lost.length ? ` | ${x.lost.length} missing` : ''}${x.behind ? ' | the group has changed, the new invitation has not come' : ''} | ${x.last ? when(x.last) : 'no messages'}`); },
  async tail([n, k = 10]) { const x = conv(n); if (x.request) die('they want to talk with you: artichat accept ' + n + ' first, or decline'); for (const m of x.msgs.slice(-Number(k))) say(show(x, m, n)); },
  async send([who, ...text]) { let t = text.join(' '); if (!who || !t) die('artichat send WHO TEXT'); if (t === '-') t = io.stdin().trimEnd(); if (!t.trim()) die('nothing to send'); if (t.length > 20000) die('at most 20,000 characters'); const cid = await target(who); await sent(cid, c.send(cid, 'text', t)); },
  async file([who, path]) { if (!path) die('artichat file WHO PATH'); const b = new Uint8Array(readFileSync(resolve(io.cwd, path))), cid = await target(who); await synced(c.tick(), 5000); const mid = await c.sendFile(cid, basename(path), picType(b), b, () => {}); await sent(cid, mid); await until(() => !c.S.jobs?.length, 60000); if (c.S.jobs?.length) say('the second copy of the file follows when the other server answers'); },
  async get([n, k, to]) { if (!to) die('artichat get N FILENUMBER DIR'); const x = conv(n), m = files(x)[Number(k) - 1] || die('no such file'), f = JSON.parse(m.body), b = await c.fetchFile(x.cid, m); let name = cleanQuote(f.name || 'file', 100).replace(/[^\p{L}\p{N} ._-]/gu, '_').replace(/^\.+/, '_') || 'file', p = join(resolve(io.cwd, to), name); mkdirSync(resolve(io.cwd, to), { recursive: true }); for (let i = 1; existsSync(p); i++) p = join(resolve(io.cwd, to), i + '-' + name); writeFileSync(p, b, { flag: 'wx', mode: 0o600 }); say(p); },
  async digits([n, d]) {
    const x = conv(n); if (x.group) die('a check is between two people');
    if (!d) { if (x.request) die('they wait for your answer first: artichat accept ' + n); if (!x.ready || x.out) die('this conversation is not open'); await synced(c.tick(), 5000); if (c.checkWaiting(x.cid)) die(`a check from ${titleOf(x)} is waiting already: artichat digits ${n} 1234`); const e = c.checkStart(x.cid); await pushed(); return say(`${e} are the digits for ${titleOf(x)}. Tell them by another channel, not in this chat. They are good for a day; artichat who shows when it is done`); }
    await until(() => c.checkWaiting(x.cid), 10000); if (!c.checkWaiting(x.cid)) die('no check is waiting from ' + titleOf(x)); c.checkAnswer(x.cid, d || ''); await pushed();
    const ok = await until(() => c.S.self['contact/' + x.others[0]]?.v.how === 'digits', 60000); say(ok ? 'right: ' + titleOf(x) + ' is proven by the digits' : 'answered; not confirmed yet: see artichat who, and artichat check for a warning');
  },
  async accept([n]) { const x = conv(n); await c.askAbout(x.creator); c.accept(x.cid, true, opt.newKey); await until(() => c.list().find((y) => y.cid === x.cid)?.ready, 15000); await pushed(); const y = c.list().find((z) => z.cid === x.cid); if (y?.wider) return say(`not open yet: they asked as one person, but this is a group of ${y.members.length}: ${titleOf(y)}. All of them would read what you write. Once more, if you want that: artichat accept ${n}`); say('accepted: ' + titleOf(y || x)); }, async decline([n]) { const x = conv(n); c.accept(x.cid, false); await pushed(); say('declined'); },
  async group([title, ...who]) { if (!who.length) die('artichat group TITLE EMAIL...'); const ids = []; for (const w of who) ids.push(c.byName(w)?.iid || c.addContact((await c.lookup(w)).card, 'lookup')); const cid = c.newConv(ids, title); await pushed(); say(`group ${numbers()[cid]}`); },
  async add([email]) { if (!email) die('artichat add EMAIL [--new-key]'); const { card } = await c.lookup(email), id = c.addContact(card, 'lookup', opt.newKey); await pushed(); say(`${person(id)} | ${known(id)} | identity code ${M.code(card.iid)}`); },
  async who() { for (const k of c.contacts()) say(`${person(k.iid)} | ${HOW[k.how]}${c.isShut(k.iid) ? ' | BLOCKED' : ''}`); },
  /** Nothing more is seen of them, and they are not told. In groups with others both still see each other. */
  async 'block-person'([name]) { const n = M.normName(name || die('artichat block-person EMAIL')), k = c.byName(name) || c.list().filter((x) => x.request).map((x) => ({ iid: x.creator })).find((x) => c.cardOf(x.iid)?.name === n) || die('nobody with that address is a contact, or asks (artichat who, artichat list)'); c.shun(k.iid, true); await pushed(); say('blocked: ' + person(k.iid)); },
  async 'unblock-person'([name]) { const n = M.normName(name || die('artichat unblock-person EMAIL')), l = c.shut().filter((i) => c.cardOf(i)?.name === n); if (!l.length) die('nobody with that address is blocked'); const k = { iid: l.at(-1) }; c.shun(k.iid, false); await pushed(); say('not blocked: ' + person(k.iid)); },
  async devices() { await Promise.all(c.outer.servers.map((u) => c.tend(u).catch(() => {}))); for (const d of c.devices()) say(`${d.id.slice(0, 10)} | ${cleanName(d.label)}${d.mine ? ' | this one' : ''}${d.blocked ? ` | BLOCKED on ${d.done} of ${d.of} servers` : ''}`); },
  async block([id]) { const l = c.devices().filter((d) => id?.length >= 6 && d.id.startsWith(id)); if (l.length !== 1) die('which device? see artichat devices'); const n = await c.block(l[0].id); await pushed(); say(`blocked on ${n} of ${c.outer.servers.length} servers` + (n < c.outer.servers.length ? '; the rest when they answer and a device of yours is open' : '')); },
  async status() { await until(() => c.dir != null, 5000); say(`${c.me.name} | ${{ yes: 'address confirmed', no: 'ADDRESS NOT CONFIRMED (artichat code)', other: 'THE ADDRESS LEADS TO ANOTHER IDENTITY', none: 'no email address' }[c.dir] || 'the card directory does not answer'}`); for (const u of c.outer.servers) say(`${u} | ${c.status.get(u) || 'no answer yet'}`); say('identity code ' + M.code(c.me.iid)); },
};
const opt = new Proxy({}, { get: (_, k) => ctx.getStore().opt?.[k] }); let seen = {}, closing = false; const readSeen = () => { try { seen = JSON.parse(readFileSync(join(dir, 'shown.json'), 'utf8')); } catch { /* none yet */ } }, saveSeen = () => put('shown.json', JSON.stringify(seen));
/** One command, already opened. Its options come out of argv first. */
async function run(argv) {
  const a = [...argv], take = (n) => { const i = a.indexOf(n); if (i < 0) return null; const v = a[i + 1]; a.splice(i, 2); return v; }, flag = (n) => { const i = a.indexOf(n); if (i < 0) return false; a.splice(i, 1); return true; }, own = ['send', 'group'].includes(a[0]);        // (a text may hold "--wait")
  io.opt = own ? {} : { display: take('--display'), label: take('--label'), wait: take('--wait'), json: flag('--json'), newKey: flag('--new-key'), again: flag('--again'), notify: take('--notify') }; const f = Object.hasOwn(CMDS, a[0]) ? CMDS[a[0]] : die('unknown command, see artichat help');
  try { await f(a.slice(1)); } catch (e) { if (!e.told) { io.err('artichat: ' + cleanQuote(e.message, 500)); io.code = 1; } }
  for (const x of c.alarms) if (!warned.has(x.text)) { warned.add(x.text); io.err('ALARM | ' + cleanQuote(x.text, 400).replace(/\|/g, '_')); }
}
const warned = new Set(), taken = new Set();
/** The system cuts a socket's path at about 100 characters without a word: then it has a short one, from the folder's hash, in a folder that is mine alone. */
const sock = (() => {
  const p = join(dir, 'sock'); if (Buffer.byteLength(p) < 100) return p; const d = join(process.env.XDG_RUNTIME_DIR || tmpdir(), 'artichat-' + process.getuid()); mkdirSync(d, { recursive: true, mode: 0o700 });
  const s = lstatSync(d); if (!s.isDirectory() || s.uid !== process.getuid() || s.mode & 0o77) { console.error('artichat: the folder ' + d + ' is not mine alone'); process.exit(1); } return join(d, createHash('sha256').update(realpathSync(dir)).digest('hex').slice(0, 24));
})(), argv = process.argv.slice(2);
/** `artichat serve` answers on a socket in the identity's folder (0700), a line each way: {argv, stdin, cwd}, {out, err, code}, and "ok" when that has been printed. Null: nobody there. */
const ask = (q) => new Promise((ok, no) => {
  const s = connect(sock); let b = '', on = false, got = false; s.setEncoding('utf8'); s.on('connect', () => { on = true; s.write(JSON.stringify(q) + '\n'); }); s.on('close', () => { if (on && !got) (q.argv[0] === 'check' ? ok({ again: true }) : no(new Error('artichat serve ended before it answered; see artichat tail whether it was done'))); }); s.on('error', () => { if (!on) ok(null); });
  s.on('data', (d) => { b += d; const i = b.indexOf('\n'); if (i < 0 || got) return; got = true; const a = JSON.parse(b.slice(0, i)); if (a.again) s.end(); ok({ ...a, printed: () => new Promise((done) => { s.on('close', done); s.end('ok\n'); }) }); });
});
/** Shown once: a request, and the second question about a group that asked as one person. */
const askId = (x) => (x.wider ? 'ask3/' : 'ask/') + x.cid;
const unseen = () => { let n = 0; const who = new Set(); for (const x of c.list()) { if (x.request) { if (!seen[askId(x)]) { n++; who.add(c.cardOf(x.creator)?.name); } continue; } for (const m of x.msgs) if (!seen[m.mid] && m.from !== c.outer.iid) { n++; who.add(c.cardOf(m.from)?.name); } } return [n, [...who].map((w) => word(w || '?')).slice(0, 5).join(', ')]; };
async function listen() {
  rmSync(sock, { force: true }); let busy = 0;
  const srv = createServer((s) => {
    const out = [], err = [], here = { out: (x) => out.push(x), err: (x) => err.push(x), code: 0, tty: false, gone: false }; let b = '', q = null, told = null; s.setEncoding('utf8'); s.on('error', () => {}); s.on('close', () => { here.gone = true; told?.(false); });
    s.on('data', (d) => { b += d; if (b.length > 4e6) return s.destroy(); for (let i; (i = b.indexOf('\n')) >= 0;) { const l = b.slice(0, i); b = b.slice(i + 1); if (q) told?.(l === 'ok'); else { try { q = JSON.parse(l); } catch { return s.destroy(); } go(); } } });
    const save = () => c.save().catch((e) => { err.push('artichat: could not save: ' + e.message); here.code = 1; });
    const go = () => ctx.run(here, async () => {
      busy++; here.stdin = () => q.stdin ?? ''; here.cwd = q.cwd;
      try {
        try { if (['serve', 'new', 'link'].includes(q.argv[0])) die('artichat is running here already'); await run(q.argv); } catch (e) { if (!e.told) err.push('artichat: ' + e.message); here.code ||= 1; } await save();
        const arrived = here.gone ? false : await new Promise((ok) => { told = ok; setTimeout(() => ok(false), 10_000); s.write(JSON.stringify({ out: out.join('\n'), err: err.join('\n'), code: here.code, again: here.again }) + '\n'); });
        if (arrived) { await here.arrived?.(); await save(); } else here.lost?.();
      } catch (e) { console.error('artichat: ' + e.message); here.lost?.(); } finally { busy--; s.end(); }
    });
  });
  await new Promise((ok) => srv.listen(sock, ok)); return async () => { closing = true; srv.close(); rmSync(sock, { force: true }); await until(() => !busy, 30000); };
}
async function stay(notify) {
  await listen(); console.log('artichat serve: ' + c.me.name); let since = 0, told = 0;
  for (;;) { await sleep(1000); if (c.lost) { console.error('artichat: ' + c.lost.message); return 1; } const [n, who] = unseen(); if (n <= told) { told = Math.min(told, n); since = 0; continue; } since ||= Date.now(); if (notify && Date.now() - since > 5000) { told = n; since = 0; execFile(notify, [`${n} new in Arti Berg Chat, from ${who}`], { timeout: 30000 }, (e) => { if (e) { console.error('notify: ' + e.message); told = 0; } }); } }
}
/** Has all that was written been taken by whoever reads it? (process.exit does not wait for that.) False: the reader closed before the end. */
let broken = false; for (const s of [process.stdout, process.stderr]) s.on('error', () => { broken = true; }); const flushed = () => Promise.all([process.stdout, process.stderr].map((s) => new Promise((ok) => { if (s.destroyed || broken) return ok(); s.once('close', ok); s.write('', ok); }))).then(() => new Promise((ok) => setImmediate(() => ok(!broken))));
const term = { out: (s) => console.log(s), err: (s) => console.error(s), stdin: () => typed, cwd: process.cwd(), code: 0, tty: true }; let code = 0, typed = null;
await ctx.run(term, async () => {
  try {
    if (!argv.length || ['help', '--help'].includes(argv[0])) { console.log(HELP); process.exit(0); }
    if ((argv[0] === 'send' && argv[2] === '-') || (argv[0] === 'open-paper' && argv[1] === '-')) typed = readFileSync(0, 'utf8'); const t0 = Date.now(), w = argv[0] === 'check' ? argv.indexOf('--wait') + 1 : 0, waits = Number(argv[w]) || 0, again = argv[0] === 'serve' ? null : () => { if (w) argv[w] = String(Math.max(0, waits - (Date.now() - t0) / 1000)); return ask({ argv, cwd: process.cwd(), stdin: typed }); };
    let there; do { if (there) await sleep(200); there = (again && await again()) || await hold(again); } while (there?.again);          // "again": the one that listened has ended, somebody else takes over, perhaps we
    if (there) { if (there.out) console.log(there.out); if (there.err) console.error(there.err); if (!(await flushed())) process.exit(1); await there.printed(); process.exit(there.code); }          // not taken: the one that listens keeps them as new
    readSeen();
    for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { c.save().catch(() => {}).then(() => { if (argv[0] === 'serve') process.exit(0); console.error('artichat: stopped before it was done'); process.exit(s === 'SIGINT' ? 130 : 143); }); });
    if (['new', 'link', 'open-paper'].includes(argv[0]) && argv.includes('--again') && await store.get('outer')) { try { await c.open(); die('the identity here opens: nothing is taken away'); } catch (e) { if (e.code !== 'never') throw e; } await store.clear(); }
    if (!['new', 'link', 'open-paper'].includes(argv[0])) { if (!(await store.get('outer'))) die('no identity here yet: artichat new EMAIL'); await c.open(); if (!(await synced(c.tick()))) console.error('artichat: not everything could be read from the servers'); c.settle(); }
    if (argv[0] === 'serve') code = await stay(argv[1] === '--notify' ? resolve(argv[2]) : null); else { const close = argv.includes('--wait') && argv[0] === 'check' ? await listen() : null; await run(argv); if (await flushed()) await term.arrived?.(); else { term.lost?.(); term.code = 1; } if (close) await close(); await pushed(10000); code = term.code; }
  } catch (e) { if (!e.told) console.error('artichat: ' + cleanQuote(e.message, 500) + (e.code === 'never' ? '. Do artichat new or artichat link once more, with --again: it takes away what is left here' : '')); code = term.code || 1; } finally { if (c.me && !c.gone) await c.save().catch((e) => { console.error('artichat: could not save: ' + e.message); code = 1; }); c.stop(); await flushed(); process.exit(code); }
});
