"""The turn between pages, as a model: every sequence of what the phone, the user and the pages can do, with N pages. No browser.
   python3 test/turn_model.py [N]   the versions one after the other: what each does wrong, with the shortest way there
A page: X closed, L loaded and about to ask, W in line, S stepped out of the line (frozen), O has the turn, M has it and is making an identity, A is answering 'your turn' (saves, then loads again), G let go at a freeze, P was given the turn while it stood still.
World: (pages ((state, frozen, stale)...), who has the lock, the line, who is seen, whose id is stored last)"""
import sys
from collections import deque
N = int(sys.argv[1]) if len(sys.argv) > 1 else 3
VERS = {'main 0f9cc94': set(), '0b47650 ask for the turn': {'ask'}, 'f6129e6 let go at a freeze': {'ask', 'letgo'}, 'turn-line': {'ask', 'letgo', 'line', 'going'}, 'turn-line, but no look at who had it': {'ask', 'letgo', 'line', 'going', 'blind'}}
OWN = 'OMA'
class Fault(Exception): pass
def moves(w, V):
    """(name, is it the pages' own doing, the new world)"""
    pg, lock, line, seen, last = w; out = []
    def world(p=None, st=None, fr=None, stale=None, lock_=lock, line_=line, seen_=seen, last_=last, pages=None):
        q = [list(x) for x in (pages or pg)]
        if p is not None:
            if st is not None: q[p][0] = st
            if fr is not None: q[p][1] = fr
            if stale is not None: q[p][2] = stale
        if lock_ is None and line_:                       # the browser gives a free lock to the first in line, awake or not
            h, line_ = line_[0], line_[1:]; lock_ = h
            if q[h][1]: q[h][0] = 'P'
            else: q[h][0] = 'O'; q[h][2] = False; last_ = h
        return tuple(map(tuple, q)), lock_, line_, seen_, last_
    def fresh(p, **k): return world(p, 'L', False, False, last_=None if last == p else last, **k)      # a new page: a new id
    for p, (st, fr, stale) in enumerate(pg):
        rest = tuple(x for x in line if x != p); free = None if lock == p else lock
        if st == 'X': out.append((f'open {p}', False, fresh(p, seen_=p))); continue
        out.append((f'close {p}', False, world(p, 'X', False, False, lock_=free, line_=rest, seen_=None if seen == p else seen, last_=None if last == p else last)))
        if seen == p: out.append((f'hide {p}', False, world(seen_=None)))
        if fr:
            # wakes: by itself now and then, or because it is seen
            for how, own, s in ((f'wake {p}', False, seen), (f'show {p}', False, p)):
                if st == 'G': out.append((how, own, world(p, 'O', False, lock_=p, seen_=s) if lock is None and (last == p or 'blind' in V) else fresh(p, seen_=s)))
                elif st == 'S': out.append((how, own, fresh(p, seen_=s)))
                elif st == 'P': out.append((how, own, world(p, 'O', False, False, seen_=s, last_=p)))
                else: out.append((how, own, world(p, fr=False, seen_=s)))
            continue
        if seen != p: out.append((f'show {p}', False, world(seen_=p)))
        if st == 'L': out.append((f'{p} asks for the lock', True, world(p, 'O', stale=False, lock_=p, last_=p) if lock is None and not line else world(p, 'W', line_=line + (p,))))
        if st in OWN:
            if lock != p: raise Fault(f'{p} goes on without the turn')
            if stale: raise Fault(f'{p} writes what is old over what another page wrote')
            q = [(a, b, True) if i != p and a in 'OMAGP' else (a, b, c) for i, (a, b, c) in enumerate(pg)]; q = [(a, b, c if a != 'P' else False) for a, b, c in q]
            if tuple(q) != pg: out.append((f'{p} writes', True, world(pages=q)))
        if st == 'O': out.append((f'{p}: Create', False, world(p, 'M')))
        if st == 'M': out.append((f'{p}: created', False, world(p, 'O')))
        if 'ask' in V and st == 'O' and seen not in (None, p) and pg[seen][0] == 'W' and not pg[seen][1]: out.append((f'{seen} asks, {p} answers', True, world(p, 'A')))
        if st == 'A': out.append((f'{p} has saved, loads again', True, fresh(p, lock_=None)))
        if seen != p:                                      # the phone freezes only what is not seen
            if st == 'O' and 'letgo' in V or st == 'A' and 'going' in V: out.append((f'FREEZE {p}', False, world(p, 'G', True, lock_=None)))
            elif st == 'W' and 'line' in V: out.append((f'FREEZE {p}', False, world(p, 'S', True, line_=rest)))
            else: out.append((f'FREEZE {p}', False, world(p, fr=True)))
    return out
def look(V):
    w0 = (tuple(('X', False, False) for _ in range(N)), None, (), None, None); come = {w0: None}; q = deque([w0]); own = {}; faults = {}
    def way(w, extra=()):
        l = list(extra)
        while come[w]: w, n = come[w]; l.append(n)
        return l[::-1]
    while q:
        w = q.popleft()
        try: m = moves(w, V)
        except Fault as e: faults.setdefault(str(e)[2:], way(w)); own[w] = []; continue
        own[w] = [n for _, o, n in m if o]
        for name, _, n in m:
            if n not in come: come[n] = (w, name); q.append(n)
    # the one who is seen must get the turn by what the pages do themselves, whatever stands still (but not from one that is making an identity)
    good = {w for w in come if w[3] is not None and w[0][w[3]][0] in 'OM'}; back = {}
    for w, l in own.items():
        for n in l: back.setdefault(n, []).append(w)
    q = deque(good)
    while q:
        for w in back.get(q.popleft(), ()):
            if w not in good: good.add(w); q.append(w)
    for w in come:                                       # in the order found: the shortest first
        if w[3] is None or w in good: continue
        h = w[1]; k = 'SHUT OUT: ' + ('the turn is with nobody' if h is None else {'M': 'another is making an identity', 'O': 'another has the turn' + (' and stands still' if w[0][h][1] else ''), 'A': 'another was answering, and stands still', 'P': 'the turn went to a page that stands still'}.get(w[0][h][0], w[0][h][0])); faults.setdefault(k, way(w))
    return len(come), faults
for name, V in VERS.items():
    n, f = look(V); print(f'\n{name}: {n} worlds with {N} pages, {len(f)} kinds of fault')
    for k, l in f.items(): print('  -', k, '\n      ' + '; '.join(l))
# what the model must say, else it has gone blind or the rules have changed: today's version has one kind of fault, the one that was chosen; the older ones have more
f = look(VERS['turn-line'])[1]; assert list(f) == ['SHUT OUT: another is making an identity'], f
assert any('stands still' in k for k in look(VERS['f6129e6 let go at a freeze'])[1]) and any('old over' in k for k in look(VERS['turn-line, but no look at who had it'])[1]); print('\nok   the turn, every sequence')
