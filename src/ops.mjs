// The operations of the servers: what goes in (q), and what comes back (a). This table is the protocol (SPEC 4): the server refuses a request that does not fit it, before anything is done;
// the app takes an answer that does not fit it for no answer. An answer may have fields that are not named here: they are passed over.
// size: bytes of the whole request; values: how many values it may have. There is no null: what is not there is left out.
import { bytes, text, int, bool, list, maybe, shape, own } from './wire.mjs';
const more = { more: true }, b16 = bytes(16), b32 = bytes(32), b64 = bytes(64), token = b32, sig = bytes(64, 5000), card = bytes(1, 20_000), pk = bytes(32, 3000), blob = bytes(40, 300_000), ticket = bytes(40, 64_000);
const HASHES = 200, BOXES = 2000, MANYBLOBS = 5200, bit = int(0, 1);
/** How long a text lives: [days left, 1 if it is kept]. Empty: it has no day, or is not here. */
const lives = own((x) => (Array.isArray(x) && (x.length === 0 || (x.length === 2 && !int()(x[0]) && !bit(x[1]))) ? null : 'is not [days, 0 or 1], nor empty'), int());
const signedDay = own((x) => (Array.isArray(x) && x.length === 3 && !int(1)(x[0]) && !bit(x[1]) && !b64(x[2]) ? null : 'is not [days, 0 or 1, signature]'), int(), b64);
/** A box to read: my own store (self), my inbox, or one that both keys are known of. */
const which = { self: maybe(bool), inbox: maybe(bool), rcap: maybe(b32), wpk: maybe(b32) }, one = (f) => { const s = shape(f); return own((x) => s(x) || (Number(x.self === true) + Number(x.inbox === true) + Number(!!x.rcap && !!x.wpk) === 1 && !x.rcap === !x.wpk ? null : ' names no box, or more than one'), s); };
/** What a device signs: args, a Binson object of its own, as bytes; they are read after the signature has been checked. isig: the identity signs too. tag: SPEC 3.4. */
const signed = (args, extra) => ({ q: shape({ iid: b32, dev: b32, c: b32, args: bytes(2, 40_000), sig, tag: maybe(b16), ...extra }), args: shape(args), size: 80_000 });
const op = (q, a = {}, rest = {}) => ({ q: typeof q === 'function' ? q : shape(q), a: shape(a, more), size: 100_000, values: 2000, ...rest }), sop = (args, a, extra = {}) => ({ ...op({}, a), ...signed(args, extra) }), isig = { isig: sig };
const LARGE = { size: 1_500_000 }, MANY = { size: 700_000, values: 25_000 };

export const HOME = {
  info: op({}, { artichat: int(), url: text(300), now: int(), low: int(), high: int(), calls: maybe(bool) }),
  challenge: op({}, { c: b32 }),
  register: sop({ label: text(240) }, { token }, { card, dpk: pk, isig: sig }),
  unlock: sop({ E: bytes(1216), tag: maybe(b16) }, { token, half: maybe(bytes(1, 3000)), wrong: maybe(int()), tagged: maybe(bool) }, { isig: maybe(sig) }),
  half: op({ token, half: b32 }),
  add: sop({ pk, label: text(240) }, { dev: b32 }, isig),
  block: sop({ dev: b32, proof: b32, word: sig }, { blocked: int() }, isig),
  drop: sop({ devs: list(b32, 500) }, {}, isig),
  devices: op({ token }, { devices: list(shape({ dev: b32, label: text(240), added: int(), seen: int(), blocked: int(), half: bool, by: maybe(b32), wrong: int() }, more), 600) }),
  putcard: op({ token, card }, { stored: int() }),
  card: op({ iid: b32 }, { card }),
  whose: op({ dev: b32, c: b32, sig }, { iid: b32 }),
  ticket: op({ iid: b32, blob: ticket, quiet: maybe(bool) }, { moved: maybe(card) }),
  ticketdone: op({ token, hash: b32 }),
  selfput: op({ token, blobs: list(blob, HASHES) }, { at: list(int(), HASHES) }, LARGE),
  selfdrop: op({ token, hashes: list(b32, HASHES) }, { n: int() }),
  append: op({ rh: b32, wpk: b32, blobs: list(blob, HASHES), sigs: list(b64, HASHES), days: list(signedDay, HASHES), ring: maybe(bool), mute: maybe(list(b16, 100)) }, { at: list(int(), HASHES) }, LARGE),
  get: op(one({ token: maybe(token), ...which, hashes: list(b32, HASHES) }), { blobs: list(bytes(1, 300_000), HASHES), days: list(lives, HASHES) }),
  days: op(one({ token: maybe(token), ...which, hashes: list(b32, HASHES) }), { days: list(lives, HASHES) }),
  poll: op({ token: maybe(token), wait: int(), boxes: list(one({ ...which, from: int(), last: maybe(b32) }), BOXES), seen: maybe(list(b16, 64)), near: maybe(list(b16, 64)) },
    { news: list(shape({ i: int(), blobs: list(bytes(1, 300_000), MANYBLOBS), days: list(lives, MANYBLOBS), from: int(), next: int(), end: int() }, more), BOXES), day: int(), norings: maybe(list(b16, 128)) }, MANY),
  pushon: op({ id: b16, url: text(1000), key: bytes(65), t: int(), token: maybe(token), dev: maybe(b32), add: maybe(bool), passes: maybe(list(shape({ exp: int(), jwt: text(800) }), 200)), boxes: list(one({ ...which, wait: maybe(int()), once: maybe(bool) }), BOXES), drop: maybe(list(one(which), 500)) }, { gone: maybe(bool) }, MANY),
  pushoff: op({ id: b16 }), rung: op({ id: b16 }),
  slotopen: op({ token, msg: bytes(1, 4000) }),
  slot: op({ name: text(320), iid: maybe(b32) }, { open: list(shape({ iid: b32, msg: bytes(1, 4000) }, more), 5) }),
  slotanswer: op({ iid: b32, msg: bytes(1, 4000), answer: bytes(1, 8000) }, { i: int() }),
  slotwait: op({ token: maybe(token), iid: maybe(b32), i: maybe(int()), from: maybe(int()), msg: bytes(1, 4000), wait: int() }, { answers: maybe(list(bytes(1, 8000), 20)), v: maybe(bytes(0, 30_000)) }),          // v: the last word; empty: no; not there: not yet
  slotlast: op({ token, msg: bytes(1, 4000), i: int(), last: bytes(0, 30_000) }),          // last empty: no
  slotclose: op({ token }),
  relay: op({ token }, { user: maybe(text(100)), word: maybe(text(100)), left: maybe(int()) }),          // a pass for the relay of calls that stands beside this server; empty: there is none
};
export const CARDS = {
  info: op({}, { artichatCards: int(), url: text(300), low: int(), high: int() }),
  card: op({ name: text(320) }, { card, checked: int() }),
  put: op({ card }),
  claim: op({ card, k: b32 }, { demo: maybe(text(8)) }),
  confirm: op({ iid: b32, k: b32, code: text(40) }),
};
