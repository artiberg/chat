// A voice call between two people (docs/protocol.md 9.12): what the messages of kind `call` may hold, and what is made of them. The sound goes by WebRTC; its keys are bound to the conversation by the fingerprints in these messages.
// Nothing that the other side has written is given to the browser as it is: each field is looked at character by character, and the description of the call (SDP) is made here, always the same: one stream of sound, Opus, over a relay.
/** An offer rings so long. When it stops is said in it (till), in the time of the home servers, for the clock of a phone can be minutes wrong; one that comes later does not ring at all. A call that nobody ends is over after this many hours. */
export const RINGS = 45_000, MOSTCALL = 4 * 3600_000;
const WAY = /^[A-Za-z0-9+/]{1,32} 1 (?:udp|UDP) \d{1,10} ([0-9a-fA-F:.]{2,45}) \d{1,5} typ relay$/;
/** An address in numbers, and nothing that a browser could take for a name and look up. */
const isIP = (x) => { if (!x.includes(':')) return /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?!$)|$)){4}$/.test(x); try { return !!new URL(`http://[${x}]/`); } catch { return false; } };
const s = (x, re) => typeof x === 'string' && re.test(x), PRINT = /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/;
/** One side of the line: name and word of the way (ICE), the fingerprint of its key, the number that stands for Opus, and its places at the relay. */
const side = (w) => !!w && typeof w === 'object' && s(w.u, /^[A-Za-z0-9+/]{4,256}$/) && s(w.p, /^[A-Za-z0-9+/]{22,256}$/) && s(w.f, PRINT) && Number.isInteger(w.o) && w.o >= 96 && w.o <= 127 && Array.isArray(w.c) && w.c.length > 0 && w.c.length <= 8 && w.c.every((x) => s(x, WAY) && isIP(WAY.exec(x)[1]));
/** Is this the body of a message of kind `call`? */
export function callOk(b) {
  if (!s(b.id, /^[A-Za-z0-9_-]{22}$/)) return false; if (b.is === 'no' || b.is === 'end' || b.is === 'lost') return true; if (b.is === 'answer') return side(b.w);
  return b.is === 'offer' && Number.isSafeInteger(b.till) && b.till > 0 && side(b.w) && !!b.r && s(b.r.at, /^https?:\/\/[A-Za-z0-9.:-]{1,200}$/) && s(b.r.user, /^[\x21-\x7e]{1,100}$/) && s(b.r.word, /^[\x21-\x7e]{1,100}$/);
}
/** What the browser has made for this side -> what is sent. Only places at the relay, and without the address that this device has itself. */
export function small(sdp) {
  const g = (re) => sdp.match(re)?.[1]?.trim(), o = +g(/^a=rtpmap:(\d+) opus\/48000/im);
  return { u: g(/^a=ice-ufrag:(.*)$/m), p: g(/^a=ice-pwd:(.*)$/m), f: g(/^a=fingerprint:sha-256 (.*)$/im)?.toUpperCase(), o, c: [...new Set([...sdp.matchAll(/^a=candidate:(\S+) 1 (udp) (\d+) (\S+) (\d+) typ relay\b/gim)].map((m) => `${m[1]} 1 udp ${m[3]} ${m[4]} ${m[5]} typ relay`))].slice(0, 8) };
}
/** What was sent -> the description of the other side, for the browser. o: the number for Opus is the caller's, on both sides. The same number of bits for each piece of sound (cbr): with a varying one the sizes tell something of what is said. raddr: a place at a relay must name an address behind it (RFC 8839), and Firefox takes none without; it is not told, so there is an empty one. */
export const full = (w, is, o) => ['v=0', 'o=- 1 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'a=group:BUNDLE 0', `m=audio 9 UDP/TLS/RTP/SAVPF ${o}`, 'c=IN IP4 0.0.0.0', 'a=rtcp:9 IN IP4 0.0.0.0', `a=ice-ufrag:${w.u}`, `a=ice-pwd:${w.p}`, `a=fingerprint:sha-256 ${w.f}`, `a=setup:${is === 'offer' ? 'actpass' : 'active'}`, 'a=mid:0', 'a=sendrecv', 'a=rtcp-mux', `a=rtpmap:${o} opus/48000/2`, `a=fmtp:${o} minptime=10;useinbandfec=1;cbr=1`, ...w.c.map((x) => `a=candidate:${x} raddr 0.0.0.0 rport 0`), 'a=end-of-candidates', ''].join('\r\n');
/** The relay stands beside a home server: its address is made of the server's, never read from a message. */
export const relayOf = (server, r) => { const h = new URL(server).hostname; return { iceServers: [{ urls: ['udp', 'tcp'].map((t) => `turn:${h}:3478?transport=${t}`), username: r.user, credential: r.word }], iceTransportPolicy: 'relay' }; };
/** All calls in a conversation, from its messages alone. l: [{ from, body }], body read. An offer comes first of its call whatever the times say, for they are by each one's own clock: an answer or an end counts also when its time is before the offer's. answers: how many devices of the one who was asked have answered. over: the first end or no; after it nothing counts. lost: the line broke before anybody had ended it: the one who called may call again by itself. An end counts more, whichever is read first. heard: had the one who called heard an answer when they ended it? Not every version says so. */
export function callsOf(l) {
  const calls = new Map(); for (const m of l) if (m.body.is === 'offer' && !calls.has(m.body.id)) calls.set(m.body.id, { id: m.body.id, by: m.from, at: m.shown ?? m.t, offer: m.body, answer: null, answered: null, answers: 0, over: null, lost: 0 });
  for (const m of l) { const b = m.body, k = calls.get(b.id); if (!k || b.is === 'offer') continue; if (b.is !== 'answer') { const at = m.shown ?? m.t; const w = b.is === 'lost' || b.on; if (m.from === k.by && typeof w === 'boolean') k.heard = k.heard || w; if (b.is === 'lost' && !k.over) k.lost ||= at; if (!k.over || (k.over.is === 'lost' && b.is !== 'lost')) k.over = { by: m.from, is: b.is, at: k.over?.at ?? at, t: k.over?.t ?? m.t }; } else if (m.from !== k.by) { k.answers++; k.answer ||= b; k.answered ||= { at: m.shown ?? m.t, t: m.t }; } } return calls;
}
/** The call that rings or is on, or null. l: the calls that are not over (callsOf); me: my identity; now: by the home servers' clock. */
export function callNow(l, me, now) {
  const open = l.filter((k) => !k.over && (k.answer ? now - k.offer.till < MOSTCALL : now < k.offer.till && k.offer.till - now < 2 * RINGS)); if (!open.length) return null;          // (an end far ahead is no honest one: it would ring for ever)
  const on = open.filter((k) => k.answer).sort((a, b) => b.offer.till - a.offer.till)[0]; if (on) return { ...on, mine: on.by === me, on: true };
  const k = open.sort((a, b) => (a.id < b.id ? -1 : 1))[0]; return { ...k, mine: k.by === me, on: false };          // both have called at the same moment: one of the two counts, the same for both
}
/** The calls that nobody took, as lines for the chat, the oldest first: { id, by, at, no: the other one declined, n: so many times in a row }. calls: callsOf(...) of a chat of two; now: by the home servers' clock. The time (at) is the one that the message with the offer is shown by, as for a text: what the offer itself says (till) moves nothing.
 *  Several by the same person within two minutes, with the same end, are one line. Not told: one that still rings; one of two calls that crossed when the other was taken; and what the app calls again by itself after a broken line. */
export function notTaken(calls, now) {
  const all = [...calls.values()], had = all.filter(taken), out = [], end = (k) => k.over?.at ?? k.at + RINGS;
  const known = (x) => had.some((k) => (k.by !== x.by ? x.at <= k.answered.at && k.at <= end(x) : k.lost && x.at >= k.at && x.at - k.lost < 60_000));
  for (const k of all.filter((x) => (x.over || now >= x.offer.till) && !taken(x) && !known(x)).sort((x, y) => x.at - y.at || (x.id < y.id ? -1 : 1))) { const o = { id: k.id, by: k.by, at: k.at, no: k.over?.is === 'no' && k.over.by !== k.by, n: 1 }, p = out.at(-1); if (p && p.by === o.by && p.no === o.no && o.at - p.at < 120_000) { o.n = p.n + 1; out.pop(); } out.push(o); } return out;
}
/** Did they talk? The one who called knows, and says it with the end. Without that word the times must do: an answer that was written when the call was over already is none, for whoever writes has read what came before, and gives it a later time (t); with a clock more than ten minutes wrong that fails. An end by the one who was called says it too: before an answer theirs is a no. */
const taken = (k) => !!k.answer && (typeof k.heard === 'boolean' ? k.heard : !(k.over && k.over.t < k.answered.t) || (k.over.is === 'end' && k.over.by !== k.by));
