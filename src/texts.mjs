// How a text is shown so that no text can stop the page. A browser lays out one stretch of text at a time, and the time grows with the square, or worse, of the number of changes in it: of direction, of script, of tabs
// (WebKit, 2000 letters that turn each time: a quarter of a second; 20 000: minutes). So a long text is cut until one asks for the rest, and one that changes often is laid out in pieces.
export const LONG = 2000, CHANGES = 250, WORD = 60, FAR = 10, CHAIN = 8;
/** The beginning of a long text, or null when it is short enough to be shown whole. Not cut in the middle of a sign of two halves. */
export const beginning = (s) => (s.length <= LONG * 1.25 ? null : s.slice(0, LONG).replace(/[\ud800-\udbff]$/, ''));
/** What direction a character has: 0 from the left, also our digits, 1 and 3 from the right (3: Arabic and its neighbours), 2 Arabic numbers; -1: like the one before (spaces, signs), -2: a change by itself (a tab, a mark that turns the direction or closes it, half a flag).
 *  Many scripts from the left cost nothing. A letter or a digit that is taken for a sign does: a Hebrew letter and a \u00b5 in turns, six such texts, stopped Safari for 17 seconds. */
function kind(p, last) {
  if (p === 9 || p === 0x200e || p === 0x200f || p === 0x61c || p >= 0x202a && p < 0x202f || p >= 0x2066 && p < 0x206a || p >= 0x1f1e6 && p <= 0x1f1ff) return -2;
  if (p < 0xc0) return p >= 48 && p <= 57 || p >= 65 && p <= 90 || p >= 97 && p <= 122 || [0xaa, 0xb2, 0xb3, 0xb5, 0xb9, 0xba].includes(p) ? 0 : -1;
  if (p >= 0x300 && p < 0x370) return last ? 0 : -1;          // our marks on our letters are nothing, on others a change
  if (p >= 0x2000 && p < 0x2070 || p >= 0xfe00 && p < 0xfe10) return -1;
  if (p >= 0x600 && p < 0x606 || p >= 0x660 && p < 0x66d && p !== 0x66a || p === 0x6dd || p >= 0x6f0 && p < 0x6fa || p === 0x890 || p === 0x891 || p === 0x8e2 || p >= 0x10d30 && p < 0x10d4a || p >= 0x10e60 && p < 0x10e7f) return 2;
  if (p >= 0x600 && p < 0x900 || p >= 0xfb50 && p < 0xfe00 || p >= 0xfe70 && p < 0xff00) return 3;
  return p >= 0x590 && p < 0x600 || p >= 0xfb1d && p < 0xfb50 || p >= 0x10800 && p < 0x11000 || p >= 0x1e800 && p < 0x1f000 ? 1 : 0;
}
const EVERY = /[\u0483-\u0489]|\p{Script=Inherited}/u, SIGN = /\p{M}/u, FACE = /[\p{Extended_Pictographic}\u{1f3fb}-\u{1f3ff}]/u, HALF = /[\u{1f1e6}-\u{1f1ff}]/u, at = (p) => String.fromCodePoint(p);
/** Where the script of a letter or a mark has its home. Most have 128 places of their own in Unicode; Tibet, Burma, Ethiopia and the Japanese letters have more, or several. */
function home(p) { return p >= 0xf00 && p < 0x1000 ? 'T' : p >= 0x1000 && p < 0x10a0 || p >= 0xa9e0 && p < 0xaa00 || p >= 0xaa60 && p < 0xaa80 ? 'B' : p >= 0x1200 && p < 0x13a0 || p >= 0x2d80 && p < 0x2de0 || p >= 0xab00 && p < 0xab30 ? 'E' : p >= 0x3040 && p < 0x3200 ? 'J' : p >> 7; }
/** What does a mark, or a joiner, cost on the letter b? 0: little, as those of Thai, Hindi, Burmese and others on their own letters (every word there has them), the sign that makes a heart red, and the two marks of Japanese letters: a cut there would be
 *  seen. 1: one that goes on letters of any script. 2: one from another script than the letter's. chain: how many joiners there have been in this row of joined faces: a family has three, two who kiss three. */
