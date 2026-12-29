"""A device gets its name when it is made: one line, and Change. python e2e_name.py [chromium|webkit]; SHOTS=FOLDER for pictures."""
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
        def page_(): q = b.new_context(viewport={'width': 390, 'height': 780}).new_page(); q.set_default_timeout(8000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.wait_for_selector('#new'); return q
        def code(q): q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden')
        U = lambda f, t=12: pump(mac, f, t); devs = lambda q: q.inner_text('#devs')
        mac = page_(); mac.click('#new'); mac.wait_for_selector('.called'); line = mac.inner_text('.called'); std = re.sub(r'^This device is called (.*) \(change\)$', r'\1', line); ok(re.fullmatch(r'\w+ on [\w ]+', std) and mac.locator('#label').count() == 0 and mac.is_visible('.called'), 'the name can be read without opening anything: ' + std); box = mac.locator('#labelch').bounding_box(); ok(box['height'] >= 40 and mac.locator('.called').bounding_box()['height'] < 30, 'one line of text, with room for a finger', (box, mac.locator('.called').bounding_box())); ok(mac.evaluate("(() => { const r = document.querySelector('#display').getBoundingClientRect(), s = document.querySelector('summary').getBoundingClientRect(), hit = (y) => document.elementFromPoint(document.querySelector('#labelch').getBoundingClientRect().x + 5, y).id; return hit(r.bottom - 3) !== 'labelch' && hit(s.top + s.height / 2) !== 'labelch'; })()"), 'and it does not lie over what is above or below'); w = mac.evaluate("['.called b', '#labelch', '.called'].map((x) => Number(getComputedStyle(document.querySelector(x)).fontWeight))"); ok(w[0] >= 600 and w[1] == w[2] == 400, 'the name is bold, the link is not', w); shot(mac, '1-new')
        mac.click('#labelch'); ok(mac.input_value('#label') == std and mac.evaluate("document.activeElement.id === 'label' && document.activeElement.selectionEnd - document.activeElement.selectionStart") == len(std), 'Change: a field, and the old name marked'); mac.keyboard.type('Work Mac'); shot(mac, '2-change')
        mac.fill('#name', 'frans@mail.example'); mac.fill('#display', 'Frans'); mac.click('button[type=submit]'); code(mac); mac.click('#me'); ok('Work Mac (this one)' in devs(mac), 'a new identity: the device has the name', devs(mac)); mac.click('#adddev'); mac.wait_for_selector('#devdigits'); d = mac.inner_text('#devdigits')
        two = page_(); two.click('#link'); ok(two.inner_text('.called') == line, 'add this device: the line is there'); two.click('#labelch'); two.keyboard.type('Private Mac'); shot(two, '3-link'); two.fill('#name', 'frans@mail.example'); two.fill('#digits', d); two.click('button[type=submit]'); mac.wait_for_selector('#devyes'); ok('Add "Private Mac" as a device of yours?' in mac.inner_text('dialog'), 'the old device asks with that name'); shot(mac, '4-ask'); mac.click('#devyes'); two.wait_for_selector('.two')
        two.click('#me'); ok(U(lambda: 'Private Mac (this one)' in devs(two) and 'Work Mac' in devs(two)), 'two that can be told apart', devs(two)); shot(two, '5-me')
        ok(two.locator('#devs #mydevch').count() == 1 and not two.is_visible('#mydev'), 'in Me: Rename beside this device, the field only when it is asked for'); two.click('#mydevch'); ok(two.input_value('#mydev') == 'Private Mac' and two.evaluate("document.activeElement.id") == 'mydev', 'it opens the field'); shot(two, '5b-me'); two.fill('#mydev', '  '); two.click('#mydevok'); ok(U(lambda: 'Give the device a name' in two.inner_text('dialog')), 'an empty name is refused there'); two.fill('#mydev', 'Mac at home'); two.click('#mydevok'); ok(U(lambda: 'Mac at home (this one)' in devs(two)) and not two.is_visible('#mydev'), 'and can be changed later')
        three = page_(); three.click('#paper'); ok(three.inner_text('.called') == line, 'paper device: the line is there'); shot(three, '6-paper'); three.click('button:has-text("Back")')
        three.click('#new'); three.click('#labelch'); three.fill('#label', '   '); three.fill('#name', 'eva@mail.example'); three.fill('#display', 'Eva'); three.click('button[type=submit]'); code(three); three.click('#me'); ok(std + ' (this one)' in devs(three), 'emptied: it gets the usual name', devs(three)); ok(not errs, 'no errors in the pages', errs); b.close()
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
