// node serve.mjs PORT DATAFILE [URL]: one server on 127.0.0.1, which also hands out build/chat.html (ARTICHAT_PAGE: another file, or 'none' where the page has its own place).
import { NAME } from './src/brand/name.mjs'; import { FILES } from './src/files.mjs';
import { Server, serve, onlyEnv } from './src/server.mjs';
import { readFileSync } from 'node:fs';
const [port, file, url = `http://127.0.0.1:${port}`] = process.argv.slice(2), s = new Server(file, url, { only: onlyEnv(), relay: process.env.ARTICHAT_RELAY || '' }), page = process.env.ARTICHAT_PAGE || new URL('./build/chat.html', import.meta.url);
await serve(s, Number(port), '127.0.0.1', page === 'none' ? null : () => readFileSync(page), page === 'none' ? {} : FILES); console.log(NAME + ' server', url); for (const k of ['SIGTERM', 'SIGINT']) process.on(k, () => { s.close(); process.exit(0); });
