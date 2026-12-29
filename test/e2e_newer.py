"""An open page learns that its server hands out a newer one: python e2e_newer.py [chromium|webkit]. Own servers on free ports."""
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
    def yes():          # asked just while the page loads again, there is nobody to answer: ask once more
        try: return f()
        except Exception as e:
            if 'navigation' in str(e): return False
            raise
    while not yes() and time.time() < end: q.wait_for_timeout(50)
    return f()
def put(f): open(page + '.t', 'w').write(f); os.replace(page + '.t', page)
SHOW = "() => { window.__skip = (window.__skip || 0) + 61000; document.dispatchEvent(new Event('visibilitychange')); }"          # it asks once a minute at most
try:
    with sync_playwright() as p:
        b = (p.chromium if eng == 'chromium' else p.webkit).launch()
        def person(mail, name):
            c = b.new_context(viewport={'width': 390, 'height': 780}, service_workers='block'); c.add_init_script("{ const f = Date.now; Date.now = () => f() + (window.__skip || 0); }"); q = c.new_page(); q.set_default_timeout(8000); q.on('pageerror', lambda e: errs.append(str(e)))
            q.goto(A + '/chat.html'); q.click('#new'); q.fill('#name', mail); q.fill('#display', name); q.click('button[type=submit]'); q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden'); return q
        bob, anna = person('bob@mail.example', 'Bob'), person('anna@mail.example', 'Anna'); [q.wait_for_selector('#plus') for q in (bob, anna)]; anna.click('#plus'); anna.fill('#who', 'bob@mail.example'); anna.click('#find'); anna.fill('#text', 'hej'); anna.click('#send'); anna.wait_for_selector('#talk >> text=hej')
        until = lambda f, t=8: pump(anna, f, t)
        heads = []; anna.on('request', lambda r: r.method == 'HEAD' and heads.append(r)); bar = lambda: anna.locator('#newer').count() == 1; anna.evaluate("window.__same = 1")
        def show(): k = len(heads); anna.evaluate(SHOW); until(lambda: len(heads) > k); anna.wait_for_timeout(400)
        show(); ok(heads and not bar(), 'the same page at the server: nothing is said'); ok(heads and not heads[-1].post_data_buffer and '?' not in heads[-1].url, 'the question says nothing about who asks')
        anna.fill('#text', 'half a sen'); put(open(page2).read()); show(); ok(bar(), 'another page at the server: it says so'); ok(anna.evaluate('window.__same') == 1 and anna.input_value('#text') == 'half a sen', 'nothing is loaded by itself, and the field is as it was')
        k = len(heads); [anna.evaluate("document.dispatchEvent(new Event('visibilitychange'))") for _ in range(5)]; anna.wait_for_timeout(400); ok(len(heads) == k, 'shown again five times in a minute: not asked again')
        put(first); show(); ok(not bar(), 'the server has gone back to the old one: the notice goes away'); srv['a'].kill(); srv['a'].wait(); show(); ok(not bar(), 'no answer: nothing is said'); srv['a'] = one(); put(open(page2).read()); show(); ok(bar(), 'and later it is')
        anna.evaluate("document.querySelector('#notnow').click()"); ok(until(lambda: not bar()), 'Later: it goes away'); show(); ok(not bar(), 'and stays away'); anna.evaluate("window.__skip += 4 * 3600e3 + 1000"); show(); ok(bar(), 'four hours later it is there again')
        held, go = [], []; anna.route('**/v2/**', lambda r: held.append(r) if not go and len(r.request.post_data_buffer or b'') > 40000 else r.continue_()); 
        with anna.expect_file_chooser() as fc: anna.click('#attach')
        fc.value.set_files([{'name': 'a.bin', 'mimeType': 'application/octet-stream', 'buffer': os.urandom(300000)}]); anna.click('#sendfile:not([disabled])'); ok(until(lambda: held), 'a file is on its way')
        anna.evaluate("document.querySelector('#loadnew')?.click()"); anna.wait_for_timeout(1000); ok(anna.evaluate('window.__same') == 1, 'Load it, with a file on its way: it waits', len(held))
        go.append(1); [r.continue_() for r in held]; ok(until(lambda: anna.evaluate('window.__same || 0') == 0, 20), 'the file is there: now it is loaded'); anna.wait_for_selector('.item'); anna.click('.item'); ok(until(lambda: anna.input_value('#text') == 'half a sen'), 'and what was half written is in the field')
        ok(anna.content().count('a.bin') > 0, 'the file is in the conversation'); show(); ok(not bar(), 'the new page is the newest: nothing is said'); ok(not errs, 'no errors in the pages', errs); b.close()
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
