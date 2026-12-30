"""A phone that loses its network in the middle: python e2e_lost.py [webkit|chromium]. hole.mjs stands between the pages and the servers: a connection dies without a word, as when a phone goes from one network to another."""
import atexit, base64, os, re, shutil, socket, struct, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright
eng = sys.argv[1] if len(sys.argv) > 1 else 'webkit'
def ports():          # free ones: several runs at a time do not meet
    l = [socket.socket() for _ in range(7)]; [s.bind(('127.0.0.1', 0)) for s in l]; r = [str(s.getsockname()[1]) for s in l]; [s.close() for s in l]; return r
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); tmp = tempfile.mkdtemp(); atexit.register(shutil.rmtree, tmp, True); PA, PB, PC, XA, XB, PH, XH = ports(); A, B, CD, H = (f'http://127.0.0.1:{x}' for x in (PA, PB, PC, PH)); page = f'{tmp}/chat.html'          # H: the page has a server of its own, which is none of the chat's servers
subprocess.run(['node', 'build.mjs', f'{A},{B}', CD, page], cwd=root, check=True, stdout=subprocess.DEVNULL)
src = open(page).read(); assert src.count('connect-src https:') == 1; open(page, 'w').write(src.replace('connect-src https:', f'connect-src https: {H}'))          # (a page on https may ask its own server; one for a trial on http may ask only the chat's)
def run(*a): x = subprocess.Popen(['node', '--no-warnings', *a], cwd=root, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env=dict(os.environ, ARTICHAT_PAGE=page)); assert 'server' in x.stdout.readline(); return x
srv = [run('serve.mjs', XA, f'{tmp}/a.db', A), run('serve.mjs', XB, f'{tmp}/b.db', B), run('serve-cards.mjs', PC, f'{tmp}/c.db', '--demo'), run('serve.mjs', XH, f'{tmp}/h.db', H)]; net = run('test/hole.mjs', f'{PA}:{XA}', f'{PB}:{XB}', f'{PH}:{XH}'); srv.append(net); n = bad = 0; errs = []
def ok(c, w, d=''):
    global n, bad; n += 1; bad += not c; print('ok  ' if c else 'FAIL', w, '' if c else str(d)[:300], flush=True)
