// node tools/protocol.mjs: writes the field tables of docs/protocol.md anew, from src/ops.mjs. With --check it writes nothing, and ends with 1 if the text is not what the program says.
// Between <!-- fields NAME --> and <!-- end --> in the text everything is made here: change the meaning of a field below, its type and its length in src/ops.mjs.
// The notation is BINSON-SCHEMA (binson.org). The lengths are not written down anywhere: each type is asked what it takes, so the text says what the program does.
import { readFileSync, writeFileSync } from 'node:fs';
import { HOME, CARDS } from '../src/ops.mjs';
import { DEPTH } from '../src/wire.mjs';
const FILE = new URL('../docs/protocol.md', import.meta.url), COMMON = ['iid', 'dev', 'c', 'args', 'sig', 'tag'];

// ---------- what each field means ----------
/** The same everywhere, unless the operation says something else. */
const ALL = {
  token: 'the session', card: 'a card (6)', iid: 'the identity', dev: 'the device id', c: 'a challenge from this server', url: "this server's own address", low: 'the lowest version of the wire that this server speaks', high: 'the highest one', label: 'the name of the device, for people', pk: "the device's public signing keys, lp(ed, pq)",
  blobs: 'the blobs', hashes: 'which blobs: H("blob", blob) of each', self: 'true: my self store', inbox: 'true: my inbox', rcap: 'the right to read the box (9.2)', wpk: 'the public write key of the box (9.2)', wait: 'how long to wait at most, in ms; more than 25,000 counts as 25,000', id: 'the name of the subscription at this server (13)',
  days: 'for each blob [days left, keep], or [] for one without a day', at: 'the position of each blob in the box', msg: "the old device's message m1 (7.5): it says which code is meant", jwt: 'a pass (13)', exp: 'when it ends, in seconds since 1970', k: 'which open code: 32 bytes chosen by whoever asks (8)', isig: "the identity's signature, label \"owner\" (17.6)",
};
const SAY = {
  'signed.q': { iid: 'the identity', dev: 'the id of the device that signs', args: 'the arguments: a Binson object of its own, as bytes', sig: "the device's signature, label \"request\"", tag: "the device's tag (7.3), when it has one" },
  'info.a': { calls: 'true: a relay for calls stands beside this server (18.5)', artichat: 'always 1: this is a home server', now: "the server's clock, in ms since 1970" },
  'cards.info.a': { artichatCards: 'always 1: this is a card directory' },
  'challenge.a': { c: 'a new challenge' },
  'register.q': { card: "the identity's card", dpk: "the device's public signing keys, lp(ed, pq)", isig: "the identity's signature, label \"register\"" },
  'unlock.q': { isig: "the identity's signature, label \"owner\": the device is open" },
  'unlock.args': { E: 'a one-time X-Wing public key', tag: 'the tag that the device is to have from now on' },
  'unlock.a': { half: 'EncTo(E, "half", h); not there when the server has no share', wrong: 'how many wrong passcodes there were; not there when none', tagged: 'true: the tag in the arguments is the one that counts now' },
  'half.q': { half: 'the share h, as it is' },
  'add.args': { label: 'its name, for people' }, 'add.a': { dev: 'its device id' },
  'block.args': { dev: 'the device to block', proof: 'mac(block, "blocked", device id)', word: 'Sign(IK, "blocked", lp(iid, device id))' }, 'block.a': { blocked: '1; 0 when it was blocked before, or is not here' },
  'drop.args': { devs: 'the devices whose shares are to go' },
  'devices.a': { devices: 'all devices, also the blocked ones', added: 'when, in ms since 1970', seen: 'when it last got a session, in ms; 0: never', blocked: 'when it was blocked, in ms; 0: it is not', half: 'does the server have a share for it', by: 'the device that added it; not there for the first one', wrong: 'wrong passcodes in the last two days (7.3)' },
  'relay.a': { user: 'the name in the pass; not there when there is no relay', word: 'the word that belongs to it', left: 'how long a place can be taken with it, in seconds' },
  'putcard.a': { stored: '1; 0 when the server has this version or a higher one' },
  'whose.q': { dev: 'the device', sig: 'Sign(DS, "whose", lp(server address, c, dev))' },
  'ticket.q': { iid: 'the receiver', blob: 'an encrypted ticket, question or answer (9.3, 9.10)', quiet: 'true: ring no phone for it' }, 'ticket.a': { moved: "the receiver's newer card: they have left this server, and nothing was stored" },
  'ticketdone.q': { hash: 'H("blob", blob) of the ticket' },
  'selfdrop.a': { n: 'how many were emptied' },
  'append.q': { rh: 'H("box read", rcap)', sigs: "for each blob the box's signature", days: "for each blob [left, keep, the box's signature over them]: integer 1 or more, integer 0 or 1, 64 bytes", ring: 'true: worth ringing for', mute: 'subscriptions that are not to ring: the writer\'s own' },
  'append.a': { at: 'the position of each blob in the box' },
  'get.a': { blobs: 'those that are here, in the order asked for' },
  'days.a': { days: 'for each checksum [days left, keep]; [] when it is not here, or has no day' },
  'poll.q': { token: 'needed for self and inbox', boxes: 'the boxes to read', from: 'the position to read from', last: 'H("blob", blob) of the blob at from - 1, as the reader has it', seen: 'my subscriptions whose device somebody is looking at', near: 'my other subscriptions: somebody may be at another device' },
  'poll.a': { news: 'the boxes that have something', i: 'which one: its place in boxes, from 0', from: 'the position that the reading began at', next: 'the position to read from next time', end: 'where the box ends now', day: "the server's day: days since 1970-01-01, UTC", norings: 'names in seen and near that this server does not know' },
  'pushon.q': { token: 'at a home server', url: 'the address at the push service', key: "the device's P-256 public key, uncompressed", t: 'when the device itself last spoke, in ms', dev: 'whose subscription; without it, the device of the session', add: 'true: boxes is added to what is there', passes: 'new passes', boxes: 'what to ring for', drop: 'what not to ring for any more', wait: 'ring so many ms later; at most 120,000', once: 'true: ring once, and then not before it has been read' },
  'pushon.a': { gone: 'true: the push service has ended this subscription; a new one is needed' },
  'slot.q': { name: 'the name of the identity', iid: 'only the slot of this identity' }, 'slot.a': { open: 'the open slots' },
  'slotopen.q': { msg: "the old device's message m1 (7.5)" },
  'slotanswer.q': { answer: "the new device's message m2 with its check value (7.5)" }, 'slotanswer.a': { i: 'the number of this answer' },
  'slotwait.q': { token: 'the old device', iid: 'the new device: whose slot', i: 'the new device: the number of its answer', from: 'the old device: the number of the first answer it has not had; 0 when it is not there' },
  'slotwait.a': { answers: 'to the old device: the answers from there on', v: 'to the new device: the last word; empty: no; not there: not yet' },
  'slotlast.q': { i: 'which answer', last: 'the last word (7.5); empty: no' },
  'cards.card.q': { name: 'the email address' }, 'cards.card.a': { checked: 'when a mailed code last proved the address, in ms' },
  'cards.claim.a': { demo: 'the code itself, for an address under .example at a directory on trial' },
  'cards.confirm.q': { code: 'the digits; all other characters are passed over' },
};

