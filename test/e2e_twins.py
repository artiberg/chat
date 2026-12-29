"""A group where somebody has the address of a contact of mine and another key: the page says so. python e2e_twins.py [chromium|webkit]. Own servers on free ports."""
import atexit, json, os, re, shutil, signal, socket, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright
eng = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
def ports():          # free ones: several runs at a time do not meet
    l = [socket.socket() for _ in range(3)]; [s.bind(('127.0.0.1', 0)) for s in l]; r = [str(s.getsockname()[1]) for s in l]; [s.close() for s in l]; return r
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); tmp = tempfile.mkdtemp(); atexit.register(shutil.rmtree, tmp, True); PA, PB, PC = ports(); A, B, CD = (f'http://127.0.0.1:{x}' for x in (PA, PB, PC)); page, log = f'{tmp}/chat.html', f'{tmp}/log'; open(log, 'w').close()
subprocess.run(['node', 'build.mjs', f'{A},{B}', CD, page], cwd=root, check=True, stdout=subprocess.DEVNULL)
def run(*a): x = subprocess.Popen(['node', '--no-warnings', *a], cwd=root, stdout=subprocess.PIPE, text=True, env=dict(os.environ, ARTICHAT_PAGE=page)); assert 'server' in x.stdout.readline(); return x
one = lambda: run('test/serve-ring.mjs', PA, f'{tmp}/a.db', log); srv = {'a': one(), 'b': run('test/serve-ring.mjs', PB, f'{tmp}/b.db', log), 'c': run('serve-cards.mjs', PC, f'{tmp}/c.db', '--demo')}; n = bad = 0; errs = []
def ok(c, w, d=''):
    global n, bad; n += 1; bad += not c; print('ok  ' if c else 'FAIL', w, '' if c else str(d)[:300], flush=True)
def until(f, s=8):
    end = time.time() + s
    while not f() and time.time() < end: time.sleep(0.05)
    return f()

try:
    with sync_playwright() as p:
        b = (p.chromium if eng == 'chromium' else p.webkit).launch()
        def person(mail, name, again=False):
            q = b.new_context(viewport={'width': 390, 'height': 780}, service_workers='block').new_page(); q.set_default_timeout(8000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.click('#new'); q.fill('#name', mail); q.fill('#display', name); q.click('button[type=submit]')
            if again: q.wait_for_selector('text=do not come back'); q.click('button[type=submit]')
            q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden'); return q
        def find(q, mail, name): q.click('#plus'); q.fill('#who', mail); q.click('#find'); q.wait_for_selector(f'h2:has-text("{name}")'); q.click('.back')
        def group(q, title): q.click('#plus'); q.click('summary:has-text("A group")'); q.fill('#gname', title); [x.check() for x in q.locator('dialog input[type=checkbox]').all()]; q.click('#gmake'); q.wait_for_selector(f'h2:has-text("{title}")'); q.click('.back')
        anna, bo, eve = person('anna@mail.example', 'Anna'), person('bo@mail.example', 'Bo'), person('eve@mail.example', 'Eve')
        find(anna, 'bo@mail.example', 'Bo'); find(anna, 'eve@mail.example', 'Eve'); group(anna, 'True'); anna.click('.item:has-text("True")'); anna.wait_for_selector('#text'); ok(anna.locator('.twin').count() == 0, 'a group with the Bo she knows: nothing is said'); anna.click('.back')
        bo2 = person('bo@mail.example', 'Bosse', True); find(eve, 'anna@mail.example', 'Anna'); find(eve, 'bo@mail.example', 'Bosse'); group(eve, 'False')          # the same address, confirmed again by another key
        anna.wait_for_selector('.item:has-text("False")'); anna.click('.item:has-text("False")'); anna.wait_for_selector('#yes, #text')
        if anna.locator('#yes').count(): print('     (asked first:', anna.inner_text('#talk').replace('\n', ' ')[:330] + ')'); anna.click('#yes')
        anna.wait_for_selector('#text'); ok(until(lambda: anna.locator('.twin').count() == 1) and 'the address bo@mail.example and another key than the Bo you know' in re.sub('[\u2066-\u2069]', '', anna.inner_text('.twin')), 'a group with another Bo: it is said above the messages', anna.inner_text('#talk'))
        bx = anna.locator('.twin').bounding_box(); ok(bx['width'] <= 390 and bx['height'] < 160 and anna.locator('#send').is_visible(), 'it fits on a phone, with the field in sight', bx); anna.fill('#text', 'half'); anna.wait_for_timeout(1200); ok(anna.input_value('#text') == 'half' and anna.locator('.twin').count() == 1, 'it stays while one writes')
        anna.screenshot(path=os.environ['SHOT']) if os.environ.get('SHOT') else None
        anna.click('#about'); t = anna.inner_text('dialog'); ok(t.count('Not the key of') == 1 and re.search(r'Bosse.*Not the key of the .?Bo.? you know', t.replace('\n', ' ')), 'and in the list of members, at that one only', t); ok(not errs, 'no errors in the pages', errs); b.close()
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
