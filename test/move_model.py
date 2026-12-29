"""Moving between home servers (SPEC 9) in small, and EVERY order of events, not the ones somebody thought of. python3 move_model.py [moves] [-FAULT ...]          one move: 30 s; more grow fast, so: python3 move_model.py 3 walk=60 (random ways for 60 s)
Two devices of one person, three pairs of servers (0, 1, 2; a pair is one place here). A device moves everybody, answers yes or no, goes to sleep, wakes; and does by itself: hear at its
servers, put its half there, tend a place it has left. After every reachable state all are woken and left alone until nothing more happens. Then it must hold:
  one     both are at the same place
  half    each has a half there that fits its own
  empty   when no question stands, no other place has a half
  quiet   it comes to rest (nobody moves anybody back and forth)
and at no time: a question to the one who moved last by its own hand and has heard of nothing newer.
Each mend can be taken away (-session -follow -heal; -noted with 2 moves), to see that the model would have found the fault."""
import sys
from collections import deque
OFF = {a[1:] for a in sys.argv[1:] if a.startswith('-')}; N = next((int(a) for a in sys.argv[1:] if a.isdigit()), 3); P = range(3); D = range(2)
# device: (card, home, own, sess, awake, left); card = (version, by, place, the places it has been at, as bits: my devices tell each other of them); left: the same bits, by its own memory; own[p]: 0 nothing, 1 a half seen to fit, 2 only a try; sess[p]: an open session. place: (card, halves of both)
def start(): c = (1, 0, 0, 1); d = (c, 0, (1, 0, 0), (1, 0, 0), 1, 1); return ((d, d), ((c, (1, 1)), (None, (0, 0)), (None, (0, 0))), 0)
def put(t, i, v): return t[:i] + (v,) + t[i + 1:]
def learn(dev, c):
    card, home, own, sess, aw, left = dev
    if c is None or c <= card: return dev
    left = c[3] if 'noted' in OFF else left | c[3] | card[3]                                         # where I was myself, also when another's move at the same time won
    if c[2] != card[2] and 'session' not in OFF: own = tuple(2 if p == c[2] and own[p] else own[p] for p in P)
    return (c, home, own, sess, aw, left)
def auto(s, i):
    """what device i does by itself, each step alone -> new states"""
    ds, ps, k = s; dev = ds[i]; card, home, own, sess, aw, left = dev; at = card[2]; out = []
    if not aw: return out
    def res(dev2, ps2=ps): out.append((put(ds, i, dev2), ps2, k))
    pc, h = ps[at]
    if pc and pc > card: res(learn(dev, pc))                                                   # hears of a newer card at its servers
    if pc is None or pc < card: res(dev, put(ps, at, (card, h)))                               # brings its own there
    if not sess[at] or (own[at] != 1 and 'session' not in OFF):                                # a session at home begins with a look at the half
        res((card, home, put(own, at, 1), put(sess, at, 1), aw, left), put(ps, at, (ps[at][0], put(h, i, 1))))
    if own[at] == 1 and not h[i] and 'heal' not in OFF: res((card, home, put(own, at, 2), sess, aw, left))      # sees in the list that its half is gone
    for p in P:                                                                                # places it has left
        if p == at or not left >> p & 1: continue
        pc, h = ps[p]
        if pc is None and not any(h): continue                                                 # moved on before anybody was known there
        pc = pc or (0,)
        if not sess[p]: res((card, home, own, put(sess, p, 1), aw, left)); continue
        if pc > card and 'follow' not in OFF: res(learn(dev, pc)); continue
        if home != at:
            if pc < card: res(dev, put(ps, p, (card, h)))
            continue
        if pc < card: res(dev, put(ps, p, (card, h)))
        go = tuple(0 if h[j] and ps[at][1][j] else h[j] for j in D)
        if go != h: res(dev, put(ps, p, (ps[p][0], go)))
        if own[p] and own[at] == 1: res((card, home, put(own, p, 0), sess, aw, left))
    return out
def hand(s, i):
    ds, ps, k = s; card, home, own, sess, aw, left = ds[i]; at = card[2]; out = []
    def res(n, d): out.append((n, (put(ds, i, d), ps, k + 1)))
    if aw:
        if k < N:
            for p in P:
                if p != at: c = (card[0] + 1, i, p, card[3] | 1 << p); d = learn(ds[i], c); res(f'{i} moves to {p}', (c, p, *d[2:]))
        if home != at and k < N + 1:
            c = (card[0] + 1, i, home, card[3]); d = learn(ds[i], c); res(f'{i} says no', (c, home, *d[2:]))
        if home != at: out.append((f'{i} says yes', (put(ds, i, (card, at, own, sess, aw, left)), ps, k)))
        out.append((f'{i} sleeps', (put(ds, i, (card, home, own, (0, 0, 0), 0, left)), ps, k)))
    elif any(own[p] and ps[p][1][i] for p in P): out.append((f'{i} wakes', (put(ds, i, (card, home, own, sess, 1, left)), ps, k)))
    return out
def rest(s):
    s = (tuple((*d[:4], 1, d[5]) for d in s[0]), *s[1:])
    for _ in range(200):
        n = next((x for i in D for x in auto(s, i)), None)
        if n is None: return s
        s = n
    return None
def wrong(s):
    r = rest(s)
    if r is None: return 'quiet'
    a, b = r[0]; at = a[0][2]
    if a[0] != b[0]: return 'one'
    if r[1][at][1] != (1, 1) or a[2][at] != 1 or b[2][at] != 1: return 'half'
    if a[1] == at == b[1] and any(any(r[1][p][1]) for p in P if p != at): return 'empty'
    for i in D:
        if r[0][i][0][1] == i and r[0][i][1] != at and r[0][i][0][0] > 1: return 'asked of its own'
s0 = start(); seen = {s0: None}; q = deque([s0]); bad = {}
walk = next((int(a[5:]) for a in sys.argv[1:] if a.startswith('walk=')), 0)
if walk:
    import random, time
    end = time.time() + walk; n = 0; ok = set()
    while time.time() < end and not bad:
        s = s0; way = []
        for _ in range(60):
            h = [x for i in D for x in hand(s, i)]; a = [(f'({i})', x) for i in D for x in auto(s, i)]; what, s = random.choice(h if h and (not a or random.random() < .25) else a); way.append(what); n += 1
            if s in ok: continue
            w = wrong(s)
            if w: bad[w] = way; print('FAIL', w + ':', ', '.join(way)); break
            ok.add(s)
    print(f"{'FAIL' if bad else 'ok  '} the move, {N} moves by hand, random ways: {n} steps, {len(ok)} states"); sys.exit(bool(bad))
while q:
    s = q.popleft(); w = wrong(s)
    if w and w not in bad:
        way = []; x = s
        while seen[x]: x, what = seen[x]; way.append(what)
        bad[w] = way[::-1]
        if OFF: break
    for what, n in [(f'({i})', x) for i in D for x in auto(s, i)] + [x for i in D for x in hand(s, i)]:
        if n not in seen: seen[n] = (s, what); q.append(n)
for w, way in bad.items(): print('FAIL', w + ':', ', '.join(way))
print(f"{'FAIL' if bad else 'ok  '} the move, {N} moves by hand, every order: {len(seen)} states" + (f", without {' '.join(sorted(OFF))}" if OFF else '')); sys.exit(bool(bad))