// ---------- what a type takes ----------
const big = new Uint8Array(3_000_000), n = (x) => x.toLocaleString('en-US'), fits = (t, x) => !t(x), used = new Set();
const range = (t, make, top) => { let min = -1, max = -1; for (let i = 0; i <= top; i++) if (fits(t, make(i))) { if (min < 0) min = i; max = i; } if (max === top) throw new Error('no upper limit found'); return [min, max]; };
const most = (t) => { let k = 0; const l = []; while (!/^has the length/.test(t(l) || '')) { l.push(0); if (++k > 200_000) throw new Error('a list without end'); } return k - 1; };
const span = ([a, b], unit) => `${a === b ? n(a) : a === 0 ? `at most ${n(b)}` : `${n(a)} to ${n(b)}`} ${unit}`;
const BOX = ' Exactly one of self, inbox, or rcap with wpk.';
/** -> [the example, what the doc begins with] */
function see(t, say, indent) {
  if (t.kind === 'bytes') return ['0x', span(range(t, (i) => big.subarray(0, i), 400_000), 'bytes')]; if (t.kind === 'text') return ['""', span(range(t, (i) => 'a'.repeat(i), 5000), 'bytes of UTF-8')]; if (t.kind === 'bool') return ['true', ''];
  if (t.kind === 'int') return ['0', fits(t, 0) ? '' : '1 or more']; if (t.kind === 'shape') return [object(t.fields, say, indent), ''];
  if (t.kind === 'list') { const [x] = see(t.of[0], say, indent), inner = t.of[0], one = inner.kind === 'bytes' ? `, each ${see(inner)[1]}` : ''; return [`[${x}]`, `at most ${n(most(t))}${one}`]; }
  if (t.kind === 'own' && t.of[0].kind === 'shape') return see(t.of[0], say, indent); if (t.kind === 'own') return [t.of.length > 1 ? '[]' : '[0]', '']; throw new Error('a type that this does not know: ' + t.kind);
}
const boxy = (t) => (t.kind === 'own' && t.of[0].kind === 'shape') || (t.kind === 'list' && boxy(t.of[0]));
function object(fields, say, indent = '') {
  const l = Object.entries(fields); if (!l.length) return '{}'; const i = indent + '  ';
  return '{\n' + l.map(([k, t]) => { const [x, size] = see(t, say, i), what = say(k), doc = [size, what].filter(Boolean).join(': ') + (boxy(t) ? '.' + BOX : ''); return `${i}"${k}": ${x}, "${k}-info": {${t.maybe ? '"optional": true, ' : ''}"doc": ${JSON.stringify(doc)}}`; }).join(',\n') + '\n' + indent + '}';
}
const says = (...keys) => (k) => { for (const key of keys) if (SAY[key]?.[k]) { used.add(key + ' ' + k); return SAY[key][k]; } if (ALL[k]) { used.add(k); return ALL[k]; } throw new Error(`no words for the field ${k} in ${keys[0]}`); };

