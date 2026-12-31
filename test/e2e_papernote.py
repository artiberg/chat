"""Where a paper device is kept: written when it is made, shown and changed under Me. python e2e_papernote.py [chromium|webkit|firefox]; SHOTS=FOLDER for pictures."""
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
        def page_(): q = b.new_context(viewport={'width': 390, 'height': 780}).new_page(); q.set_default_timeout(8000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.wait_for_selector('#new'); return q
        def code(q): q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden')
        a = page_(); a.click('#new'); a.fill('#name', 'anna@mail.example'); a.fill('#display', 'Anna'); a.click('button[type=submit]'); code(a)
        def paper(): a.click('#me'); a.click('#mkpaper'); a.click('#dopaper'); a.wait_for_selector('#papertext')
        rows = lambda: [x for x in a.locator('#devs .dev').all_inner_texts() if x.startswith('Paper device')]
        paper(); ok(a.input_value('#papernote') == '' and 'Only you see this' in a.inner_text('dialog'), 'the window with the line asks where it is kept'); shot(a, '1-line'); a.fill('#papernote', 'proton.me'); line = a.inner_text('#papertext')
        a.keyboard.press('Escape'); a.wait_for_selector('dialog >> text=Have you saved the line?'); ok(a.inner_text('#papertext') == line and a.input_value('#papernote') == 'proton.me', 'closed by a slip: the line and what was written are still there'); a.click('#kept'); a.wait_for_selector('dialog', state='hidden')
        paper(); a.click('#kept'); a.wait_for_selector('dialog', state='hidden'); a.click('#me'); a.wait_for_selector('.note1'); r = rows(); ok(len(r) == 2 and sum('proton.me' in x and 'change' in x for x in r) == 1 and sum('Where do you keep it?' in x for x in r) == 1, 'under Me: the one shows its place, the other asks for it', r); shot(a, '2-me')
        a.click('.note1 >> text=Where do you keep it?'); ok(a.evaluate("document.activeElement.tagName") == 'INPUT', 'the field opens in its place, ready to write in'); shot(a, '3-field'); a.keyboard.type('In the safe, <b>at home</b>'); a.keyboard.press('Enter'); ok(until(lambda: any('In the safe, <b>at home</b>' in x for x in rows())), 'written afterwards; what looks like code is only letters', rows()); shot(a, '4-both')
        ok(a.evaluate("document.querySelector('dialog').scrollWidth <= document.querySelector('dialog').clientWidth"), 'nothing is wider than the window')
        a.locator('.note1', has_text='proton.me').locator('button').click(); a.keyboard.press('Control+a' if sys.platform != 'darwin' else 'Meta+a'); a.keyboard.press('Delete'); a.keyboard.press('Enter'); ok(until(lambda: not any('proton.me' in x for x in rows())), 'emptied: it is taken away', rows())
        a.reload(); a.wait_for_selector('#me'); a.click('#me'); ok(until(lambda: any('In the safe' in x for x in rows())), 'and it is there after a reload', rows()); d = a.locator('#devs .dev', has_text='In the safe'); d.locator('button:has-text("Block")').click(); ok('In the safe' in a.inner_text('#suret'), 'the question says which one', a.inner_text('#suret')); a.click('#sureyes')
        ok(until(lambda: any('blocked' in x and 'In the safe' in x and 'change' not in x for x in rows())), 'a blocked one still says which it was', rows()); a.click('dialog >> text=Close'); a.wait_for_selector('dialog', state='hidden')
        # a double tap on Close: the second tap must not answer the question that has come up under the finger ("I have saved it"), nor shut it
        def twice(x, gap): r = a.locator('.shut').bounding_box(); x, y = r['x'] + r['width'] * x, r['y'] + r['height'] / 2; a.mouse.click(x, y); a.wait_for_timeout(gap); a.mouse.click(x, y); a.wait_for_timeout(700)
        for w, x, gap in ((390, .5, 60), (390, .92, 250), (360, .7, 120), (412, .92, 120)):
            a.set_viewport_size({'width': w, 'height': 780}); paper(); line = a.inner_text('#papertext'); twice(x, gap); up = a.locator('#papertext').count() == 1; ok(up and a.inner_text('#papertext') == line and 'Have you saved the line?' in a.inner_text('dialog'), f'two quick taps on Close, {w} wide, at {x}: it asks, and the line is still there', up)
            if up: a.click('.shut'); a.wait_for_selector('dialog', state='hidden')
        # a thumb that drifts, and one that taps on and on
        a.set_viewport_size({'width': 390, 'height': 780})
        for what, taps in (('35 px beside the first', [(0, 0), (-35, 150)]), ('50 px beside it', [(0, 0), (-50, 60)]), ('five quick ones', [(0, 0)] + [(0, 150)] * 4)):
            paper(); r = a.locator('.shut').bounding_box(); x, y = r['x'] + r['width'] * .92, r['y'] + r['height'] / 2
            for dx, gap in taps: a.wait_for_timeout(gap); a.mouse.click(x + dx, y)
            a.wait_for_timeout(700); up = a.locator('#papertext').count() == 1; ok(up and 'Have you saved the line?' in a.inner_text('dialog'), f'taps on Close, {what}: the question stands', up)
            if up: a.click('.shut'); a.wait_for_selector('dialog', state='hidden')
        # the same on a phone that is busy: the second tap is made in time and comes to the page 700 ms later
        a.set_viewport_size({'width': 390, 'height': 780}); paper(); a.evaluate("""async () => { const r = document.querySelector('.shut').getBoundingClientRect(), x = r.x + r.width * .92, y = r.y + r.height / 2, tap = () => new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: x, clientY: y }), l = document.querySelector('.shut'); l.dispatchEvent(tap()); const late = tap(); await new Promise((f) => setTimeout(f, 700)); window.under = document.elementFromPoint(x, y).id; document.elementFromPoint(x, y).dispatchEvent(late); }"""); a.wait_for_timeout(500); up = a.locator('#papertext').count() == 1; ok(up and a.evaluate('window.under') == 'kept', 'the second tap reaches a busy page late: it does not say "I have saved it" either', [up, a.evaluate('window.under')])
        if up: a.click('.shut'); a.wait_for_selector('dialog', state='hidden')
        a.evaluate("document.addEventListener('click', () => { window.got = (window.got || 0) + 1; })"); a.click('#me'); a.locator('.shut').scroll_into_view_if_needed(); r = a.locator('.shut').bounding_box(); x, y = r['x'] + r['width'] / 2, r['y'] + r['height'] / 2; a.evaluate('window.got = 0'); a.mouse.click(x, y); a.mouse.click(x, y); one_ = a.evaluate('window.got'); a.mouse.click(5, 5); a.mouse.click(x, y); ok(one_ == 1 and a.evaluate('window.got') == 3, 'the second tap does not reach the page under the window; one elsewhere does, and then one in the same place too', [one_, a.evaluate('window.got')]); until(lambda: not a.evaluate('!!history.state?.ac')); a.reload(); a.wait_for_selector('#me')
        a.click('#me'); ok(until(lambda: 'not saved' in a.inner_text('dialog')), 'and who does not say so has not saved it', a.inner_text('dialog')[:300]); ok(not errs, 'no error in the page', errs)
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
