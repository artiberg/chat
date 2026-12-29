// Names someone else chose, made safe to show, and a key under which names that look the same are equal
// (SPEC 6, Names). Its own module so tests can import it.
import { CONFUSABLES } from './confusables.mjs';

// Characters that are invisible or steer the text around them: controls, format characters (direction marks and
// overrides, isolates, zero-width characters, tags), line and paragraph separators, private use, lone surrogates, and
// what Unicode calls default-ignorable (Hangul fillers, variation selectors, CGJ). An earlier version removed only C0/C1 controls
// and the direction characters, from quotes only; a contact's name went into the alarm's own sentence whole, so a name
// ending in U+202E turned the rest of the paragraph around.
const DROP = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu;
// a name as this device keeps and shows it: NFC, without the characters above, one plain space for any run of spaces
// (the Braille blank counts as one), at most 64 characters; empty becomes "(no name)"
export function cleanName(s) {
  const n = String(s).normalize('NFC').replace(DROP, '').replace(/[\p{Zs}\u2800]+/gu, ' ').trim();
  return n === '' ? '(no name)' : n;
}
// text someone else wrote, for a box apart from the alarm's own sentence: the same characters, the Braille blank and
// line breaks become spaces
// cut by code points, not UTF-16 units: 199 characters and an emoji ended in a lone surrogate. The first
// cut (2*max units) only bounds the work on a huge text and never splits one of the first max code points.
export const cleanQuote = (s, max = 200) => [...String(s).slice(0, 2 * max).replace(DROP, ' ').replace(/[\r\n\t\u2800]/g, ' ')].slice(0, max).join('');
// a name inside a sentence: first-strong isolate ... pop directional isolate, so a name in a right-to-left script
// cannot move the words and digits around it (a cleaned name has no isolates of its own that could close it early)
export const iso = (name) => '\u2068' + name + '\u2069';

// Names that look the same: each character that Unicode's confusables table says looks like ASCII letters or digits
// becomes them, before NFKD (which turns Greek lunate sigma, like c, into a final sigma), and again after NFKD and the
// removal of marks and spaces; before lowercasing (Greek capital Η looks like H, small η like n), and again after; i
// and l count as one letter. Earlier there was a hand-made list of 66 letters, which missed
// Cyrillic һ, Ү, ԝ, Greek ϲ, Ϳ, Armenian օ, Cherokee and Lisu capitals, script g, and rn for m. Still
// not every look-alike (two letters for one, other scripts): the identity code decides.
const map = (s) => [...s].map((c) => CONFUSABLES.get(c) ?? c).join('');
/** Signs that are no @ and look like one: the wide and the small one, the a in a circle or a box. (Not the letter A that flags are made of.) */
const AT = /[\uff20\ufe6b\u24d0\u24b6\u{1f150}\u{1f170}]/gu, DOTS = '.\\u00b7\\u0387\\u0660\\u06d4\\u06f0\\u2022\\u2027\\u2219\\u22c5\\u3002\\u30fb\\ua4f8';
/** Does it look like an address: something, an @, and a word with a dot in it? "Fika @Kiruna" does not. */
export const likeAddress = (n) => new RegExp(`[^\\s@]\\s?@\\s?[^\\s@]+[${DOTS}][^\\s@]`, 'u').test(cleanName(n).replace(AT, '@').normalize('NFKC'));
export const nameKey = (n) => map(map(map(cleanName(n)).normalize('NFKD').replace(/[\p{Mn}\s]/gu, '')).toLowerCase()).toLowerCase()
  .replace(/i/g, 'l');
/** The name of a device, or of a person, as it is kept: at most so long, and no half of a character where it was cut. */
export const labelOf = (x, none = 'Device', most = 60) => String(x || none).slice(0, most).replace(/\p{Cs}/gu, '');
