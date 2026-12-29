"""python3 tools/check_vectors.py: recomputes docs/test-values.json from what docs/protocol.md says, with nothing of the program: no file of src/ is read or run.
Needs Python's cryptography and PyNaCl, and the command openssl, 3.5 or later (for ML-DSA and ML-KEM). ristretto255, X-Wing, CPace, Shamir's shares and Binson are written out here."""
import hashlib, hmac, ipaddress, json, re, struct, subprocess, sys, tempfile, unicodedata
from pathlib import Path
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives import serialization
from nacl.bindings import crypto_aead_xchacha20poly1305_ietf_decrypt as xdec, crypto_aead_xchacha20poly1305_ietf_encrypt as xenc
T = json.loads((Path(__file__).resolve().parents[1] / 'docs/test-values.json').read_text()); count = bad = 0; un = bytes.fromhex
def ok(c, what):
    global count, bad
    count += 1
    if not c: bad += 1; print('FAIL', what)
def tries(f, *a):
    try: return f(*a)
    except Exception: return None

# ---------- section 5: building blocks ----------
b = lambda x: x.encode() if isinstance(x, str) else x
lp = lambda *p: b''.join(struct.pack('>I', len(b(x))) + b(x) for x in p)
u64 = lambda x: struct.pack('>Q', x)
H = lambda *p: hashlib.sha256(lp(*p)).digest()
mac = lambda k, *p: hmac.new(k, lp(*p), hashlib.sha256).digest()
def kdf(key, label, info=b'', n=32):
    prk = hmac.new(bytes(32), key, hashlib.sha256).digest(); i = lp('artichat 1', label, info); t = o = b''; c = 1
    while len(o) < n: t = hmac.new(prk, t + i + bytes([c]), hashlib.sha256).digest(); o += t; c += 1
    return o[:n]
def unlp(x, n=None):
    o, at = [], 0
    while at < len(x):
        k, = struct.unpack_from('>I', x, at); at += 4
        if at + k > len(x): raise ValueError('length')
        o.append(x[at:at + k]); at += k
    if n is not None and len(o) != n: raise ValueError('parts')
    return o
def pad(x): n = 4 + len(x); return struct.pack('>I', len(x)) + x + bytes(-n % 256)
def unpad(x):
    k, = struct.unpack_from('>I', x)
    if k > len(x) - 4 or any(x[4 + k:]): raise ValueError('padding')
    return x[4:4 + k]
AEdec = lambda key, box, ad: xdec(box[24:], ad, box[:24], key)
scrypt = lambda pw, salt: hashlib.scrypt(b(pw), salt=b(salt), n=2**17, r=8, p=1, dklen=32, maxmem=2**28)
edpk = lambda seed: Ed25519PrivateKey.from_private_bytes(seed).public_key().public_bytes_raw()
def edok(pk, m, s):
    try: Ed25519PublicKey.from_public_bytes(pk).verify(s, m); return True
    except Exception: return False
W = tempfile.TemporaryDirectory(); N = [0]
def tmp(data): N[0] += 1; f = Path(W.name) / str(N[0]); f.write_bytes(data); return str(f)
def ssl(*a, data=None):
    r = subprocess.run(['openssl', *a], input=data, capture_output=True); return r.stdout if r.returncode == 0 else None
def pqkey(alg, seed): return ssl('genpkey', '-algorithm', alg, '-pkeyopt', 'hexseed:' + seed.hex(), '-outform', 'DER')
raw = lambda der, n: ssl('pkey', '-inform', 'DER', '-pubout', '-outform', 'DER', data=der)[-n:]
OID = {'ml-dsa-65': un('308207b2300b0609608648016503040312038207a100'), 'x': None}                          # SubjectPublicKeyInfo of an ML-DSA-65 key, before its 1952 bytes
def pqok(pk, ctx, m, s):
    f = tmp(OID['ml-dsa-65'] + pk); return ssl('pkeyutl', '-verify', '-rawin', '-pubin', '-keyform', 'DER', '-inkey', f, '-in', tmp(m), '-sigfile', tmp(s), '-pkeyopt', 'context-string:' + ctx) is not None
