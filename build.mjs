// One file, chat.html: node build.mjs [homeserver,homeserver [carddirectory [file]]]. With --site FOLDER as well: the page and all that lies beside it, for a web server that only hands out files, and its headers (nginx) in FOLDER.conf. Script and style are pinned in the page's own security policy; http is allowed only to the named servers on this machine.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto'; import { dirname } from 'node:path';
import { NAME, SHORT, COPYRIGHT, LICENCE, SOURCE } from './src/brand/name.mjs';
import { normServers, normCards } from './src/proto.mjs';
const si = process.argv.indexOf('--site'), site = si < 0 ? null : process.argv.splice(si, 2)[1];
const home = normServers((process.argv[2] || 'http://127.0.0.1:8096,http://127.0.0.1:8097').split(',')), cards = normCards(process.argv[3] || 'http://127.0.0.1:8098');
const out = await build({ entryPoints: ['src/app.mjs'], bundle: true, format: 'iife', minify: true, write: false, metafile: true, legalComments: 'none', target: 'es2022' });
// strict, as the source files are: the bundle does not say so by itself, and a name that was never declared would become a global one
const js = '"use strict";' + out.outputFiles[0].text.replace('__HOME__', home.join(',')).replace('__CARDS__', cards).replace('__VERSION__', JSON.parse(readFileSync('package.json', 'utf8')).version), font = readFileSync('src/brand/lexend.woff2').toString('base64'), css = readFileSync('src/app.css', 'utf8').replace('__FONT__', () => `data:font/woff2;base64,${font}`), sha = (s) => createHash('sha256').update(s, 'utf8').digest('base64');
if (js.includes('</script')) throw new Error('the bundle holds </script');
const csp = [`default-src 'none'`, `script-src 'sha256-${sha(js)}'`, `style-src 'sha256-${sha(css)}'`, `img-src 'self' blob: data:`, `font-src data:`, `manifest-src 'self'`, `worker-src 'self'`, `connect-src https: ${[...home, cards].filter((u) => u.startsWith('http://')).join(' ')}`.trim(), `base-uri 'none'`, `form-action 'none'`].join('; ');
// what others have made goes with their notices, last in the page, where they change nothing: each library that is in the bundle, the table of look-alike letters, and the typeface
const libs = [...new Set(Object.keys(out.metafile.inputs).map((f) => /.*node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(f)?.[1]).filter(Boolean))].sort(), texts = new Map(); for (const l of libs) { const t = readFileSync(`node_modules/${l}/LICENSE`, 'utf8').trim(); texts.set(t, [...(texts.get(t) || []), l]); }
const notes = [`${NAME}. ${COPYRIGHT}\n${LICENCE}\nSource code: ${SOURCE} (LICENSE, and NOTICE for the names and the logotype)`, NAME + ' has parts in it that others have made. Their notices:', ...[...texts].map(([t, l]) => l.join(', ') + '\n\n' + t), 'The table of look-alike letters\n\n' + /^\/\*!([^]*?)\*\//.exec(readFileSync('src/confusables.mjs', 'utf8'))[1].trim(), 'The typeface Lexend\n\n' + readFileSync('src/brand/OFL.txt', 'utf8').trim()].join('\n\n\n');
if (/-->|--!>|<!--/.test(notes)) throw new Error('a notice would end the comment');
const html = readFileSync('src/template.html', 'utf8').replaceAll('__NAME__', NAME).replace('__SHORT__', SHORT).replace('__CSP__', () => csp).replace('__STYLE__', () => css).replace('__SCRIPT__', () => js).trimEnd() + `\n<!--\n${notes}\n-->\n`;
const to = process.argv[4] || 'build/chat.html'; mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, html); console.log(`${to} ${Buffer.byteLength(html)} bytes, sha256 ${createHash('sha256').update(html).digest('hex')}`);
if (site) {
  const { FILES } = await import('./src/files.mjs'), { pageMark } = await import('./src/server.mjs'); mkdirSync(site, { recursive: true }); writeFileSync(site + '/chat.html', html); for (const [n, [, data]] of Object.entries(FILES)) writeFileSync(site + n, data);
  // an open page asks with HEAD whether there is a newer one (x-page)
  writeFileSync(site + '.conf', `location = /chat.html { default_type "text/html; charset=utf-8"; types { } etag off; add_header x-page "${pageMark(html)}"; add_header cache-control "no-cache"; add_header x-content-type-options "nosniff"; add_header referrer-policy "no-referrer"; add_header content-security-policy "frame-ancestors 'none'"; add_header x-frame-options "DENY"; add_header strict-transport-security "max-age=31536000"; }\n`
    + Object.entries(FILES).map(([n, [type]]) => `location = ${n} { default_type "${type}"; types { } add_header cache-control "max-age=86400"; add_header x-content-type-options "nosniff"; add_header strict-transport-security "max-age=31536000"; }\n`).join(''));
}
