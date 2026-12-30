"""Long and odd texts cannot stop the page: they are cut until one asks, and what is shown already is not made anew when more comes. And a title that looks like an address. python e2e_long.py [chromium|webkit|firefox]"""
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
SH = os.environ.get('SHOTS')
def shot(q, w): q.screenshot(path=f'{SH}/{eng}-long-{w}.png') if SH else None
try:
    with sync_playwright() as p:
        b = getattr(p, eng).launch()
        def new(a, n):
            q = b.new_context(viewport={'width': 390, 'height': 780}).new_page(); q.set_default_timeout(8000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.click('#new'); q.fill('#name', a); q.fill('#display', n); q.click('button[type=submit]')
            q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden'); return q
        def find(q, a, t): q.click('#plus'); q.fill('#who', a); q.click('#find'); q.wait_for_selector('#text'); say(q, t)
        def say(q, t): q.fill('#text', t); q.click('#send')
        anna, eve = new('anna@mail.example', 'Anna'), new('eve@mail.example', 'Eve'); find(eve, 'anna@mail.example', 'I am Eve'); anna.click('.item:has-text("Eve")'); anna.click('#yes'); anna.wait_for_selector('.m >> text=I am Eve')
        last = lambda q, w: q.wait_for_selector(f'.m >> text={w}', timeout=60000)
        def take(q, t): q.evaluate("t => { const x = document.querySelector('#text'); x.value = t; document.querySelector('#send').click(); }", t)
        plain = 'word ' * 3990 + 'THE END'; take(eve, plain); anna.wait_for_selector('.rest'); m = anna.locator('.m:has(.rest)'); ok(len(m.inner_text()) < 2200 and 'THE END' not in m.inner_text(), 'a long text is cut', len(m.inner_text()))
        anna.locator('.rest').scroll_into_view_if_needed(); shot(anna, '1-cut'); top = anna.evaluate("document.querySelector('#msgs').scrollTop = document.querySelector('.m:has(.rest)').offsetTop"); anna.wait_for_timeout(100); y = anna.evaluate("document.querySelector('.m:has(.rest)').getBoundingClientRect().top"); anna.evaluate("document.querySelector('.rest').click()"); last(anna, 'THE END')
        ok(anna.locator('.rest').count() == 0 and abs(anna.evaluate("[...document.querySelectorAll('.m')].at(-1).getBoundingClientRect().top") - y) < 3, 'Show all shows all, and one stays where one was', [y, anna.evaluate("[...document.querySelectorAll('.m')].at(-1).getBoundingClientRect().top")]); ok(anna.evaluate("document.activeElement.className").startswith('m'), 'the keyboard is at the message', anna.evaluate("document.activeElement.className"))
        take(eve, 'short, just over: ' + 'x' * 2400); last(anna, 'short, just over'); ok(anna.locator('.rest').count() == 0, 'one that is only a little longer is not cut')
        cutlink = 'a' * 1980 + ' https://good.example/pay/to/anna-and-not-to-somebody-else and more ' + 'b ' * 900; take(eve, cutlink); anna.wait_for_selector('.rest'); m = anna.locator('.m:has(.rest)'); ok(m.locator('a').count() == 0 and 'https://good' in m.inner_text(), 'half an address is no link', m.inner_html()[-300:]); anna.click('.rest'); anna.wait_for_selector('.rest', state='detached'); ok(anna.locator('.m').last.locator('a').get_attribute('href') == 'https://good.example/pay/to/anna-and-not-to-somebody-else', 'the whole one is')
        take(eve, 'http://a.b/ ' * 160); last(anna, 'http://a.b/ http://a.b/'); ok(anna.locator('.m').last.locator('a').count() == 50, 'at most fifty links in one text', anna.locator('.m').last.locator('a').count())
        take(eve, 'x' * 1999 + '\U0001f600' + 'y' * 900); anna.wait_for_selector('.rest'); ok('\ufffd' not in anna.locator('.m:has(.rest)').inner_text() and not anna.evaluate(r"/[\ud800-\udbff](?![\udc00-\udfff])/.test(document.querySelector('.m:has(.rest)').textContent)"), 'a face is not cut in two')
        # what stays
        anna.evaluate("window.marks = [...document.querySelectorAll('.m')]; const r = document.createRange(); r.selectNodeContents(marks[0].lastChild.previousSibling); getSelection().removeAllRanges(); getSelection().addRange(r); window.sel = String(getSelection())"); say(eve, 'one more'); last(anna, 'one more')
        ok(anna.evaluate("marks.every((m) => document.contains(m)) && [...document.querySelectorAll('.m')].length === marks.length + 1"), 'the bubbles that were there are the same ones'); ok(anna.evaluate("window.sel.length > 0 && String(getSelection()) === window.sel"), 'what was marked is still marked', anna.evaluate("[window.sel, String(getSelection())]"))
        say(anna, 'mine A'); last(anna, 'mine A'); say(anna, 'mine B'); last(anna, 'mine B'); foot = lambda i: anna.locator('.m.me .foot').nth(i).inner_text(); ok(pump(anna, lambda: 'sent' in foot(1) and 'sent' not in foot(0), 10), 'where a message is, is said of the newest only: the one before is made anew', [foot(0), foot(1)])
        order = anna.evaluate("[...document.querySelectorAll('.m')].map((m) => m.dataset.mid)"); anna.click('.back'); anna.click('.item'); anna.wait_for_selector('.m >> text=mine B'); ok(anna.evaluate("[...document.querySelectorAll('.m')].map((m) => m.dataset.mid)") == order, 'drawn from nothing it is the same order')
        # the texts that stopped it: sixty of the worst
        kinds = ['\u05d01', 'a\u200f', '\u0628\u0661', '\u07ca1', '\t', 'a\u061c', '\u200e\u200f', 'http://[ ', '\U0001f1f8\U0001f1ea', 'a\u0301\u0302\u0303', '\u0628\u200c', '\u05d0\u4e00\u0915\u0e01', '\u0301\U0001e900', '\u0628\u200f', '\u0710\u200f']; N = 60
        for i in range(N): x = kinds[i % len(kinds)]; take(eve, (x * 20000)[:9980 if max(x) > '\uffff' else 19980] + '.')
        take(eve, 'AFTER'); last(anna, 'AFTER'); ok(anna.locator('.rest').count() >= N, 'sixty of the worst texts have come', anna.locator('.rest').count())
        took = anna.evaluate("""() => new Promise((ok) => { document.querySelector('.back').click(); requestAnimationFrame(() => setTimeout(() => { const t = performance.now(); document.querySelector('.item').click(); document.querySelector('#msgs').scrollHeight; requestAnimationFrame(() => setTimeout(() => ok(performance.now() - t), 0)); }, 50)); })"""); ok(took < 2500, f'to open: {took:.0f} ms', took)
        anna.wait_for_timeout(400); at = anna.evaluate("(() => { const m = document.querySelector('#msgs'), l = [...m.querySelectorAll('.m')].at(-1).getBoundingClientRect(), r = m.getBoundingClientRect(); return [m.scrollHeight - m.scrollTop - m.clientHeight, l.bottom <= r.bottom + 1 && l.top >= r.top - 1]; })()"); ok(abs(at[0]) < 3 and at[1], 'and one stands at the end', at)
        anna.evaluate("window.gap = 0; let l = performance.now(); window.tick = setInterval(() => { const n = performance.now(); window.gap = Math.max(window.gap, n - l); l = n; }, 5)"); say(eve, 'and one'); last(anna, 'and one'); anna.wait_for_timeout(400); gap = anna.evaluate("(clearInterval(window.tick), window.gap)"); ok(gap < 700, f'still when one more comes: {gap:.0f} ms', gap)
        # a title that looks like an address: a chat of two with a title is a group
        for w, x in (('that turns at each letter', '\u05d01'), ('of tabs', '\t')):
            t = anna.evaluate("""(x) => { const m = [...document.querySelectorAll('.m:has(.rest)')].find((y) => y.textContent.includes(x.repeat(9))), t = performance.now(); m.querySelector('.rest').click(); document.querySelector('#msgs').scrollHeight; return performance.now() - t; }""", x); ok(t < 3000, f'Show all, of a text {w}: {t:.0f} ms', t)
        flat = lambda t: t.replace('\u2068', '').replace('\u2069', ''); head = lambda q: flat(q.inner_text('#talk .top'))
        def group(q, name): q.click('.back'); q.click('#plus'); q.click('summary:has-text("Start a group")'); q.fill('#gname', name); q.check('dialog input[type=checkbox]'); q.click('#gmake'); q.wait_for_selector('#text'); say(q, 'in ' + name)
        for name, shown in (('bob@mail.example', 'Eve'), ('Bob b\uff20ob.example', 'Eve'), ('Lunch @ noon', 'Lunch @ noon')):
            group(eve, name); anna.click('.back'); anna.wait_for_selector('.item.new'); row = flat(anna.inner_text('.item.new b, .item.new .grow')); anna.click('.item.new'); anna.wait_for_selector('.m'); h = head(anna); shot(anna, '2-' + shown[:3]); ok('eve@mail.example' in h and shown in h and 'bob' not in h.lower() and 'bob@' not in row and anna.inner_text('#talk .top .face').strip() == '2', f'a group of two with the title {name}: the head says {shown}, and whose address; its mark is the number', [h, row, anna.inner_text('#talk .top .face')])
        ok(not errs, 'no error in the page', errs)
finally:
    for x in srv.values(): x.send_signal(signal.SIGTERM)
print(f'{n - bad} of {n} ok, {eng}'); sys.exit(bad > 0)
