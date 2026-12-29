"""A new device and a used paper line, said on the others: python e2e_news.py [webkit|chromium] [folder for pictures]."""
import atexit, os, re, shutil, socket, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright
eng = sys.argv[1] if len(sys.argv) > 1 else 'webkit'; pics = sys.argv[2] if len(sys.argv) > 2 else None
def ports():          # free ones: several runs at a time do not meet
    l = [socket.socket() for _ in range(3)]; [s.bind(('127.0.0.1', 0)) for s in l]; r = [str(s.getsockname()[1]) for s in l]; [s.close() for s in l]; return r
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); tmp = tempfile.mkdtemp(); atexit.register(shutil.rmtree, tmp, True); PA, PB, PC = ports(); A, B, CD = (f'http://127.0.0.1:{x}' for x in (PA, PB, PC)); page = f'{tmp}/chat.html'
subprocess.run(['node', 'build.mjs', f'{A},{B}', CD, page], cwd=root, check=True, stdout=subprocess.DEVNULL)
def run(*a): x = subprocess.Popen(['node', '--no-warnings', *a], cwd=root, stdout=subprocess.PIPE, text=True, env=dict(os.environ, ARTICHAT_PAGE=page)); assert 'server' in x.stdout.readline(); return x
srv = [run('serve.mjs', PA, f'{tmp}/a.db', A), run('serve.mjs', PB, f'{tmp}/b.db', B), run('serve-cards.mjs', PC, f'{tmp}/c.db', '--demo')]; n = bad = 0; errs = []
def ok(c, w, d=''):
    global n, bad; n += 1; bad += not c; print('ok  ' if c else 'FAIL', w, '' if c else str(d)[:300], flush=True)
