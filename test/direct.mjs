// For tests without HTTP: a request to a Server or Cards object goes through the same bytes, the same limits and the same table as over the net.
import { encode, decode } from '../src/binson.mjs';
import { DEPTH } from '../src/wire.mjs';
/** -> the answer as the app gets it, or an Error with .code and .more */
export async function direct(server, op, body, ip = 'here') {
  const t = server.constructor.table[op], q = { depth: DEPTH, size: t?.size ?? 1e6, values: t?.values ?? 1e5 }, most = { depth: DEPTH, size: 20e6, values: 1e6 }; let o;
  try { o = await server.handle(op, decode(encode(body, most), q), ip); } catch (e) {
    if (!e.code && !/^Binson: /.test(e.message)) throw e; throw Object.assign(new Error(e.message), { code: e.code || 'bad', more: decode(encode(e.more || {})) });
  }
  o = decode(encode(o, most), most); const w = t.a(o); if (w) throw new Error(`the answer to ${op} does not fit the table: ${w}`); return o;
}
