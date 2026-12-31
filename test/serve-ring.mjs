// node serve-ring.mjs PORT DATAFILE LOG: a home server for the tests, whose pushes go into a file instead of out on the Internet
import { NAME } from '../src/brand/name.mjs';
import { Server, serve } from '../src/server.mjs'; import { appendFileSync, readFileSync } from 'node:fs';
const [port, file, log] = process.argv.slice(2), url = `http://127.0.0.1:${port}`, say = (x) => appendFileSync(log, JSON.stringify(x) + '\n'), s = new Server(file, url, { relay: process.env.ARTICHAT_RELAY || '', push: { gap: 0, send: async (to) => { say({ port, to }); return 201; } } });
const rung = s.rings?.rung.bind(s.rings); if (rung) s.rings.rung = (id) => { say({ port, rung: id }); return rung(id); };
await serve(s, Number(port), '127.0.0.1', () => readFileSync(process.env.ARTICHAT_PAGE), { '/sw.js': ['text/javascript; charset=utf-8', readFileSync(new URL('../src/sw.js', import.meta.url), 'utf8').replace('__NAME__', NAME).replace('__SHORT__', 'Chat')], '/icon-192.png': ['image/png', readFileSync(new URL('../src/icons/192.png', import.meta.url))] }); console.log('server', url);
