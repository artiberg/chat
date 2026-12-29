// How a text is shown so that no text can stop the page. A browser lays out one stretch of text at a time, and the time grows with the square, or worse, of the number of changes in it: of direction, of script, of tabs
// (WebKit, 2000 letters that turn each time: a quarter of a second; 20 000: minutes). So a long text is cut until one asks for the rest, and one that changes often is laid out in pieces.
export const LONG = 2000, CHANGES = 250;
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
/** Pieces of a text, each with at most CHANGES changes; together they are the text. Cut after a new line if there is one (then nothing is seen of it), else after a space, else where it changes. */
export function pieces(s) {
  const out = []; let from = 0, last = 0, n = 0, line = 0, space = 0;
  for (let i = 0; i < s.length; i++) {
    const p = s.codePointAt(i), k = (p === 0x200c || p === 0x200d) && (s.charCodeAt(i - 1) < 0x250 || s.charCodeAt(i + 1) < 0x250) ? -2 : kind(p, last);          // a joiner between two letters is Persian, or a family of faces; beside a point it is neither
    const odd = k === -1 && last && p !== 32 && p !== 10 && p !== 0x200c && p !== 0x200d && s.charCodeAt(i + 1) > 32;          // a sign between letters from the right costs too, when no space comes after it; there are a few in every text: half
    if (k === -2 || k >= 0 && k !== last || odd) { n += odd ? 0.5 : 1; if (n > CHANGES) { const to = line > from ? line : space > from ? space : i; out.push(s.slice(from, to)); from = to; i = to - 1; n = last = line = space = 0; continue; } if (k >= 0) last = k; }
    if (p > 0xffff) i++; if (p === 10) line = i + 1; else if (p === 32) space = i + 1;
  } out.push(s.slice(from)); return out;
}
