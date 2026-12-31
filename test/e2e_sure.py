"""One way to confirm: a window with the question, Cancel, and the word for doing it. python e2e_sure.py [chromium|webkit|firefox]; SHOTS=FOLDER for pictures."""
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
        b = getattr(p, eng).launch()
        def page_(**kw): q = b.new_context(viewport={'width': 390, 'height': 780}, **kw).new_page(); q.set_default_timeout(8000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.wait_for_selector('#new'); return q
        def code(q): q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden')
        def new(name, **kw): q = page_(**kw); q.click('#new'); q.fill('#name', name + '@mail.example'); q.fill('#display', name.capitalize()); q.click('button[type=submit]'); code(q); return q
        def join(old, label, who='anna'): q = page_(); old.click('#me'); old.click('#adddev'); d = old.inner_text('#devdigits').replace(' ', ''); q.click('#link'); q.click('#labelch') if q.locator('#labelch').count() else None; q.fill('#label', label); q.fill('#name', who + '@mail.example'); q.fill('#digits', d); q.click('button[type=submit]'); old.click('#devyes'); old.wait_for_selector('dialog >> text=/is added/', timeout=20000); old.keyboard.press('Escape'); q.wait_for_selector('#me', timeout=20000); return q
        anna = new('anna'); two = join(anna, 'Old tablet'); bob = new('bob'); asks = lambda q: q.locator('dialog.sure[open]').count(); me = lambda q: q.locator('#dlg[open]').count()
        row = lambda: anna.locator('#devs .dev', has_text='Old tablet'); anna.click('#me'); row().locator('button').click(); t = anna.inner_text('dialog.sure'); r = [x.strip() for x in anna.locator('dialog.sure button').all_inner_texts()]
        ok(asks(anna) == 1 and t.startswith('Block “Old tablet”?') and 'cannot be undone' in t and r == ['Cancel', 'Block'], 'Block asks in a window of its own: which one, what it means, Cancel and Block', t); shot(anna, '1-block')
        g = [anna.locator('dialog.sure button').nth(i).bounding_box() for i in (0, 1)]; ok(abs(g[0]['y'] - g[1]['y']) < 2 and g[0]['x'] + g[0]['width'] < g[1]['x'], 'beside each other, the word for doing it last', g)
        anna.click('#sureno'); ok(asks(anna) == 0 and me(anna) == 1 and 'blocked' not in row().inner_text() and row().locator('button').inner_text() == 'Block', 'Cancel: back in Me, nothing done')
        row().locator('button').click(); anna.wait_for_timeout(200); anna.go_back(); ok(pump(anna, lambda: asks(anna) == 0, 3) and me(anna) == 1, 'Back takes away the question only'); anna.wait_for_timeout(300); anna.go_back(); ok(pump(anna, lambda: me(anna) == 0, 3), 'and Back once more the window under it')
        anna.click('#me'); row().locator('button').dblclick(); anna.wait_for_timeout(700); ok(asks(anna) == 1 and two.locator('#me').count() == 1, 'a double click asks, and does nothing')
        two.click('#plus'); two.fill('#who', 'bob@mail.example'); two.click('#find'); two.fill('#text', 'hej'); two.press('#text', 'Enter'); anna.wait_for_timeout(2500); ok(asks(anna) == 1 and anna.inner_text('#suret') == 'Block “Old tablet”?', 'it stands while something new comes'); anna.keyboard.press('Escape'); ok(pump(anna, lambda: asks(anna) == 0, 3) and me(anna) == 1, 'Escape takes away the question only')
        row().locator('button').click(); r_ = anna.locator('#sureyes').bounding_box(); k_ = 0
        while asks(anna) and k_ < 8: anna.mouse.click(r_['x'] + r_['width'] / 2, r_['y'] + r_['height'] / 2); k_ += 1; anna.wait_for_timeout(200)
        ok(k_ <= 5, 'who taps the yes again and again gets through as soon as it wakes', k_); ok(pump(anna, lambda: 'blocked' in row().inner_text() and row().locator('button').count() == 0, 10) and asks(anna) == 0 and me(anna) == 1, 'yes: blocked, and Me shows it at once', row().inner_text()); two.wait_for_selector('text=was blocked by another of your devices'); ok(True, 'the blocked one says so')
        anna.keyboard.press('Escape'); anna.wait_for_timeout(300); ok(anna.evaluate('(history.state && history.state.ac) || 0') == 0, 'no step too many is left for Back', anna.evaluate('JSON.stringify(history.state)'))
        three = join(anna, 'Phone'); three.click('#me'); three.locator('#devs .dev:not(:has-text("this one")) button').first.click(); ok(asks(three) == 1, 'a question is open on the phone'); anna.click('#me'); anna.locator('#devs .dev', has_text='Phone').locator('button').click(); anna.click('#sureyes'); three.wait_for_selector('text=was blocked by another of your devices'); ok(asks(three) == 0 and me(three) == 0 and three.locator('#new').is_visible(), 'blocked while it asks: no question is left over its start page')
        anna.keyboard.press('Escape'); anna.wait_for_selector('.item'); anna.click('.item'); anna.click('#about'); anna.click('#block'); t = anna.inner_text('dialog.sure'); ok(t.startswith('Block ') and 'Bob' in t and 'not told' in t, 'a person: the same window', t); shot(anna, '2-person'); anna.click('#sureyes'); ok(pump(anna, lambda: anna.locator('.item').count() == 0, 5) and me(anna) == 0, 'and the chat is out of the list'); ok(not errs, 'no error in the page', errs)
        # ---- a question goes with the page that asked it: the servers answer while "Start over" stands open
        way = {'shut': True}; carl = new('carl', service_workers='block'); carl.context.route('**/v2/**', lambda r: r.abort() if way['shut'] else r.continue_()); carl.reload(wait_until='commit'); carl.wait_for_selector('#never', timeout=15000); carl.click('#never summary'); carl.click('#over'); ok(asks(carl) == 1, 'nobody answers: "Start over" asks')
        way['shut'] = False; ok(pump(carl, lambda: carl.locator('#plus').count() == 1, 20), 'the servers answer, and the app is there'); carl.wait_for_timeout(700); ok(asks(carl) == 0, 'the question has gone with its page')
        if asks(carl): carl.click('#sureyes'); carl.wait_for_timeout(1500)
        ok(carl.locator('#new').count() == 0 and carl.locator('#plus').count() == 1, 'and nothing is erased'); carl.click('#me'); carl.wait_for_selector('#devs .dev'); ok('carl@mail.example' in carl.inner_text('#dlg'), 'the identity is whole', carl.inner_text('#dlg')); carl.keyboard.press('Escape')
        # ---- a block that has reached no server is not in force, and says so
        join(carl, 'Lost phone', 'carl'); carl.keyboard.press('Escape'); carl.click('#me'); lost = carl.locator('#devs .dev', has_text='Lost phone'); way['shut'] = True; lost.locator('button').click(); carl.click('#sureyes'); carl.wait_for_timeout(1500)
        ok('not blocked yet' in lost.inner_text(), 'nobody answers: not blocked yet', lost.inner_text()); way['shut'] = False; ok(pump(carl, lambda: 'blocked' in lost.inner_text() and 'not blocked' not in lost.inner_text() and ' of ' not in lost.inner_text(), 45), 'the servers answer: blocked', lost.inner_text())
        # ---- a device that calls itself "Paper device" is not my paper device: whoever adds it chooses the name
        carl.keyboard.press('Escape'); lap = join(carl, 'Laptop', 'carl'); fake = join(lap, 'Paper device', 'carl'); carl.wait_for_selector('.news', timeout=20000); carl.click('.news >> text=Block it'); t = carl.inner_text('dialog.sure'); ok('Block “Paper device”?' in t and 'line' not in t, 'a device that calls itself “Paper device” is asked about as a device', t)
        carl.evaluate("document.querySelector('#sureno').click()"); carl.click('.news >> text=Block it'); carl.evaluate("document.querySelector('#sureyes').click()"); carl.wait_for_timeout(300); ok(asks(carl) == 1, 'a yes within half a second of the question does not count')
        # ---- the page loads itself again while a question stands: another tab takes the turn
        carl.evaluate("Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })"); tab = carl.context.new_page(); tab.on('pageerror', lambda e: errs.append(str(e))); tab.goto(A + '/chat.html')
        ok(pump(tab, lambda: tab.locator('#plus').count() == 1, 20), 'the other tab gets the app', tab.inner_text('body')[:200]); ok(pump(carl, lambda: 'open in another tab' in carl.inner_text('body'), 10), 'and the one with the question says where the app is', carl.inner_text('body')[:200])
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
