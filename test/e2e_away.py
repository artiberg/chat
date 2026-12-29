"""Who comes back to a group after more than fifty days: what the page says until the answer has come. python e2e_away.py [chromium|webkit]. Own servers on free ports; their clock and the pages' are moved."""
import atexit, json, os, re, shutil, signal, socket, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright
eng = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
def ports():          # free ones: several runs at a time do not meet
    l = [socket.socket() for _ in range(3)]; [s.bind(('127.0.0.1', 0)) for s in l]; r = [str(s.getsockname()[1]) for s in l]; [s.close() for s in l]; return r
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); tmp = tempfile.mkdtemp(); atexit.register(shutil.rmtree, tmp, True); PA, PB, PC = ports(); A, B, CD = (f'http://127.0.0.1:{x}' for x in (PA, PB, PC)); page, log = f'{tmp}/chat.html', f'{tmp}/log'; open(log, 'w').close()
src = f'{tmp}/tree'; shutil.copytree(f'{root}/src', f'{src}/src'); [shutil.copy(f'{root}/{f}', src) for f in ('build.mjs', 'package.json')]; os.symlink(os.path.realpath(f'{root}/node_modules'), f'{src}/node_modules')
subprocess.run(['node', 'build.mjs', f'{A},{B}', CD, page], cwd=src, check=True, stdout=subprocess.DEVNULL); open(f'{tmp}/clock.mjs', 'w').write("import { readFileSync } from 'node:fs'; const f = Date.now; Date.now = () => { let d = 0; try { d = Number(readFileSync('" + tmp + "/days', 'utf8')); } catch {} return f() + d * 86400_000; };")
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
        def shut(q): x = q.context; q.close(); return x
        def back(x, d): q = x.new_page(); q.set_default_timeout(8000); q.on('pageerror', lambda e: errs.append(str(e))); q.add_init_script(f'window.__d = {d}'); q.goto(A + '/chat.html'); q.wait_for_selector('.item'); q.click('.item:has-text("The team")'); q.wait_for_selector('#msgs'); return q
        anna, bob, carl = person('anna@mail.example', 'Anna'), person('bob@mail.example', 'Bob'), person('carl@mail.example', 'Carl'); U = lambda q, f, t=15: pump(q, f, t); text = lambda q: q.inner_text('#talk')
        for m in ('bob', 'carl'): anna.click('#plus'); anna.fill('#who', m + '@mail.example'); anna.click('#find'); anna.fill('#text', 'hi ' + m); anna.click('#send'); anna.wait_for_selector(f'#msgs >> text=hi {m}'); anna.click('.back')
        for q in (bob, carl): q.wait_for_selector('.item'); q.click('.item'); q.click('#yes'); q.wait_for_selector('#msgs >> text=hi'); q.click('.back')
        anna.click('#plus'); anna.click('summary:has-text("A group")'); anna.fill('#gname', 'The team'); [x.check() for x in anna.locator('dialog input[type=checkbox]').all()]; anna.click('#gmake'); anna.wait_for_selector('h2:has-text("The team")'); anna.fill('#text', 'welcome all'); anna.click('#send')
        for q in (bob, carl): q.click('.item:has-text("The team")', timeout=15000); q.wait_for_selector('#msgs >> text=welcome all', timeout=15000)
        ok(bob.locator('#away').count() == 0 and bob.locator('#text').count() == 1, 'on the first day nothing is asked'); bob.fill('#text', 'half a sent'); bob.wait_for_timeout(1500); shut(carl); xa, xb = shut(anna), shut(bob)
        open(f'{tmp}/days', 'w').write('55'); bob = back(xb, 55); ok(U(bob, lambda: bob.locator('#away').count() == 1), 'back after 55 days: it says that he has been away', text(bob)); bob.wait_for_timeout(2500); say = re.sub('[\u2066-\u2069]', '', bob.inner_text('#away')) if bob.locator('#away').count() else ''
        ok('Anna, who started this group, is asked' in say, 'and who is asked', say); ok(bob.locator('#text').count() == 0 and bob.locator('#attach').count() == 0, 'there is no field to write in, and no file to send'); ok('3 members' in text(bob), 'the group is there to be read', text(bob)); bob.screenshot(path=os.environ['SHOT']) if os.environ.get('SHOT') else None
        anna = back(xa, 55); ok(U(bob, lambda: bob.locator('#away').count() == 0 and bob.locator('#text').count() == 1, 40), 'Anna opens her app: the answer comes by itself, and the field is there again', text(bob)); ok(bob.locator('#text').count() == 1 and bob.input_value('#text') == 'half a sent', 'with what he had half written')
        bob.fill('#text', 'here again') if bob.locator('#text').count() else None; bob.click('#send') if bob.locator('#send').count() else None; ok(U(anna, lambda: 'here again' in text(anna)), 'and what he writes comes', text(anna)); ok(anna.locator('#away').count() == 0, 'she who started it is never asked anything'); ok(not errs, 'no errors in the pages', errs); b.close()
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
