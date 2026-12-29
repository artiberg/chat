// node copy.mjs FROM TO: a copy of a home server's data for a backup, WITHOUT the texts and files that live ten days (SPEC 4.2): else "deleted" would not be true for as long as the backup is kept.
// Read only, one moment, while the server writes; no text is written on the way either, not even for a moment. TO must not exist.
// Not in it: a text or a file that is still alive (not its place either: so a server started on the copy takes it again from whoever has it). In it: the names, cards, devices, halves and inboxes, who is in a conversation, and the
// checksums of what has been deleted.
import { DatabaseSync } from 'node:sqlite'; import { existsSync, openSync, closeSync, realpathSync, rmSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
export function copy(from, to) {
  if (existsSync(to)) throw new Error(to + ' is there already'); closeSync(openSync(to, 'wx', 0o600));
  let s, d, left = 0, good = false; const n = {};
  try {
    s = new DatabaseSync(from, { readOnly: true }); d = new DatabaseSync(to); s.exec('PRAGMA busy_timeout=20000; BEGIN'); const all = s.prepare("SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'").all(), tables = all.filter((x) => x.type === 'table');
    if (!s.prepare("SELECT 1 FROM pragma_table_info('blobs') WHERE name='keep'").get()) throw new Error('these are not the data of a home server of this version: it cannot be said what is a text');
    const live = '(t.keep IS 0 AND length(t.data)>0)'; left = s.prepare(`SELECT count(*) AS n FROM blobs t WHERE ${live}`).get().n;
    d.exec(`PRAGMA journal_mode=DELETE; PRAGMA user_version=${Number(s.prepare('PRAGMA user_version').get().user_version)}; BEGIN`);
    for (const t of tables) {
      d.exec(t.sql); const q = `"${t.name.replaceAll('"', '""')}"`, rows = s.prepare(`SELECT * FROM ${q} t` + (t.name === 'blobs' ? ` WHERE NOT ${live}` : '')); let put = null; n[t.name] = 0;
      for (const r of rows.iterate()) { const v = Object.values(r); (put ||= d.prepare(`INSERT INTO ${q} VALUES(${v.map(() => '?').join(',')})`)).run(...v); n[t.name]++; }
    }
    for (const x of all) if (x.type !== 'table') d.exec(x.sql); d.exec('COMMIT'); s.exec('COMMIT');
    const r = d.prepare('PRAGMA integrity_check').get().integrity_check; if (r !== 'ok') throw new Error('the copy is not whole: ' + r); good = true;
  } finally { s?.close(); d?.close(); if (!good) rmSync(to, { force: true }); }
  return { ...n, left };
}
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) { const [from, to] = process.argv.slice(2); if (!to) { console.error('node copy.mjs FROM TO'); process.exit(2); } const { left, ...n } = copy(from, to); console.log('ok ' + Object.entries(n).map((x) => x.join(' ')).join(' ') + ` (left out: ${left} texts and files)`); }