function costs(p, b, chain) {
  if (p < 0x300 || p >= 0xfe00 && p < 0xfe10) return 0; if (p === 0x200c || p === 0x200d) return !FACE.test(at(b)) || chain > CHAIN ? 1 : 0; if (p === 0x3099 || p === 0x309a) return home(b) === 'J' ? 0 : 1;
  const c = at(p); return EVERY.test(c) ? 1 : SIGN.test(c) && home(p) !== home(b) ? 2 : 0;
}
/** Would a cut here part a letter from its marks, a face from its colour, or a flag? */
function glued(s, i, from) { const c = at(s.codePointAt(i)); if (HALF.test(c)) { let n = 0; for (let j = i; j > from + 1 && HALF.test(s.slice(j - 2, j)); j -= 2) n++; return n % 2 === 1; } return /[\p{M}\u200c\u200d\udc00-\udfff\u{1f3fb}-\u{1f3ff}]/u.test(c); }
/** Pieces of a text, each with at most CHANGES changes; together they are the text. Cut after a new line if there is one (then nothing is seen of it), else after a space, else where it changes. */
export function pieces(s, most = CHANGES) {
  const out = []; let from = 0, last = 0, n = 0, line = 0, space = 0, word = 0, base = 0, chain = 0, far = 0;
  for (let i = 0; i < s.length; i++) {
    const p = s.codePointAt(i), k = (p === 0x200c || p === 0x200d) && (s.charCodeAt(i - 1) < 0x250 || s.charCodeAt(i + 1) < 0x250) ? -2 : kind(p, last);          // a joiner between two letters is Persian, or a family of faces; beside a point it is neither
    const odd = k === -1 && last && p !== 32 && p !== 10 && p !== 0x200c && p !== 0x200d && s.charCodeAt(i + 1) > 32;          // a sign between letters from the right costs too, when no space comes after it; there are a few in every text: half
    // one long word of letters from the right, or with marks on its letters, costs with the square of its length though nothing changes in it: each such sign after the first WORD of them counts, of marks from another script after the first FAR. No cut between a letter and its marks
    if (p <= 32) word = far = 0; if (p === 0x200d) chain++; else if (s.charCodeAt(i - 1) !== 0x200d && !SIGN.test(at(p)) && !(p >= 0x1f3fb && p <= 0x1f3ff)) chain = 0; const dear = k > 0 ? 1 : costs(p, base, chain), long = dear > 0 && (++word > WORD || dear === 2 && ++far > FAR); if (p < 0x300 || p !== 0x200c && p !== 0x200d && !SIGN.test(at(p))) base = p;
    if (k === -2 || k >= 0 && k !== last || odd || long) { n += k === -2 || k >= 0 && k !== last || long ? 1 : 0.5; if (n > most) { let to = line > from ? line : space > from ? space : i; if (to === i) { while (to > from + 1 && i - to < 40 && glued(s, to, from)) to--; if (glued(s, to, from)) to = i; } out.push(s.slice(from, to)); from = to; i = to - 1; n = last = line = space = word = 0; continue; } if (k >= 0) last = k; }
    if (p > 0xffff) i++; if (p === 10) line = i + 1; else if (p === 32) space = i + 1;
  } out.push(s.slice(from)); return out;
}
// Signs in a text: **bold**, *italic*, `code`, and code between two lines of ```. Only how it is shown; what is sent keeps its signs, and an app that does not know them shows them. What is not surely meant stays as it was written (2*3*4, *.txt, "*foo*").
const FENCE = /^```([A-Za-z0-9_+#.-]{0,20})[ \t]*$/, LANG = /^(|bash|c|conf|console|cpp|cs|css|csv|c\+\+|diff|dockerfile|go|html|ini|java|js|json|jsx|kotlin|log|md|markdown|mjs|php|plaintext|powershell|py|python|rb|ruby|rust|sh|shell|sql|swift|text|toml|ts|tsx|txt|xml|yaml|yml|zsh|javascript|typescript)$/i, KEPT = /https?:\/\/[\x21-\x7e]+|(?<![\p{L}\p{N}`\\])`(?![\s`])([^`\n]*[^`\s])`(?![`\p{L}\p{N}])/gu, MOST = 300, FEW = 40;
/** The code blocks of a text and what stands between them: [{ code, s }]. cut: more follows, so a block that is not closed goes on. A block is never empty. A word after the three signs is left out when it names a language; any other is the block's first line, for what is written must be read. */
export function blocks(s, cut = false) {
  if (!s.includes('```')) return [{ code: false, s }]; const out = [], l = s.split('\n'); let from = 0, open = -1, n = 0; const text = (to) => { if (to > from) out.push({ code: false, s: l.slice(from, to).join('\n') }); };
  const code = (to) => { const w = FENCE.exec(l[open])[1], b = l.slice(open + 1, to).join('\n'); if (!b.trim()) return false; text(open); out.push({ code: true, s: LANG.test(w) ? b : w + '\n' + b }); from = to + 1; n++; return true; };
  for (let i = 0; i < l.length && n < MOST; i++) if (open < 0 ? FENCE.test(l[i]) : /^```[ \t]*$/.test(l[i])) open = open < 0 || !code(i) ? i : -1;
  if (!(cut && open >= 0 && n < MOST && code(l.length))) text(l.length); return out;
}
/** A text without code blocks -> strings, and { k: 'strong', 'em' or 'code', s: the same again }. An opening sign stands first in a word and a closing one last, both in one line, and between them there is no other of its kind. Inside an address or code there are no signs. */
export function signs(s) {
  const runs = [], web = [], code = []; if (/[*`]/.test(s)) { for (const m of s.matchAll(KEPT)) { let e = m[0].length; if (m[1]) { if (code.length < MOST) { code.push([m.index, m.index + e]); web.push(code.at(-1)); } continue; } while (e && '*.,;:!?\'")]}'.includes(m[0][e - 1])) e--; web.push([m.index, m.index + e]); } let w = 0; for (const m of s.matchAll(/\*+/g)) { while (w < web.length && web[w][1] <= m.index) w++; if (!(w < web.length && web[w][0] <= m.index)) runs.push([m.index, m[0].length]); } }
  const quoted = (i, n) => /["'`]/.test(s[i - 1]) && s[i - 1] === s[i + n], opens = ([i, n]) => !(/["']/.test(s[i - 1]) && (n === 1 || s[i + n] === '/')) && !quoted(i, n) && /^$|[\s([{"'\u201c\u201d\u2018\u2019\u201e\u00ab\u00bb\u2013\u2014]/.test(s.slice(Math.max(0, i - 1), i)) && (n === 2 ? /^(?!\/\*)[^\s]/ : /^[^\s./\\,;:!?)\]}=+|&]/).test(s.slice(i + n, i + n + 2)), shuts = ([i, n]) => !quoted(i, n) && !/\s/.test(s[i - 1] ?? ' ') && /^$|[\s.,;:!?)\]}"'\/\u201c\u201d\u2018\u2019\u00ab\u00bb\u2026\u2013\u2014-]/.test(s.slice(i + n, i + n + 1));
  let left = MOST; const next = {}; for (let r = runs.length - 1, a = { 1: -1, 2: -1 }; r >= 0; r--) { next[r] = a[runs[r][1]] ?? -1; if (runs[r][1] < 3) a[runs[r][1]] = r; }
  let k = 0; const plain = (out, from, to) => { for (; k < code.length && code[k][0] < to; k++) { const [a, z] = code[k]; if (a > from) out.push(s.slice(from, a)); out.push({ k: 'code', s: [s.slice(a + 1, z - 1)] }); from = z; } if (to > from) out.push(s.slice(from, to)); };
  const part = (from, to, r, end, not) => { const out = []; let at = from; for (; r < end; r++) { const [i, n] = runs[r], z = n < 3 && n !== not ? next[r] : -1; if (!left || z < 0 || z >= end || !opens(runs[r]) || !shuts(runs[z]) || s.slice(i, runs[z][0]).includes('\n') || n === 1 && !/[^\s!-/:-@[-`{-~]/.test(s.slice(i, runs[z][0]))) continue; left--; plain(out, at, i); out.push({ k: n === 2 ? 'strong' : 'em', s: part(i + n, runs[z][0], r + 1, z, n) }); at = runs[z][0] + n; r = z; } plain(out, at, to); return out; };
  return part(0, s.length, 0, runs.length, 0);
}
/** Has a text so few changes of direction that its signs can be shown? A browser needs seconds for sixty short texts that change often as soon as a part of them is bold (WebKit). Code blocks do not count: they have no signs. */
export const calm = (l) => pieces(l.filter((x) => !x.code).map((x) => x.s).join('\n'), FEW).length === 1;
/** The words alone, for one line in a list. */
export const bare = (s) => { const w = (l) => l.map((x) => (typeof x === 'string' ? x : w(x.s))).join(''); return blocks(s, true).map((x) => (x.code ? x.s : w(signs(x.s)))).join('\n'); };
