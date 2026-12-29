// The page carries the notices of what others have made, and they change nothing else in it.
import { execFileSync } from 'node:child_process'; import { mkdtempSync, readFileSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', t); }, d = mkdtempSync(join(tmpdir(), 'notices-')), f = join(d, 'chat.html');
try { execFileSync('node', ['build.mjs', 'http://127.0.0.1:1', 'http://127.0.0.1:2', f], { cwd: new URL('..', import.meta.url) }); const h = readFileSync(f, 'utf8'), i = h.lastIndexOf('</html>'), n = h.slice(i + 7);
  for (const w of ['@noble/hashes', '@noble/curves', '@noble/ciphers', '@noble/post-quantum', 'Paul Miller', 'The MIT License', 'UNICODE LICENSE V3', 'SIL OPEN FONT LICENSE', 'The Lexend Project Authors']) ok(n.includes(w), w);
  ok(/^\s*<!--(?:(?!-->)[^])*-->\s*$/.test(n), 'one comment after the page, and nothing more'); ok(!/<!--/.test(h.slice(0, i)), 'the page itself is as before'); } finally { rmSync(d, { recursive: true }); }
console.log(bad ? bad + ' bad' : 'all ok'); process.exit(bad ? 1 : 0);
