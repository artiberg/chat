"""The page at an address of its own, which is no home server: a new identity there, and an old one moved there by linking. python e2e_address.py [chromium|webkit]."""
import atexit, json, os, re, shutil, signal, socket, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright
eng = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
def ports():          # free ones: several runs at a time do not meet
    l = [socket.socket() for _ in range(3)]; [s.bind(('127.0.0.1', 0)) for s in l]; r = [str(s.getsockname()[1]) for s in l]; [s.close() for s in l]; return r
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); tmp = tempfile.mkdtemp(); atexit.register(shutil.rmtree, tmp, True); PA, PB, PC = ports(); A, B, CD = (f'http://127.0.0.1:{x}' for x in (PA, PB, PC)); page, log = f'{tmp}/chat.html', f'{tmp}/log'; open(log, 'w').close()
subprocess.run(['node', 'build.mjs', f'{A},{B}', CD, page], cwd=root, check=True, stdout=subprocess.DEVNULL); open(f'{tmp}/clock.mjs', 'w').write("import { readFileSync } from 'node:fs'; const f = Date.now; Date.now = () => { let d = 0; try { d = Number(readFileSync('" + tmp + "/days', 'utf8')); } catch {} return f() + d * 86400_000; };")
def run(*a): x = subprocess.Popen(['node', '--no-warnings', '--import', f'{tmp}/clock.mjs', *a], cwd=root, stdout=subprocess.PIPE, text=True, env=dict(os.environ, ARTICHAT_PAGE=page)); assert 'server' in x.stdout.readline(); return x
one = lambda: run('test/serve-ring.mjs', PA, f'{tmp}/a.db', log); srv = {'a': one(), 'b': run('test/serve-ring.mjs', PB, f'{tmp}/b.db', log), 'c': run('serve-cards.mjs', PC, f'{tmp}/c.db', '--demo')}; n = bad = 0; errs = []
def ok(c, w, d=''):
    global n, bad; n += 1; bad += not c; print('ok  ' if c else 'FAIL', w, '' if c else str(d)[:300], flush=True)
def until(f, s=8):
    end = time.time() + s
    while not f() and time.time() < end: time.sleep(0.05)
    return f()

def pump(q, f, t):          # waits as until() does, but lets the page's events in
    end = time.time() + t
    while not f() and time.time() < end: q.wait_for_timeout(50)
    return f()

import socket, http.server, threading
class Page(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        f = {'/chat.html': (page, 'text/html; charset=utf-8'), '/sw.js': (f'{root}/src/sw.js', 'text/javascript; charset=utf-8')}.get(self.path.split('?')[0])
        if not f: self.send_response(404); self.end_headers(); return
        d = open(f[0], 'rb').read(); self.send_response(200); self.send_header('content-type', f[1]); self.send_header('content-length', str(len(d))); self.end_headers(); self.wfile.write(d)
    do_HEAD = do_GET
web = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Page); threading.Thread(target=web.serve_forever, daemon=True).start(); C = f'http://127.0.0.1:{web.server_port}'
try:
    with sync_playwright() as p:
        b = (p.chromium if eng == 'chromium' else p.webkit).launch()
        def tab(ctx, at): q = ctx.new_page(); q.set_default_timeout(9000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(at + '/chat.html'); return q
        def born(q, mail, name):
            q.click('#new'); q.fill('#name', mail); q.fill('#display', name); q.click('button[type=submit]'); q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden')
        ctx = b.new_context(viewport={'width': 390, 'height': 780}); old = tab(ctx, A); born(old, 'anna@mail.example', 'Anna'); bob = tab(b.new_context(viewport={'width': 390, 'height': 780}), C); born(bob, 'bob@mail.example', 'Bob'); ok(True, 'a new identity at an address that is no home server')
        T = lambda q: q.inner_text('#msgs'); U = lambda f, t=20: pump(bob, f, t)
        def write(q, t): q.fill('#text', t); q.click('#send')
        old.click('#plus'); old.fill('#who', 'bob@mail.example'); old.click('#find'); write(old, 'from the old address'); bob.wait_for_selector('.item'); bob.click('.item'); bob.click('#yes'); bob.wait_for_selector('#msgs >> text=from the old address'); write(bob, 'answer one'); ok(U(lambda: 'answer one' in T(old)), 'they talk')
        # the same browser, as on a telephone: the new address knows nothing of the old one
        new = tab(ctx, C); new.wait_for_selector('#new'); ok(True, 'the new address in the same browser is empty')
        old.click('.back') if old.locator('.back').count() else None; old.click('#me'); old.click('#adddev'); old.wait_for_selector('#devdigits'); d = old.inner_text('#devdigits'); new.click('#link'); new.fill('#name', 'anna@mail.example'); new.fill('#digits', d); new.click('button[type=submit]'); old.click('#devyes')
        new.wait_for_selector('.item'); new.click('.item'); ok(U(lambda: 'from the old address' in T(new) and 'answer one' in T(new)), 'linked: the messages from before are there', T(new))
        write(new, 'from the new address'); ok(U(lambda: 'from the new address' in T(bob)), 'it writes'); write(bob, 'answer two'); ok(U(lambda: 'answer two' in T(new)), 'and hears')
        old.close(); new.click('.back') if new.locator('.back').is_visible() else None; new.click('#me'); new.click('dialog button:has-text("Block")'); new.click('dialog button:has-text("Block for good?")'); ok(U(lambda: 'blocked' in new.inner_text('dialog'), 30), 'the old device is blocked from the new address', new.inner_text('dialog')[:300])
        new.reload(); new.wait_for_selector('.item'); new.click('.item'); write(bob, 'answer three'); ok(U(lambda: 'answer three' in T(new)) and 'from the old address' in T(new), 'opened again: everything is there, and it hears', T(new))
        gone = tab(ctx, A); gone.wait_for_timeout(4000); print('     the blocked page says:', ' / '.join(gone.inner_text('body').split('\n'))[:240]); ok(not errs, 'no errors in the pages', errs); b.close()
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
