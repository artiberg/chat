"""Ten days, on the screen: what is deleted, what was not sent, a clock that is wrong. python e2e_days.py [chromium|webkit]. Own servers on free ports; their clock and the pages' are moved."""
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
try:
    with sync_playwright() as p:
        b = (p.chromium if eng == 'chromium' else p.webkit).launch()
        def person(mail, name):
            c = b.new_context(viewport={'width': 390, 'height': 780}, service_workers='block'); c.add_init_script("{ const f = Date.now; window.__d = Number(localStorage.getItem('d') || 0); Date.now = () => f() + window.__d * 86400000; }"); q = c.new_page(); q.set_default_timeout(8000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.click('#new'); q.fill('#name', mail); q.fill('#display', name); q.click('button[type=submit]')
            q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden'); return q
        anna, bob = person('anna@mail.example', 'Anna'), person('bob@mail.example', 'Bob'); U = lambda f, t=12: pump(anna, f, t); log_ = lambda q: q.inner_text('#msgs')
        def again(q):          # closed and opened, not reload(): the page may be loading itself anew at that moment, and then the browser breaks one of the two off
            q.evaluate("localStorage.setItem('d', '11')"); x = q.context; q.close(); q = x.new_page(); q.set_default_timeout(8000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.wait_for_selector('.item'); q.click('.item'); q.wait_for_selector('#msgs'); return q
        def days(d, *who): open(f'{tmp}/days', 'w').write(str(d)); [q.evaluate(f'window.__d = {d}') for q in who]
        anna.click('#plus'); anna.fill('#who', 'bob@mail.example'); anna.click('#find'); anna.fill('#text', 'day nought'); anna.click('#send'); bob.wait_for_selector('.item'); bob.click('.item'); bob.click('#yes'); bob.wait_for_selector('#msgs >> text=day nought'); ok(anna.locator('#older').count() == 0, 'nothing deleted: nothing is said')
        anna.click('#about'); ok('deleted after ten days' in anna.inner_text('dialog'), 'the rule stands where one looks up who it is'); anna.click('dialog .back, dialog [aria-label="Close"], dialog button:has-text("Close")') if anna.locator('dialog .back, dialog [aria-label="Close"], dialog button:has-text("Close")').count() else anna.keyboard.press('Escape'); anna.wait_for_selector('dialog', state='hidden')
        U(lambda: '· sent' in log_(anna)); days(11); anna, bob = [again(q) for q in (anna, bob)]; ok(U(lambda: 'day nought' not in log_(anna) and 'day nought' not in log_(bob), 40), 'opened again eleven days later: it is gone from both screens', log_(anna)); ok('Older messages have been deleted.' in log_(anna) and 'Older messages have been deleted.' in log_(bob), 'and that is said', log_(bob))
        anna.fill('#text', 'day eleven'); anna.click('#send'); ok(U(lambda: 'day eleven' in log_(bob)), 'one can go on writing')
        anna.evaluate('window.__d = 14'); bob.fill('#text', 'tick'); bob.click('#send'); U(lambda: 'tick' in log_(anna)); anna.fill('#text', 'wrong clock'); anna.click('#send'); ok(U(lambda: 'The clock of this device is 3 days ahead' in anna.inner_text('#talk')) and anna.input_value('#text') == 'wrong clock', 'a clock that is wrong: it says why, and keeps the text', anna.inner_text('#talk')[-200:])
        anna.evaluate('window.__d = 11'); anna.click('#send'); ok(U(lambda: 'wrong clock' in log_(bob)) and 'clock of this device' not in anna.inner_text('#talk'), 'set right: it is sent, and the sentence is gone')
        anna.route('**/v2/**', lambda r: r.abort()); anna.fill('#text', 'long wait'); anna.click('#send'); ok(U(lambda: 'long wait' in log_(anna)) and '· waiting' in log_(anna), 'without a network it waits'); days(23, anna, bob); anna.wait_for_timeout(500); anna.unroute('**/v2/**')
        ok(U(lambda: anna.locator('.unsent').count() == 1, 40), 'after twelve days of waiting it was not sent, and that is said', log_(anna)); ok('long wait' not in log_(bob), 'the other has not seen it'); ok('when they have accepted' not in log_(anna), 'his messages are deleted: nobody says that he has not accepted', log_(anna))
        anna.screenshot(path=os.environ['SHOT']) if os.environ.get('SHOT') else None
        anna.click('.resend') if anna.locator('.resend').count() else None; ok(U(lambda: 'long wait' in log_(bob)) and anna.locator('.unsent').count() == 0 and log_(anna).count('long wait') == 1, 'Send it now: it comes, once', log_(anna)); ok(not errs, 'no errors in the pages', errs); b.close()
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
