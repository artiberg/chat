// docs/protocol.md against the program: forms of a card and of a message that the text refuses, U+FEFF among them. node test_textforms.mjs
import { tester, A, B, P, M } from './groups.mjs';
const T = tester(), { lp, u64, H } = P, te = (s) => new TextEncoder().encode(s), BOM = Uint8Array.of(0xef, 0xbb, 0xbf), cat = P.concatBytes;
const me = M.identity(P.randomBytes(32), 'anna@ex.se');
const card = ({ name = te('anna@ex.se'), display = te('Anna'), servers = [te('https://a.example')], tag = te('artichat card 1'), v = 1, kem = me.IKEM.publicKey } = {}) => { const body = lp(tag, u64(v), name, display, M.pkBytes(me.IK.publicKey), kem, lp(...servers)); return lp(body, M.sign(me.IK.secretKey, 'card', body)); };
const takes = (b) => { try { return M.readCard(b); } catch (e) { return null; } };
T.ok(takes(card()), 'a right card is taken');
T.ok(!takes(card({ name: cat(BOM, te('anna@ex.se')) })), 'a name with U+FEFF in front is refused (the text, 6: the name is not equal to norm(name))');
T.ok(!takes(card({ servers: [cat(BOM, te('https://a.example'))] })), 'a server address with U+FEFF in front is refused (the text, 6: in its one form)');
T.ok(!takes(card({ tag: cat(BOM, te('artichat card 1')) })), 'another first part than "artichat card 1" is refused');
{ const c = takes(card({ display: cat(BOM, te('Anna')) })); T.ok(!c || c.display === '\ufeffAnna', 'a display name with U+FEFF is what the card says'); }
T.ok(!takes(card({ servers: [te('https://a.example'), te('https://a.example')] })), 'the same server twice is refused');
T.ok(!takes(card({ servers: [te('https://a.example/')] })), 'a "/" after the address is refused'); T.ok(!takes(card({ servers: [te('https://A.example')] })), 'capital letters in a host are refused'); T.ok(!takes(card({ servers: [te('https://a.example:443')] })), 'port 443 is refused'); T.ok(!takes(card({ v: 0 })), 'version 0 is refused');
T.ok(!takes(card({ display: te('x'.repeat(65)) })), '65 characters are refused'); T.ok(takes(card({ display: te('\u{1f600}'.repeat(64)) })), '64 code points are taken');
{ // a message: the kind, and a JSON body
  const G = P.randomBytes(32), cid = P.randomBytes(32), b = M.box(G, cid, 1), msg = (kind, body, data = new Uint8Array(0), extra = []) => { const m = lp('msg 3', cid, u64(1), b.addr, me.iid, u64(Date.now()), lp(), kind, body, data, ...extra); return P.encrypt(b.key, P.pad(lp(m, M.sign(me.IK.secretKey, 'msg', m))), b.addr); };
  const open = (x) => { try { return M.openMsg(b, x); } catch { return null; } };
  T.ok(open(msg(te('text'), te('hej')))?.body === 'hej', 'a text'); const k = open(msg(cat(BOM, te('text')), te('hej'))); T.ok(!k || k.kind !== 'text', 'a kind that is not "text" byte by byte is not a text'); const t = open(msg(te('text'), cat(BOM, te('hej')))); T.ok(t && t.body === '\ufeffhej', 'a text that begins with U+FEFF is the text that was written');
  T.ok(!open(msg(te('text'), te('hej'), te('x'))), 'data beside a text is refused'); T.ok(open(msg(te('poll9'), te('{}'), te('x')))?.kind === 'poll9', 'an unknown kind may have data');
  T.ok(!open(msg(te('head'), te(JSON.stringify({ by: 'x' })), te('x'))), 'a field "by" in the JSON of a head is refused'); T.ok(!open(msg(te('file'), te(JSON.stringify({ data: 'x' })), te('x'))), 'a field "data" in a small file is refused'); T.ok(!open(msg(te('next'), te(JSON.stringify({ keys: [] })), new Uint8Array(0))), 'a field "keys" in a next is refused');
  const both = open(msg(te('file'), te(JSON.stringify({ name: 'a', type: '', size: 1, key: 'A'.repeat(43), data: 'x', sum: 'A'.repeat(43), at: A })), new Uint8Array(0))); T.ok(!both, 'a file apart (key) with a field "data" in its JSON: refused'); if (both) console.log('   it is taken as', both.body.slice(0, 90), '| bodyOk:', M.bodyOk('file', both.body));
  const nx = open(msg(te('next'), te(JSON.stringify({ g: 2, out: [], again: 1, keys: [] })), new Uint8Array(0))); T.ok(!nx || !M.bodyOk('next', nx.body), 'a next with again and a field "keys": refused');
}
T.end();