def verify(pks, label, m, s):
    try: (e, q), (se, sq) = unlp(pks, 2), unlp(s, 2)
    except Exception: return False
    ctx = 'artichat 1 ' + label; return edok(e, lp(ctx, m), se) and pqok(q, ctx, m, sq)
def shake(seed): return hashlib.shake_256(seed).digest(96)
def xwing_pk(seed): x = shake(seed); return raw(pqkey('ML-KEM-768', x[:64]), 1184) + X25519PrivateKey.from_private_bytes(x[64:]).public_key().public_bytes_raw()
def xwing_decaps(ct, seed):
    x = shake(seed); f = tmp(pqkey('ML-KEM-768', x[:64])); out = tmp(b''); ssl('pkeyutl', '-decap', '-keyform', 'DER', '-inkey', f, '-in', tmp(ct[:1088]), '-secret', out); sx = X25519PrivateKey.from_private_bytes(x[64:])
    return hashlib.sha3_256(Path(out).read_bytes() + sx.exchange(X25519PublicKey.from_public_bytes(ct[1088:])) + ct[1088:] + sx.public_key().public_bytes_raw() + b'\\.//^\\').digest()
def encto_open(seed, label, box, pk): ct, c = unlp(box, 2); return AEdec(kdf(xwing_decaps(ct, seed), label, H(ct, pk)), c, b'')
mul2 = lambda a: (a << 1) ^ (0x11b if a & 0x80 else 0)
share2 = lambda R, d: bytes(r ^ mul2(r ^ y) for r, y in zip(R, d))                                          # d = R + a, h = R + 2a