try:
    with sync_playwright() as p:
        b = getattr(p, eng).launch(); dev = dict(p.devices['iPhone 15' if eng == 'webkit' else 'Pixel 7'])
        def person(**kw):
            c = b.new_context(**dev, **kw); c.add_init_script("Object.defineProperty(Navigator.prototype, 'standalone', { get: () => true })"); q = c.new_page(); q.set_default_timeout(15000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); return q
        def new(mail, name, q=None, **kw):
            q = q or person(**kw); q.tap('#new'); q.fill('#name', mail); q.fill('#display', name); q.tap('button[type=submit]'); q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.tap('#mailok'); q.wait_for_selector('dialog', state='hidden'); return q
        def join(old, label):
            q = person(); old.tap('#me'); old.tap('#adddev'); d = old.inner_text('#devdigits'); q.tap('#link'); q.fill('#name', 'anna@mail.example'); q.fill('#digits', d)
            if q.locator('#devname').count(): q.fill('#devname', label)
            q.tap('button[type=submit]'); old.tap('#devyes'); q.wait_for_selector('.item'); old.wait_for_selector('dialog >> text=is added'); old.keyboard.press('Escape'); old.wait_for_selector('dialog', state='hidden'); return q
        def shot(q, w): pics and q.screenshot(path=f'{pics}/{eng}-{w}.png')
        anna, bob = new('anna@mail.example', 'Anna', color_scheme='dark'), new('bob@mail.example', 'Bob')
        anna.tap('#plus'); anna.fill('#who', 'bob@mail.example'); anna.tap('#find'); anna.fill('#text', 'hej'); anna.tap('#send'); bob.wait_for_selector('.item'); bob.tap('.item'); bob.tap('#yes'); bob.wait_for_selector('#text'); anna.tap('.back')
        lap = join(anna, 'Laptop'); time.sleep(2); ok(anna.locator('.news').count() == 0 and lap.locator('.news').count() == 0, 'the two that did it ask nothing')
        tab = join(lap, 'Tablet'); anna.wait_for_selector('.news'); t = anna.inner_text('.news'); ok('A new device can read your messages. It calls itself “' in t and '”, added ' in t and 'Was it you?' in t, 'the phone says it by itself', t); shot(anna, 'new'); time.sleep(1); ok(lap.locator('.news').count() == 0 and tab.locator('.news').count() == 0, 'the laptop, that added it, and the new one do not')
        anna.tap('.news >> text=Block it'); bob.fill('#text', 'mitt i'); bob.tap('#send'); anna.wait_for_selector('.item >> text=mitt i'); ok(anna.locator('.news >> text=Block for good?').count() == 1, 'the question stands while a message comes'); shot(anna, 'sure')
        CUT = "() => { const f = window.fetch; window.back = () => { window.fetch = f; }; window.fetch = (u, o) => (/block$/.test(u) ? Promise.reject(new TypeError('cut')) : f(u, o)); }"
        anna.evaluate(CUT); lap.evaluate(CUT);          # the laptop too: it reads in the list that the tablet is blocked, and would do it.          # (the service worker fetches for the page, so route() does not see it)
        anna.tap('.news >> text=Block for good?'); end = time.time() + 15
        while 'Not blocked yet: no server answered' not in anna.inner_text('.news') and time.time() < end: anna.wait_for_timeout(100)
        anna.wait_for_timeout(3000); ok('Not blocked yet: no server answered' in anna.inner_text('.news') and anna.locator('.alarm:not(.news)').count() == 0 and anna.locator('.news >> text=Yes, it was me').count() == 1 and not anna.locator('.news >> text=Yes, it was me').is_visible(), 'no server has heard it: it says so, and the question stands'); shot(anna, 'notyet'); anna.evaluate('window.back()'); lap.evaluate('window.back()')
        anna.wait_for_selector('.news', state='detached', timeout=45000); ok('It is blocked. But' in anna.inner_text('.alarm'), 'the net is back: blocked without another press, and then what a block does not do', anna.inner_text('#bars')); tab.wait_for_selector('text=/blocked/i'); ok(True, 'blocked: the bar goes, and the tablet is told'); shot(tab, 'tablet')
        two = join(lap, 'Tablet 2'); anna.wait_for_selector('.news'); anna.tap('.news >> text=Yes, it was me'); anna.wait_for_selector('.news', state='detached'); anna.reload(); anna.wait_for_selector('.item'); time.sleep(3); ok(anna.locator('.news').count() == 0, 'answered: it does not come back at the next start')
        three = join(lap, 'Tablet 3'); anna.wait_for_selector('.news'); was = anna.locator('.alarm:not(.news)').count(); anna.evaluate(CUT); anna.tap('.news >> text=Block it'); anna.tap('.news >> text=Block for good?'); anna.wait_for_selector('.news', state='detached'); anna.wait_for_selector('.alarm >> text=/It is blocked. But/'); three.wait_for_selector('text=/blocked/i'); anna.wait_for_timeout(1500)
        ok(was == 0 and anna.locator('.alarm').count() == 1, 'only the laptop reaches the servers: it blocks for the phone, and the phone says so, once', anna.inner_text('#bars'))
        four = join(anna, 'Tablet 4'); lap.wait_for_selector('.news'); lap.tap('.news >> text=Block it'); five = join(anna, 'Tablet 5'); four.wait_for_selector('.news'); [x.evaluate(CUT) for x in (four, lap, two)]; four.tap('.news >> text=Block it'); four.tap('.news >> text=Block for good?'); four.wait_for_selector('.news >> text=/Not blocked yet/')
        lap.evaluate('window.back()'); lap.tap('.news >> text=Block for good?'); four.wait_for_selector('#new'); new('dora@mail.example', 'Dora', four); four.wait_for_timeout(1500); ok(four.locator('.alarm').count() == 0, 'blocked itself, and a new identity made on it: nothing is left of what the old one was asked', four.inner_text('#bars')); anna.evaluate('window.back()')
        def servers(): return lap.input_value('#myservers').split()
        lap.tap('#me'); [d.evaluate('(e) => { e.open = true; }') for d in lap.locator('dialog details').all()]; was = servers(); lap.fill('#myservers', ' '.join(was[::-1])); lap.get_by_role('button', name='Save', exact=True).tap(); anna.wait_for_selector('.news'); t = anna.inner_text('.news'); ok('home servers are now' in t and 'No, move back' in t, 'a move made on the laptop is asked about on the phone', t); shot(anna, 'moved')
        anna.tap('.news >> text=No, move back'); anna.wait_for_selector('.news', state='detached'); anna.wait_for_selector('.alarm >> text=You are moving back'); lap.keyboard.press('Escape'); lap.wait_for_selector('.news >> text=/home servers are now/'); ok(True, 'no: moved back, and the laptop is asked in its turn'); shot(anna, 'back'); 
        # the laptop added Tablet 2, and the phone said yes to it. Now the laptop is blocked: asked once more, and the phone's yes is another word
        lap.tap('.news >> text=Yes, it was me'); anna.tap('#me'); r = anna.locator('.dev', has_text='added').filter(has=anna.locator('button', has_text='Block')); names = [x.split('\n')[0] for x in r.all_inner_texts()]; k = min(range(len(names)), key=lambda i: 0 if 'Laptop' in names[i] else 1); r.nth(k).locator('button', has_text='Block').tap(); anna.locator('dialog button', has_text='for good').first.tap(); lap.wait_for_selector('text=/blocked/i')
        anna.keyboard.press('Escape'); anna.wait_for_selector('.news >> text=/was added .* by/'); t = anna.inner_text('.news >> nth=0'); ok(re.search('The device “[^”]+” was added [^“]+ by “[^”]+”, which you have blocked. Is it yours\\?', t) and 'Yes, it is mine' in t, 'what the blocked laptop had added is asked about once more, by name', (t, names)); shot(anna, 'by')
        while anna.locator('.news').count(): anna.locator('.news >> text=Yes, it is mine').first.tap(); anna.wait_for_timeout(400)
        anna.reload(); anna.wait_for_selector('.item'); anna.wait_for_timeout(2500); ok(anna.locator('.news').count() == 0 and two.locator('#text, .item').count() > 0, 'answered: it does not come back, and the tablet goes on'); ok(not errs, 'no errors in the pages', errs)
        print(f'{n - bad} of {n} ok, {eng}')
finally:
    [x.kill() for x in srv]
sys.exit(1 if bad else 0)