/** The shape inside: `one of` around a whole request (get, days). */
const inside = (t) => (t.kind === 'own' ? t.of[0] : t).fields, only = (f, no) => Object.fromEntries(Object.entries(f).filter(([k]) => !no.includes(k)));
export function block(name) {
  if (name === 'signed') return '```\n' + object(only(HOME.drop.q.fields, ['isig']), says('signed.q')) + '\n```';
  const cards = name.startsWith('cards.'), o = (cards ? CARDS : HOME)[cards ? name.slice(6) : name], out = [], size = `at most ${n(o.size)} bytes and ${n(o.values)} values`; if (!o) throw new Error('no such operation: ' + name);
  if (o.args) { const f = only(o.q.fields, COMMON); out.push(`args: ${object(o.args.fields, says(name + '.args'))}`, `request: the fields of a signed request (17.6)${Object.keys(f).length ? ' and ' + object(f, says(name + '.q')) : ''}`); }
  else out.push(`request: ${object(inside(o.q), says(name + '.q'))}${boxy(o.q) ? BOX : ''}`);
  return '```\n' + out.join('\n') + `\nanswer: ${object(o.a.fields, says(name + '.a'))}\n\`\`\`\nThe request is ${size}.`;
}
export const names = ['signed', ...Object.keys(HOME), ...Object.keys(CARDS).map((k) => 'cards.' + k)];
export function make(text) {
  const seen = [], t = text.replace(/<!-- fields (\S+) -->\n[\s\S]*?<!-- end -->/g, (_, name) => { seen.push(name); return `<!-- fields ${name} -->\n${block(name)}\n<!-- end -->`; });
  const lack = names.filter((x) => seen.filter((y) => y === x).length !== 1); if (lack.length) throw new Error('not once in the text: ' + lack.join(', '));
  const idle = [...Object.entries(SAY).flatMap(([k, o]) => Object.keys(o).map((f) => k + ' ' + f)), ...Object.keys(ALL)].filter((x) => !used.has(x)); if (idle.length) throw new Error('words for a field that is not there: ' + idle.join(', ')); return t;
}
if (process.argv[1] && import.meta.url.endsWith('/' + process.argv[1].split('/').at(-1))) {
  if (DEPTH !== 8) throw new Error('the depth in 17.2');
  const was = readFileSync(FILE, 'utf8'), now = make(was); if (process.argv.includes('--check')) { console.log(was === now ? 'ok   the field tables are what the program says' : 'FAIL the field tables of docs/protocol.md are old: node tools/protocol.mjs'); process.exit(was === now ? 0 : 1); }
  if (was !== now) writeFileSync(FILE, now); console.log(was === now ? 'nothing new' : 'written');
}