# ---------- ristretto255 (RFC 9496) and CPace ----------
p = 2**255 - 19; Lq = 2**252 + 27742317777372353535851937790883648493; D = -121665 * pow(121666, -1, p) % p; I = pow(2, (p - 1) // 4, p); neg = lambda x: x % p & 1; ab = lambda x: (-x if neg(x) else x) % p
def ratio(u, v):
    r = u * pow(v, 3, p) * pow(u * pow(v, 7, p), (p - 5) // 8, p) % p; c = v * r * r % p; good, flipd, fi = c == u % p, c == -u % p, c == -u * I % p
    if flipd or fi: r = r * I % p
    return good or flipd, ab(r)
IS = ratio(1, (-1 - D) % p)[1]; SQ = ratio((-D - 1) % p, 1)[1]; SQ = SQ if neg(SQ) else -SQ % p            # INVSQRT_A_MINUS_D; SQRT_AD_MINUS_1 is the odd one
def add(P, Q): (x, y, z, t), (X, Y, Z, U) = P, Q; A, B, C, E = (y - x) * (Y - X), (y + x) * (Y + X), 2 * D * t * U, 2 * z * Z; e, f, g, h = B - A, E - C, E + C, B + A; return e * f % p, g * h % p, f * g % p, e * h % p
def times(k, P):
    Q = (0, 1, 1, 0)
    while k: Q = add(Q, P) if k & 1 else Q; P = add(P, P); k >>= 1
    return Q
def elligator(t):
    r = I * t * t % p; u = (r + 1) * (1 - D * D) % p; v = (-1 - r * D) * (r + D) % p; good, s = ratio(u, v); c = -1
    if not good: s = -ab(s * t) % p; c = r
    n = (c * (r - 1) * (D - 1) ** 2 - v) % p; w0, w1, w2, w3 = 2 * s * v, n * SQ, 1 - s * s, 1 + s * s; return w0 * w3 % p, w2 * w1 % p, w1 * w3 % p, w0 * w2 % p
def enc(P):
    x, y, z, t = P; u1, u2 = (z + y) * (z - y) % p, x * y % p; inv = ratio(1, u1 * u2 * u2)[1]; d1, d2 = inv * u1 % p, inv * u2 % p; zi = d1 * d2 * t % p; dn = d2
    if neg(t * zi): x, y, dn = y * I % p, x * I % p, d1 * IS % p
    if neg(x * zi): y = -y % p
    return ab(dn * (z - y)).to_bytes(32, 'little')
def dec(s):
    s = int.from_bytes(s, 'little'); ss = s * s % p; u1, u2 = 1 - ss, 1 + ss; uu = u2 * u2 % p; v = (-(D * u1 * u1) - uu) % p; good, inv = ratio(1, v * uu); dx, dy = inv * u2 % p, inv * inv * u2 * v % p; x = ab(2 * s * dx); y = u1 * dy % p; t = x * y % p
    if s >= p or neg(s) or not good or neg(t) or y == 0: raise ValueError('point')
    return x, y, 1, t
def leb(n): return bytes([n]) if n < 128 else bytes([n & 127 | 128]) + leb(n >> 7)
lv = lambda *q: b''.join(leb(len(x)) + x for x in q); DSI = b'CPaceRistretto255'
def generator(pw, ci, sid): h = hashlib.sha512(lv(DSI, pw, bytes(max(0, 127 - len(lv(pw)) - len(lv(DSI)))), ci, sid)).digest(); f = lambda x: elligator((int.from_bytes(x, 'little') & (2**255 - 1)) % p); return add(f(h[:32]), f(h[32:]))
isk = lambda sid, K, Ya, A, Yb, B: hashlib.sha512(lv(DSI + b'_ISK', sid, K) + lv(Ya, A) + lv(Yb, B)).digest()

# ---------- Binson ----------
def bdec(x, depth=8, values=100_000):
    at = 0; left = values
    def take(n):
        nonlocal at
        if n < 0 or at + n > len(x): raise ValueError('end')
        at += n; return x[at - n:at]
    def num(w):
        v = int.from_bytes(take(1 << w), 'little', signed=True)
        if w and -(1 << (8 << w >> 1) - 1) <= v < 1 << (8 << w >> 1) - 1: raise ValueError('longer than it has to be')
        return v
    def val(t, deep):
        nonlocal left
        left -= 1
        if left < 0: raise ValueError('values')
        if 0x10 <= t <= 0x13: return num(t - 0x10)
        if 0x14 <= t <= 0x16: return take(num(t - 0x14)).decode()
        if 0x18 <= t <= 0x1a: return bytes(take(num(t - 0x18)))
        if t in (0x44, 0x45): return t == 0x44
        if t == 0x46: return ('double', take(8)[::-1].hex())
        if t == 0x42:
            l = []
            if deep >= depth: raise ValueError('deep')
            while (u := take(1)[0]) != 0x43: l.append(val(u, deep + 1))
            return l
        if t == 0x40: return obj(deep)
        raise ValueError('type')
    def obj(deep):
        o, was = {}, None
        if deep >= depth: raise ValueError('deep')
        while (t := take(1)[0]) != 0x41:
            if not 0x14 <= t <= 0x16: raise ValueError('name')
            n = bytes(take(num(t - 0x14)))
            if was is not None and n <= was: raise ValueError('order')
            was = n; k = n.decode(); o[k] = val(take(1)[0], deep + 1)
        return o
    if take(1) != b'\x40': raise ValueError('begin')
    o = obj(0)
    if at != len(x): raise ValueError('after')
    return o
def bnum(t, v): w = next(w for w in range(4) if -(1 << (8 << w) - 1) <= v < 1 << (8 << w) - 1); return bytes([t + w]) + v.to_bytes(1 << w, 'little', signed=True)
def benc(v):
    if v is True or v is False: return b'\x44' if v else b'\x45'
    if isinstance(v, int): return bnum(0x10, v)
    if isinstance(v, str): return bnum(0x14, len(v.encode())) + v.encode()
    if isinstance(v, bytes): return bnum(0x18, len(v)) + v
    if isinstance(v, tuple): return b'\x46' + un(v[1])[::-1]
    if isinstance(v, list): return b'\x42' + b''.join(map(benc, v)) + b'\x43'
    return b'\x40' + b''.join(benc(k) + benc(v[k]) for k in sorted(v, key=lambda k: k.encode())) + b'\x41'
def like(v, t):
    (k, x), = [(k, x) for k, x in t.items() if k != 'length']
    if k == 'int': return type(v) is int and v == int(x)
    if k == 'bytes': return type(v) is bytes and (len(v) == t['length'] and v[:16].hex() + '…' == x if 'length' in t else v.hex() == x)
    if k == 'double': return v == ('double', x)
    if k == 'arr': return type(v) is list and len(v) == len(x) and all(map(like, v, x))
    if k == 'obj': return type(v) is dict and len(v) == len(x) and all(n in v and like(v[n], y) for n, y in x)
    return type(v) is (bool if k == 'bool' else str) and v == x
for e in T['binson']['good']: v = tries(bdec, un(e['hex']), 100); ok(v is not None and like(v, e['value']) and benc(v).hex() == e['hex'], 'Binson: ' + e['about'])
for e in T['binson']['bad'] + T['binson']['badUtf8']: ok(tries(bdec, un(e['hex']), 100) is None, 'Binson, to be refused: ' + e['about'])

# ---------- the values, by name ----------
V = {x['name']: x['text'] if 'text' in x else un(x['hex']) for x in T['values']}; R, name, HU, HU2 = V['R'], V['name'], T['homeServer'], 'https://second.example'; ikseed = kdf(R, 'identity sig'); sigpk = lambda seed: (edpk(kdf(seed, 'sig ed25519')), raw(pqkey('ML-DSA-65', kdf(seed, 'sig ml-dsa-65')), 1952))
e, q = sigpk(ikseed); IK = lp(e, q); kemseed = kdf(R, 'identity kem'); IKEM = xwing_pk(kemseed); iid = H('iid', name, e, q); ds, ds2 = sigpk(V['DS seed']), sigpk(V['DS2 seed']); dev, dev2 = H('device', *ds), H('device', *ds2); c60 = kdf(iid, 'identity code', n=60); block = kdf(R, 'block')
pk = scrypt(unicodedata.normalize('NFKC', V['passcode']), V['passcode salt']); S = V['paper S']; paper = scrypt(S.hex(), 'artichat paper ' + name); line = '|'.join(['artichat1', name, S.hex(), HU + ',' + HU2]); cid = H('cid', iid, V['r']); i = lp(cid, u64(1)); xor = lambda x, y: bytes(s ^ t for s, t in zip(x, y))
box = lambda rcap, wsk: H('box', H('box read', rcap), edpk(wsk)); rcap, wsk = kdf(V['G'], 'box read', i), kdf(V['G'], 'box write', i); kc, fk = V['kc'], V['file key']; addr = box(rcap, wsk)
got = {'IK seed': ikseed, 'IK ed25519 seed': kdf(ikseed, 'sig ed25519'), 'IK ml-dsa seed': kdf(ikseed, 'sig ml-dsa-65'), 'IK ed25519 pk': e, 'IK ml-dsa pk': q, 'IKEM seed': kemseed, 'IKEM pk': IKEM, 'iid': iid, 'identity code': ' '.join(str(int.from_bytes(c60[n:n + 5], 'big') % 100000).zfill(5) for n in range(0, 60, 5)), 'self': kdf(R, 'self'), 'block': block, 'local': kdf(R, 'local'), 'claim': mac(R, 'claim'),
    'device id': dev, 'device id 2': dev2, 'share h': share2(R, V['share d']), 'proof': mac(block, 'blocked', dev2), 'passcode key': pk, 'masked DS seed': xor(V['DS seed'], kdf(pk, 'mask 2', V['passcode nonce'])), 'paper key': paper, 'paper DS seed': kdf(paper, 'paper sig'), 'paper d': kdf(paper, 'paper half', HU), 'paper line': line + '|' + H('paper', line).hex()[:4],
    'cid': cid, 'rcap': rcap, 'rh': H('box read', rcap), 'wsk': wsk, 'wpk': edpk(wsk), 'box address': addr, 'msgkey': kdf(V['G'], 'msg', i), 'cards rcap': kdf(kc, 'cards read'), 'cards wsk': kdf(kc, 'cards write'), 'cards box address': box(kdf(kc, 'cards read'), kdf(kc, 'cards write')), 'file rcap': kdf(fk, 'file read'), 'file wsk': kdf(fk, 'file write'), 'file box address': box(kdf(fk, 'file read'), kdf(fk, 'file write')),
    'ring id': H('ring', V['subscription'], HU)[:16], 'pad': pad(b'hej'), 'H of a blob': H('blob', b'\7' * 40)}
for x in T['values']:
    if x['name'] in got: ok(got[x['name']] == V[x['name']], x['name'])
    elif x['how'] != 'chosen' and x['name'] != 'message id': ok(False, 'not recomputed: ' + x['name'])

# ---------- signatures, cards, encryption, a new device ----------
for s in T['signatures']: ok(verify(un(s['pk']), s['label'], un(s['message']), un(s['signature'])) == s['valid'], 'signature: ' + s['about'])
ok(un(T['signatures'][-1]['message']) == lp(iid, dev2), 'what the word of a block covers')
def host_ok(h):                                                                                             # what the URL parser gives back as it was: four numbers, the short form of IPv6. (xn-- labels are not judged further, as the text says)
    if h.startswith('['): return tries(lambda: '[' + ipaddress.IPv6Address(h[1:-1]).compressed + ']') == h
    if re.fullmatch('[0-9]+|0x[0-9a-f]*', h.rstrip('.').split('.')[-1]): return tries(lambda: str(ipaddress.IPv4Address(h))) == h
    return True
def server_ok(u):                                                                                          # the form of section 6
    m = u.removeprefix('https://'); here = False
    if m == u: m = u.removeprefix('http://'); here = True
    host, _, port = m.partition(':') if not m.startswith('[') else (m[:m.find(']') + 1], ':' if m[m.find(']') + 1:] else '', m[m.find(']') + 2:])
    return m != u and len(u) <= 200 and host.isascii() and host == host.lower() and all(c.isalnum() or c in '.-[]:' for c in host) and host != '' and host_ok(host) and (port.isdigit() and str(int(port)) == port and int(port) < 65536 if ':' in m.replace(host, '', 1) else port == '') and port != ('80' if here else '443') and (not here or host in ('127.0.0.1', 'localhost', '[::1]'))
for s in T['serverAddresses']: ok(server_ok(s['address']) == s['valid'], 'server address: ' + s['address'][:60])
DOTS = '.\u00b7\u0387\u0660\u06d4\u06f0\u2022\u2027\u2219\u22c5\u3002\u30fb\ua4f8'; IGNORE = [(0xad, 0xad), (0x34f, 0x34f), (0x61c, 0x61c), (0x115f, 0x1160), (0x17b4, 0x17b5), (0x180b, 0x180f), (0x200b, 0x200f), (0x202a, 0x202e), (0x2060, 0x206f), (0x3164, 0x3164), (0xfe00, 0xfe0f), (0xfeff, 0xfeff), (0xffa0, 0xffa0), (0xfff0, 0xfff8), (0x1bca0, 0x1bca3), (0x1d173, 0x1d17a), (0xe0000, 0xe0fff)]          # Default_Ignorable_Code_Point, from DerivedCoreProperties.txt
def email(n):
    is_ = lambda c, k: unicodedata.category(c)[0] in k; a, _, d = n.partition('@'); l = d.split('.')
    return len(n.encode('utf-16-le')) <= 160 and not re.search('[\u0300-\u036f]', n) and a != '' and a[0] != '-' and not is_(a[0], 'M') and all(is_(c, 'LNM') or c in "._%+~=&'*/!#$?^`{}-" for c in a) and len(l) > 1 and all(x and is_(x[0], 'LN') and all(is_(c, 'LNM') or c == '-' for c in x) for x in l)
def norm(s):
    nfc = lambda x: unicodedata.normalize('NFC', x); n = nfc(nfc(s).strip(' \t\n\v\f\r\xa0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000').replace('\u0130', 'i').lower())
    if not 1 <= len(n) <= 80 or any(c.isspace() or c in '|,\u2800' or unicodedata.category(c) in ('Cc', 'Cf', 'Cs', 'Co', 'Cn', 'Zl', 'Zp') or any(a <= ord(c) <= z for a, z in IGNORE) for c in n): return None
    if '@' in n: return n if email(n) else None
    return None if re.search(rf'[^\s@]\s?@\s?[^\s@]+[{DOTS}][^\s@]', unicodedata.normalize('NFKC', re.sub('[\uff20\ufe6b\u24d0\u24b6\U0001f150\U0001f170]', '@', n))) else n
for x in T['names']: n = norm(x['in']); ok(n == x['out'] and x['email'] == (n is not None and '@' in n and email(n)), 'name: ' + ascii(x['in'][:40]))
def card(x):
    body, s = unlp(x, 2); tag, v, n, disp, pks, kem, srv = unlp(body, 7); ed, pq = unlp(pks, 2); srv = [y.decode() for y in unlp(srv)]; v, = struct.unpack('>Q', v); n = n.decode()
    f = tmp(un('308204b2300b0609608648016503040402038204a100') + kem[:1184])                                    # ML-KEM-768: openssl checks the coefficients when it reads the key
    if tag != b'artichat card 1' or v < 1 or norm(n) != n or len(disp.decode()) > 64 or not 1 <= len(srv) <= 2 or len(set(srv)) != len(srv) or not all(map(server_ok, srv)) or len(x) > 12_000 or len(kem) != 1216 or ssl('pkeyutl', '-encap', '-pubin', '-keyform', 'DER', '-inkey', f, '-out', tmp(b''), '-secret', tmp(b'')) is None or not verify(pks, 'card', body, s): raise ValueError('card')
    return {'iid': H('iid', n, ed, pq).hex(), 'version': v, 'name': n, 'display': disp.decode(), 'servers': srv}
for x in T['cards']: c = tries(card, un(x['card'])); ok((c is not None and c == {k: x[k] for k in c}) if x['valid'] else c is None, 'card: ' + x['about'])
for x in T['encrypted']: ok(tries(AEdec, un(x['key']), un(x['box']), un(x['ad'])) == un(x['plaintext']), 'decrypted: ' + x['about'])
E = T['encrypted']; ok([x['key'] for x in E[:4]] == [y.hex() for y in (V['msgkey'], V['self'], kdf(b'\x66' * 32, 'card'), kdf(fk, 'file'))] and [x['ad'] for x in E[:4]] == [y.hex() for y in (addr, b'self', b'', lp(u64(0), u64(1)))], 'the keys and the associated data')
m, s = unlp(unpad(un(E[0]['plaintext'])), 2); f = unlp(m, 10); ok(f[0] == b'msg 3' and f[1] == cid and f[2] == u64(1) and f[3] == addr and f[4] == iid and [len(x) for x in unlp(f[6])] == [40] and f[7:] == [b'text', b'Hej!', b''] and H(m) == V['message id'] and verify(IK, 'msg', m, s), 'the message')
first, b64 = m, lambda x: __import__('base64').urlsafe_b64decode(x + '=' * (-len(x) % 4)); kinds = {}
for x in E[4:]:
    m, s = unlp(unpad(un(x['plaintext'])), 2); f = unlp(m, 10); kinds[f[7]] = f[8:]; ok(f[0] == b'msg 3' and f[3] == addr and unlp(f[6]) == [H(first) + f0 for f0 in [unlp(first)[5]]] and verify(IK, 'msg', m, s), 'the message: ' + x['about'])
j = lambda k: json.loads(kinds[k][0]); ok(kinds[b'file'][1] == b'bytes' and j(b'file') == {'name': 'a.txt', 'type': 'text/plain', 'size': 5}, 'data of a file'); ok(kinds[b'card'][0] == b'' and card(kinds[b'card'][1])['version'] == 2, 'data of a card')
h = j(b'head'); ok(sorted(h) == ['box', 'kc', 'list', 'title'] and b64(h['box']) == addr and b64(h['kc']) == kc and kinds[b'head'][1] == un(T['cards'][0]['card']) and b64(h['list'][0][0]) == iid, 'the head'); kk, cc = b64(h['list'][0][1]), pad(kinds[b'head'][1]); key = kdf(kk, 'card'); n24 = H('nonce', key, cc)[:24]; ok(b64(h['list'][0][2]) == H('blob', n24 + xenc(cc, b'', n24, key)), 'h of a card in the list')
ks = unlp(kinds[b'next'][1]); ok(j(b'next') == {'g': 2, 'out': []} and len(ks) == 1, 'a next'); bobseed = kdf(b'\x77' * 32, 'identity kem'); f = unlp(encto_open(bobseed, 'next key', ks[0], xwing_pk(bobseed)), 5); ok(f[0] == addr and f[1] == u64(2) and f[2] == b'\x99' * 32, 'the key in a next, for the one who stays')
x = E[2]; ok(un(x['box'])[:24] == H('nonce', un(x['key']), un(x['plaintext']))[:24] and unpad(un(x['plaintext'])) == un(T['cards'][0]['card']), 'the nonce of a card'); ok(json.loads(unpad(un(E[1]['plaintext'])))['k'] == 'my/display', 'an entry')
sealed = {x['label']: x for x in T['encryptedToPublicKey']}; P = {k: encto_open(un(x['seed']), k, un(x['box']), un(x['pk'])) for k, x in sealed.items()}; ok(all(P[k] == un(x['plaintext']) for k, x in sealed.items()) and un(sealed['ticket']['pk']) == IKEM, 'encrypted to a public key')
for label, n, tag in (('ticket', 9, b'ticket 1'), ('ask', 5, b'ask 1'), ('answer', 5, b'answer 1')): body, s = unlp(P[label], 2); f = unlp(body, n); ok(f[0] == tag and f[1] == cid and verify(IK, label, body, s), 'the ' + label)
f = unlp(P['next key'], 5); ok(f[0] == addr and f[1] == u64(2) and f[2] == b'\x99' * 32 and unlp(f[4]) == [HU.encode()], 'the key of the next generation')
L = {k: v if k == 'digits' else un(v) for k, v in T['link'].items()}; le = lambda x: int.from_bytes(x, 'little'); g = generator(L['digits'].encode(), lp('link', iid), L['sid']); Ya, Yb = enc(times(le(L['ya']), g)), enc(times(le(L['yb']), g)); K1, K2 = enc(times(le(L['ya']), dec(Yb))), enc(times(le(L['yb']), dec(Ya)))
ek = xwing_pk(L['ek seed']); m1 = lp('link 1', L['sid'], Ya, ek); f = unlp(L['m2'], 5); ss = xwing_decaps(f[2], L['ek seed']); k = isk(L['sid'], K1, Ya, b'O', Yb, b'N'); K = kdf(H(k, ss), 'link', H(m1, L['m2'])); ok(enc(g) == L['generator'] and Ya == L['Ya'] and Yb == L['Yb'] and K1 == K2 and k == L['ISK'], 'CPace')
ok(m1 == L['m1'] and f[0] == b'link 2' and f[1] == Yb and f[3] == lp(*ds2) and f[4] == b'phone' and ss == L['ss'] and K == L['K'] and mac(K, 'N') == L['check'] and L['m2 with check'] == lp(*f, L['check']) and unlp(AEdec(kdf(K, 'link last'), L['last word'], b'link 3')) == [R, HU.encode()], 'a new device with 8 digits')

# ---------- requests and answers ----------
# A case signs with 64 bytes ee where a server must have said no before it looks at the signature, or must say that it is wrong.
ops, keys, JUNK = set(), {dev: lp(*ds), dev2: lp(*ds2)}, b'\xee' * 64; bobsig = sigpk(kdf(b'\x77' * 32, 'identity sig')); bobiid = H('iid', 'bob@mail.example', *bobsig); IDS = {iid: IK, bobiid: lp(*bobsig)}; EARLY = {'again', 'noid', 'nodevice', 'wait', 'only', 'sig'}
for x in T['exchanges'] + [y for c in T['cases'] for y in c['exchanges']]:
    what, op = x['about'], x['path'].split('/')[-1]; a = bdec(un(x['answer']['hex'])); r = tries(bdec, un(x['request']['hex'])); ops.add(x['server'] + op); err = a.get('error'); ok(like(a, x['answer']['value']) and benc(a).hex() == x['answer']['hex'] and (x['answer']['status'] == 200) == (err is None) and (x['answer']['status'] == 404) == (err == 'none'), 'the answer: ' + what)
    if 'value' not in x['request']: ok(r is None and err == 'bad', what); continue
    ok(like(r, x['request']['value']) and benc(r).hex() == x['request']['hex'], 'the request: ' + what)
    if 'args' in r:
        pks = r['dpk'] if op == 'register' else keys.get(r['dev']); m = lp(HU, r['c'], op, r['iid'], r['dev'], r['args']); good = r['sig'] != JUNK and verify(pks, 'request', m, r['sig']); ok(good or err == 'sig' or r['sig'] == JUNK and err in EARLY, 'signed by the device: ' + what); args = bdec(r['args'], 3, 1000)
        if op == 'register': ok(r['isig'] == JUNK and err == 'only' or verify(IDS[r['iid']], 'register', lp(HU, r['c'], r['dpk'], r['card']), r['isig']), 'signed by the identity: ' + what)
        elif 'isig' in r: ok(verify(IK, 'owner', m, r['isig']), 'signed by the identity: ' + what)
        if op == 'block': ok((verify(IK, 'blocked', lp(iid, args['dev']), args['word']) or err == 'sig') and args['proof'] == mac(block, 'blocked', args['dev']), 'the word and the proof: ' + what)
        if a.get('half'): ok(len(a['half']) == 1200 and encto_open(b'\x88' * 32, 'half', a['half'], args['E']) == V['share h'], 'the share: ' + what)
        if err == 'blocked': ok(a['proof'] == mac(block, 'blocked', r['dev']) and a['pk'] == IK and verify(a['pk'], 'blocked', lp(iid, r['dev']), a['word']), 'what a blocked device is told')
        if err == 'wait': ok(a['left'] in (3600_000, 7200_000), 'how long to wait: ' + what)
    if op == 'whose': ok(r['sig'] == JUNK and err == 'nodevice' or verify(keys[r['dev']], 'whose', lp(HU, r['c'], r['dev']), r['sig']), what)
    if op == 'append':
        ad = H('box', r['rh'], r['wpk']); ok(all(edok(r['wpk'], lp('artichat append', ad, H('blob', y)), s) for y, s in zip(r['blobs'], r['sigs'])) == (err != 'sig'), 'the signatures of the blobs: ' + what); ok(all(edok(r['wpk'], lp('artichat days', ad, H('blob', y), u64(d[0]), u64(d[1])), d[2]) for y, d in zip(r['blobs'], r['days'])), 'the signatures of the days: ' + what)
    if op == 'poll' and err is None:
        ok(a['day'] == x['now'] // 86_400_000, 'the day: ' + what)
ok(len(ops) == 29 + 5 + 1, f'every operation, and one that is not there: {len(ops)}')
ok({w for x in T['exchanges'] + [y for c in T['cases'] for y in c['exchanges']] if (w := bdec(un(x['answer']['hex'])).get('error'))} == set('version none field bad again sig session noid nodevice blocked wait slow full known only passes mail code old'.split()), 'every error word of 17.4')
print(f'{count - bad} of {count} ok'); sys.exit(1 if bad else 0)
