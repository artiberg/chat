// node serve-cards.mjs PORT DATAFILE [--url URL] [--demo]: the card directory on 127.0.0.1. Mails go out by the command in ARTICHAT_MAIL (arguments: to, subject; the text, with the code, on its standard input: arguments are seen by everybody on the machine), else they are refused.
import { serve, onlyEnv } from './src/server.mjs';
import { Cards } from './src/cards.mjs';
import { execFile } from 'node:child_process';
const a = process.argv.slice(2), opt = (n) => { const i = a.indexOf(n); return i < 0 ? null : a.splice(i, 2)[1]; }, url = opt('--url'), demo = a.includes('--demo'), [port, file] = a, cmd = process.env.ARTICHAT_MAIL;
const sendMail = (to, subject, text) => new Promise((ok, no) => { if (!cmd) return no(new Error('no mail command')); const p = execFile(cmd, [to, subject], { timeout: 60_000 }, (e, o, err) => (e ? (console.error('mail', e.code, String(err).slice(0, 200)), no(e)) : ok())); p.stdin?.on('error', () => {}); p.stdin?.end(text); });
const s = new Cards(file, url || `http://127.0.0.1:${port}`, { sendMail, demo, only: onlyEnv() }); await serve(s, Number(port)); console.log('Arti Berg Chat card server', s.url); for (const k of ['SIGTERM', 'SIGINT']) process.on(k, () => { s.close(); process.exit(0); });
