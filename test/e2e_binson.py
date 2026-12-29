"""src/binson.mjs in a browser: python3 e2e_binson.py ENGINE. The values of binson-values.json both ways, the refused ones, and what engines could do in different ways."""
import json, os, sys
from playwright.sync_api import sync_playwright
H = os.path.dirname(os.path.abspath(__file__)); read = lambda p: open(os.path.join(H, p), encoding="utf-8").read()
JS = """async ([src, V]) => { const { encode, decode, Double } = await import(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))), D = { double: true }, wrong = [];
const un = (h) => Uint8Array.from(h.match(/../g) || [], (x) => parseInt(x, 16)), hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const make = (v) => { const [[k, x]] = Object.entries(v); if (k === 'int') { const i = BigInt(x); return Number.isSafeInteger(Number(i)) ? Number(i) : i; } if (k === 'bytes') return un(x); if (k === 'double') return new Double(BigInt('0x' + x)); if (k === 'arr') return x.map(make);
  if (k === 'obj') { const o = Object.create(null); for (const [a, b] of [...x].reverse()) o[a] = make(b); return o; } return x; };
const refused = (f) => { try { f(); return false; } catch (e) { return e.message.startsWith('Binson: '); } };
for (const g of V.good) { if (hex(encode(make(g.value), D)) !== g.hex) wrong.push('written: ' + g.about); if (hex(encode(decode(un(g.hex), D), D)) !== g.hex) wrong.push('read: ' + g.about); }
for (const b of [...V.bad, ...V.badUtf8]) if (!refused(() => decode(un(b.hex), D))) wrong.push('taken: ' + b.about);
for (const x of ['a\\ud800', '\\udc00a', null, 1.5]) if (!refused(() => encode({ x }))) wrong.push('written: ' + x); if (new Double(NaN).bits !== 0x7ff8000000000000n) wrong.push('NaN'); return [V.good.length + V.bad.length + V.badUtf8.length, wrong]; }"""
with sync_playwright() as p:
    b = getattr(p, sys.argv[1]).launch(); n, wrong = b.new_page().evaluate(JS, [read("../src/binson.mjs"), json.loads(read("binson-values.json"))]); b.close()
for w in wrong: print("FAIL", w)
print("%s: %d values, %d wrong" % (sys.argv[1], n, len(wrong))); sys.exit(1 if wrong or n < 100 else 0)
