"""What a person calls themselves proves nothing: the address stands in the head of the chat, a name that looks like an address is not shown, a change of name is told. And a long text cannot stop the page. python e2e_called.py [chromium|webkit]; SHOTS=FOLDER for pictures."""
import atexit, json, os, re, shutil, signal, socket, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright
eng = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
def ports():          # free ones: several runs at a time do not meet
    l = [socket.socket() for _ in range(3)]; [s.bind(('127.0.0.1', 0)) for s in l]; r = [str(s.getsockname()[1]) for s in l]; [s.close() for s in l]; return r
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); tmp = tempfile.mkdtemp(); atexit.register(shutil.rmtree, tmp, True); PA, PB, PC = ports(); A, B, CD = (f'http://127.0.0.1:{x}' for x in (PA, PB, PC)); page, log = f'{tmp}/chat.html', f'{tmp}/log'; open(log, 'w').close()
page2 = f'{tmp}/new.html'; [subprocess.run(['node', 'build.mjs', h, CD, f], cwd=root, check=True, stdout=subprocess.DEVNULL) for h, f in ((f'{A},{B}', page), (f'{B},{A}', page2))]; first = open(page).read()          # two versions with different scripts
def run(*a): x = subprocess.Popen(['node', '--no-warnings', *a], cwd=root, stdout=subprocess.PIPE, text=True, env=dict(os.environ, ARTICHAT_PAGE=page)); assert 'server' in x.stdout.readline(); return x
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
def put(f): open(page + '.t', 'w').write(f); os.replace(page + '.t', page)

SH = os.environ.get('SHOTS')
def shot(q, w): q.screenshot(path=f'{SH}/{eng}-{w}.png') if SH else None
try:
    with sync_playwright() as p:
        b = (p.chromium if eng == 'chromium' else p.webkit).launch()
        def new(a, n):
            q = b.new_context(viewport={'width': 390, 'height': 780}).new_page(); q.set_default_timeout(8000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.click('#new'); q.fill('#name', a); q.fill('#display', n); q.click('button[type=submit]')
            q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden'); return q
        def find(q, a, t): q.click('#plus'); q.fill('#who', a); q.click('#find'); q.wait_for_selector('#text'); say(q, t)
        def say(q, t): q.fill('#text', t); q.click('#send')
        def call(q, n): q.click('.back'); q.click('#me'); q.click('details:has(#mydisplay) > summary'); q.fill('#mydisplay', n); q.locator('dialog button:visible', has_text='Save').first.click(); q.wait_for_timeout(300); q.evaluate("document.querySelector('dialog').close()"); q.click('.item')
        head = lambda q: q.inner_text('#talk .top').replace('\u2068', '').replace('\u2069', '')
        anna, bob, eve = new('anna@mail.example', 'Anna'), new('bob@mail.example', 'Bob'), new('eve@mail.example', 'Eve'); find(anna, 'bob@mail.example', 'hello'); ok(pump(anna, lambda: 'bob@mail.example, confirmed' in head(anna), 8), 'the address stands under the name, with what is known of it', head(anna)); shot(anna, '1-head'); anna.click('.back')
        find(eve, 'anna@mail.example', 'I am Eve'); anna.click('.item:has-text("Eve")'); anna.wait_for_selector('#known.good'); anna.click('#yes'); anna.wait_for_selector('.m >> text=I am Eve'); ok('eve@mail.example, confirmed' in head(anna) and not anna.locator('.renamed').count(), 'Eve, accepted', head(anna))
        for k, name in enumerate(('bob@mail.example', 'bob\uff20mail.example')):
            call(eve, name); say(eve, f'write here {k}'); anna.wait_for_selector(f'.m >> text=write here {k}'); ok(pump(anna, lambda: anna.locator('.renamed').count() == 1, 8) and 'bob' not in head(anna) and 'eve@mail.example' in head(anna), 'she calls herself ' + name + ': the head shows her own address', head(anna)); ok('bob' not in anna.inner_text('.item:has-text("write here")') if anna.locator('.item:has-text("write here")').is_visible() else True, 'and the list too')
        bar = anna.inner_text('.renamed'); ok('has changed name' in bar and 'eve@mail.example' in bar and 'Eve' in bar, 'that she changed her name is told, and from what', bar); shot(anna, '2-renamed')
        call(eve, 'B\u043eb'); say(eve, 'third'); anna.wait_for_selector('.m >> text=third'); ok(pump(anna, lambda: 'another contact who is called that' in anna.inner_text('.renamed') and 'bob@mail.example' in anna.inner_text('.renamed'), 8), 'the name of another contact, with a letter that only looks like ours: told', anna.inner_text('.renamed')); shot(anna, '3-same')
        anna.click('.renamed button'); ok(pump(anna, lambda: not anna.locator('.renamed').count(), 5), 'seen: it goes'); anna.reload(); anna.wait_for_selector('.item'); anna.wait_for_timeout(800); anna.click('.item:has-text("eve"), .item:has-text("third")'); anna.wait_for_timeout(500); ok(not anna.locator('.renamed').count(), 'and does not come back when the page is opened again')
        call(eve, 'Eva'); say(eve, 'fourth'); ok(pump(anna, lambda: anna.locator('.renamed').count() == 1, 8), 'the next change is told again'); call(eve, 'B\u043eb'); ok(pump(anna, lambda: not anna.locator('.renamed').count(), 8), 'and nothing is told when the old name is back')
        t0 = time.time(); [say(eve, 'http://' + ')' * 19990) for _ in range(8)]; say(eve, 'last'); anna.wait_for_selector('.m >> text=last', timeout=20000); s0 = time.time(); anna.evaluate('1'); ms = anna.evaluate("(async () => { const t = performance.now(); document.querySelector('.back').click(); await new Promise((y) => setTimeout(y, 50)); document.querySelector('.item').click(); await new Promise((y) => setTimeout(y, 50)); return performance.now() - t; })()"); ok(ms < 3000, f'eight long texts of brackets: the chat opens in {round(ms)} ms')
        fake = new('b0b@mail.example', 'Bob'); find(fake, 'anna@mail.example', 'new number'); anna.click('.back'); anna.click('.item:has-text("Wants to talk")'); ok(pump(anna, lambda: anna.locator('#like').count() == 1, 5) and 'looks like \u2068bob@mail.example' in anna.inner_text('#like'), 'a request from an address that looks like a contact: said before one accepts', anna.inner_text('#talk')); shot(anna, '4-like')
        ok(not errs, 'no errors in the pages', errs); b.close()
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
