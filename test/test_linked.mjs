// One text message of 20,000 characters that stops the page each time the conversation is drawn. The function is taken from src/app.mjs as it stands.
import { readFileSync } from 'node:fs';
import { tester } from './world.mjs'; import { bodyOk } from '../src/proto.mjs';
const T = tester(), src = readFileSync(new URL('../src/app.mjs', import.meta.url), 'utf8'), a = src.indexOf('function linked(s'), b = src.indexOf('\n}\n', a) + 2, linked = new Function('el', 'return ' + src.slice(a, b))((t, o, ...k) => ({ t, o, k }));
const time = (f) => { const t = performance.now(); f(); return Math.round(performance.now() - t); };
for (const [name, s] of [['brackets', 'http://' + ')'.repeat(19_993)], ['points', 'http://' + '.'.repeat(19_992) + 'a'], ['many addresses', 'http://a'.repeat(2500)], ['ordinary', 'See https://arti.se/ and more. '.repeat(600).slice(0, 20_000)]]) {
  T.ok(bodyOk('text', s), name + ': a message that is taken in'); const ms = time(() => linked(s)); T.ok(ms < 200, `${name}: linked() in ${ms} ms`);
}
const at = (t) => linked(t).filter((x) => x?.t === 'a').map((x) => x.k[0]).join(' '); for (const [t, w] of [['(see https://arti.se/a).', 'https://arti.se/a'], ['https://sv.wikipedia.org/wiki/Kiruna_(ort), and', 'https://sv.wikipedia.org/wiki/Kiruna_(ort)'], ['https://arti.se/a?!', 'https://arti.se/a'], ['((https://arti.se/x))', 'https://arti.se/x'], ['no address here', '']]) T.ok(at(t) === w, `${t} -> ${at(t)}`);
const n = (t, cut) => linked(t, cut).filter((x) => x?.t === 'a').length; T.ok(n('see https://arti.se/half', true) === 0 && n('see https://arti.se/half', false) === 1 && n('see https://arti.se/whole and', true) === 1, 'an address that may go on after the cut is no link'); T.ok(n('https://arti.se/ '.repeat(200)) === 50 && linked('https://arti.se/ '.repeat(200)).map((x) => x.k?.[0] ?? x).join('') === 'https://arti.se/ '.repeat(200), 'fifty links at most, and all of the text is there');
T.end();
