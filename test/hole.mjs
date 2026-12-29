// A way to the servers that can be lost as on a phone: node hole.mjs FROM:TO ... ; "hole" on standard input: every connection dies without a word, and new ones get no answer. "ok": new ones work, the old stay dead: what waits there waits for ever, and who sends anything on one is told that it is gone. "shut": the servers are down, and new connections are refused.
import { createServer, connect } from 'node:net'; let hole = false, shut = false; const all = new Set();
for (const w of process.argv.slice(2)) { const [from, to] = w.split(':').map(Number); createServer((a) => {
  if (shut) return a.resetAndDestroy(); const c = { dead: hole }; a.on('error', () => {}); a.on('close', () => all.delete(c)); all.add(c); if (hole) return a.on('data', () => { if (!hole) a.resetAndDestroy(); }); const b = connect(to, '127.0.0.1'); b.on('error', () => a.destroy());
  a.on('data', (d) => { if (!c.dead) b.write(d); else if (!hole) a.resetAndDestroy(); }); b.on('data', (d) => { if (!c.dead) a.write(d); }); a.on('close', () => b.destroy()); b.on('close', () => { if (!c.dead) a.destroy(); });
}).listen(from, '127.0.0.1'); }
process.stdin.on('data', (d) => { const w = String(d).trim(); hole = w === 'hole'; shut = w === 'shut'; if (hole || shut) for (const c of all) c.dead = true; console.log(w); }); console.log('hole: a server');
