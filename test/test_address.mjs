// What may be a name, and that a name is always read again as itself (normName).
import { tester } from './world.mjs'; import * as M from '../src/proto.mjs'; const T = tester(), n = (x) => { try { return M.normName(x); } catch { return 'no'; } };
T.ok(n('\u0130nfo@Ex.se') === 'info@ex.se' && n(' Info@ex.se ') === 'info@ex.se', 'the capital letter that a Turkish phone begins with'); T.ok(n('Kalle') === 'kalle' && n('å\u0308') !== 'no' && n('A\u030a@ex.se') === 'å@ex.se', 'plain names, and letters in two parts');
T.ok(['bob\u3164@ex.se', 'b\u115fob@ex.se', 'bob\ufe0f@ex.se', 'bob\u034f', 'bo\u2800b', 'bob@ex.se\u201aconfirmed', 'bob@', 'a@b@c.se'].every((x) => n(x) === 'no'), 'no letter that cannot be seen, and an @ only in an address');
let bad = [], many = 0; for (let c = 33; c < 0x32000; c++) for (const x of ['a' + String.fromCodePoint(c) + 'b@ex.se', 'a' + String.fromCodePoint(c)]) { const y = n(x); if (y === 'no') continue; many++; if (n(y) !== y) bad.push(c.toString(16)); } T.ok(!bad.length && many > 100_000, `every name that is taken is read again as itself (${many} of them) ${bad.slice(0, 5)}`);
T.end();
