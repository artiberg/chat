// The local API for a program in JavaScript (docs/local-api.md): `artichat serve` must be running.
//   const chat = await connect(); await chat.send({ to: 'anna@example.org', text: 'Hello' }); for await (const e of chat.events('my name')) { ...; await chat.taken({ event: e.event }); }
import { connect as dial } from 'node:net'; import { homedir, tmpdir } from 'node:os'; import { join } from 'node:path'; import { mkdirSync, lstatSync, realpathSync } from 'node:fs'; import { createHash } from 'node:crypto';
import { encode } from './binson.mjs'; import { frames, FORM } from './frames.mjs';
/** Where the socket is: in the identity's folder. The system cuts a path at about 100 characters without a word: then it has a short one, from the folder's hash, in a folder that is mine alone. */
export function socketOf(dir) {
  const p = join(dir, 'sock'); if (Buffer.byteLength(p) < 100) return p; const d = join(process.env.XDG_RUNTIME_DIR || tmpdir(), 'artichat-' + process.getuid()); mkdirSync(d, { recursive: true, mode: 0o700 });
  const s = lstatSync(d); if (!s.isDirectory() || s.uid !== process.getuid() || s.mode & 0o77) throw new Error('the folder ' + d + ' is not mine alone'); return join(d, createHash('sha256').update(realpathSync(dir)).digest('hex').slice(0, 24));
}
/** -> an object with a function for each operation, and events(name). socket: the path; or home: the identity's folder. */
export const connect = ({ home = process.env.ARTICHAT_HOME || join(homedir(), '.local/share/artichat'), socket = socketOf(home) } = {}) => new Promise((ok, no) => {
  const s = dial(socket), begin = Object.assign(new Error('artichat serve is not running'), { code: 'away' }); s.on('error', () => no(begin)); s.on('connect', () => ok(chat(s)));
});
export function chat(s) {
  const waits = new Map(), l = []; let n = 0, ring = null, gone = false, why = null; const rung = () => { const r = ring; ring = null; r?.(); }, flow = () => (l.length > 100 && !waits.size ? s.pause() : s.resume());          // many events wait for the program: read no more. But an answer comes on the same connection: so never while one is waited for
  const take = frames((o) => { if (o.event !== undefined && o.id === undefined) { l.push(o); if (o.kind === 'replaced') why = Object.assign(new Error('another program has begun with this name'), { code: 'replaced' }); flow(); return rung(); } const w = waits.get(o.id); waits.delete(o.id); if (o.error) w?.[1](Object.assign(new Error(o.message), { code: o.error, left: o.left, ...(o.confirmed ? { confirmed: o.confirmed } : {}) })); else w?.[0](o); flow(); });
  s.on('data', (d) => { try { take(d); } catch { s.destroy(); } }); s.on('close', () => { gone = true; for (const [, no] of waits.values()) no(away()); waits.clear(); rung(); });
  const away = () => why || Object.assign(new Error('artichat serve has gone'), { code: 'away' });          // (thrown out by one with the same name: said, or whoever starts it again would throw that one out in turn)
  const ask = (op, q = {}) => new Promise((ok, no) => { if (gone) return no(away()); const id = ++n; let b; try { b = encode({ ...q, id, op }, FORM); } catch (e) { return no(e); } waits.set(id, [ok, no]); flow(); s.write(b); });
  /** All since what this name last said `taken` to, then each as it comes. It ends when the connection does. */
  async function* events(name, all = false) { await ask('events', { name, all }); for (;;) { while (l.length) { const e = l.shift(); flow(); yield e; } if (gone) return; await new Promise((ok) => { ring = ok; }); } }
  return new Proxy({ events, ask, close: () => s.end() }, { get: (o, k) => (k in o || typeof k !== 'string' || k === 'then' ? o[k] : (q) => ask(k, q)) });
}