def way(w): net.stdin.write(w + '\n'); net.stdin.flush(); assert net.stdout.readline().strip() == w
try:
    with sync_playwright() as p:
        b = getattr(p, eng).launch(); dev = dict(p.devices['iPhone 15' if eng == 'webkit' else 'Pixel 7'])
        def person(mail, name):
            c = b.new_context(**dev); c.add_init_script("Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true })"); q = c.new_page(); q.set_default_timeout(20000); q.on('pageerror', lambda e: errs.append(str(e)));  q.goto(H + '/chat.html')
            q.tap('#new'); q.fill('#name', mail); q.fill('#display', name); q.tap('button[type=submit]'); q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.tap('#mailok'); q.wait_for_selector('dialog', state='hidden'); return q
        def took(f, s=60):
            t = time.time()
            while time.time() - t < s:
                if f(): return round(time.time() - t, 1)
                time.sleep(0.05)
            return None
        anna, bob = person('anna@mail.example', 'Anna'), person('bob@mail.example', 'Bob')
        anna.tap('#plus'); anna.fill('#who', 'bob@mail.example'); anna.tap('#find'); anna.fill('#text', 'hej'); anna.tap('#send'); bob.wait_for_selector('.item'); bob.tap('.item'); bob.tap('#yes'); bob.wait_for_selector('#text'); anna.wait_for_selector('#text'); time.sleep(1.5)
        say = lambda q, w: (q.fill('#text', w), q.tap('#send')); has = lambda q, w: q.locator(f'.m:has-text("{w}")').count() > 0; foot = lambda q, w: q.locator(f'.m:has-text("{w}")').last.inner_text().split('\n')[-1]
        back = lambda: (way('ok'), [q.evaluate("dispatchEvent(new Event('online'))") for q in (anna, bob)])
        way('hole'); say(anna, 'i tunneln'); say(anna, 'och en till'); time.sleep(3); ok(anna.input_value('#text') == '' and 'waiting' in foot(anna, 'i tunneln'), 'one can write without a network, and sees that it waits', foot(anna, 'i tunneln')); ok(not has(bob, 'i tunneln'), 'the network is really gone')
        back(); s = took(lambda: has(bob, 'och en till')); ok(s is not None and s < 6, 'it goes at once when the network is back', s); s = took(lambda: 'sent' in foot(anna, 'och en till')); ok(s is not None and s < 6, 'to both servers', s)
        l = bob.locator('.m').all_inner_texts(); ok(sum('i tunneln' in x for x in l) == 1 and sum('och en till' in x for x in l) == 1 and [i for i, x in enumerate(l) if 'i tunneln' in x] < [i for i, x in enumerate(l) if 'och en till' in x], 'once each, in order', l)
        # ---- Android says 'change' for each new guess of the speed
        if eng == 'chromium':
            anna.evaluate("(() => { const f = fetch; window.__cut = 0; window.fetch = (u, o) => { o.signal?.addEventListener('abort', () => { window.__cut++; }); return f(u, o); }; window.__real = f; })()"); time.sleep(27)          # every poll goes through it now
            anna.evaluate("window.__cut = 0; navigator.connection.dispatchEvent(new Event('change'))"); time.sleep(1); ok(anna.evaluate('window.__cut') == 0, 'another speed cuts nothing off', anna.evaluate('window.__cut')); anna.evaluate("dispatchEvent(new Event('online'))"); time.sleep(1); ok(anna.evaluate('window.__cut') > 0, 'a network that is back does'); anna.evaluate("window.fetch = window.__real; 0")
        # ---- a file in the middle
        big = os.urandom(20_000_000)
        with anna.expect_file_chooser() as fc: anna.tap('#attach')
        fc.value.set_files([{'name': 'stor.bin', 'mimeType': 'application/octet-stream', 'buffer': big}]); anna.wait_for_selector('dialog >> text=stor.bin'); anna.tap('#sendfile'); took(lambda: re.search(r'[1-9]', anna.inner_text('#prog')), 10); q0 = anna.inner_text('#prog'); way('hole'); time.sleep(4); ok(anna.locator('dialog[open]').count() == 1 and re.match(r'[1-9]\d? %', q0), 'the network goes away in the middle of a file', q0)
        back(); took(lambda: anna.inner_text('#prog') != q0, 10); time.sleep(1.1); way('hole'); time.sleep(2); ok(anna.locator('dialog[open]').count() == 1, 'and once more', anna.inner_text('#prog')); back(); s = took(lambda: has(bob, 'stor.bin'), 30); ok(s is not None and s < 20 and anna.locator('dialog[open]').count() == 0, 'the file goes on from there', s)
        with bob.expect_download() as d: bob.evaluate("navigator.canShare = undefined; 0"); bob.locator('#msgs button:has-text("stor.bin")').tap()
        ok(open(d.value.path(), 'rb').read() == big, 'and comes whole')
        # ---- written without a network, and the app closed
        way('hole'); say(anna, 'skrivet i flygplanet'); time.sleep(1.5); ctx = anna.context; anna.close(); t0 = time.time(); anna = ctx.new_page(); anna.on('pageerror', lambda e: errs.append(str(e))); anna.goto(H + '/chat.html', wait_until='commit'); ok(took(lambda: 'by itself' in anna.inner_text('#app'), 12) is not None and time.time() - t0 < 14, 'the page comes without a network, already the second time, and says what it waits for', anna.inner_text('#app')); ok(anna.locator('#over').is_hidden(), 'and does not hold out the button that erases'); time.sleep(6); ok('by itself' in anna.inner_text('#app'), 'it goes on waiting', anna.inner_text('#app')); ok(not has(bob, 'skrivet i flygplanet'), 'what was written has not gone')
        back(); ok(took(lambda: anna.locator('#kept').count() == 1, 6) is not None, 'the page that was kept says that it is'); s = took(lambda: has(bob, 'skrivet i flygplanet'), 30); ok(s is not None and s < 6, 'it opens by itself, and what was written goes', s); ok(took(lambda: anna.locator('.item').count() == 1 and anna.locator('#kept').count() == 0, 12) is not None, 'nothing is said any more about a server that does not answer'); ok(not errs, 'no errors in the pages', errs)
        # ---- the servers never come back
        way('shut'); ctx = anna.context; anna.close(); anna = ctx.new_page(); anna.on('pageerror', lambda e: errs.append(str(e))); anna.goto(H + '/chat.html', wait_until='commit'); anna.wait_for_selector('#never'); time.sleep(6); ok('by itself' in anna.inner_text('#app'), 'servers that refuse are asked again too', anna.inner_text('#app')); way('hole'); time.sleep(5); anna.tap('#never summary'); anna.tap('#over'); anna.wait_for_selector('#sureyes'); time.sleep(6); ok(anna.locator('#sureyes').inner_text() == 'Erase and start over' and 'This erases' in anna.inner_text('#suretext'), 'one can start over, and the page does not change under the hand'); anna.tap('#sureyes'); anna.wait_for_selector('#new'); time.sleep(7); ok(anna.locator('#new').is_visible() and not errs, 'and that is the end of the asking', errs)
        print(f'{n - bad} of {n} ok, {eng}')
finally:
    [x.kill() for x in srv]
sys.exit(1 if bad else 0)
