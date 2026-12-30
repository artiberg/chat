"""The list of who is in a group: in order, long addresses, where it opens, and the field to search in. python e2e_members.py [chromium|webkit]. Own servers on free ports."""
import atexit, json, os, re, shutil, signal, socket, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright
eng = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
def ports():          # free ones: several runs at a time do not meet
    l = [socket.socket() for _ in range(3)]; [s.bind(('127.0.0.1', 0)) for s in l]; r = [str(s.getsockname()[1]) for s in l]; [s.close() for s in l]; return r
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); tmp = tempfile.mkdtemp(); atexit.register(shutil.rmtree, tmp, True); PA, PB, PC = ports(); A, B, CD = (f'http://127.0.0.1:{x}' for x in (PA, PB, PC)); page, log = f'{tmp}/chat.html', f'{tmp}/log'; open(log, 'w').close()
src = f'{tmp}/tree'; shutil.copytree(f'{root}/src', f'{src}/src'); shutil.copy(f'{root}/build.mjs', src); shutil.copy(f'{root}/package.json', src); os.symlink(os.path.realpath(f'{root}/node_modules'), f'{src}/node_modules')
app = open(f'{src}/src/app.mjs').read(); assert app.count('const MANY = 12') == 1; open(f'{src}/src/app.mjs', 'w').write(app.replace('const MANY = 12', 'const MANY = 3'))          # "many" is four here, not thirteen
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
        LONG = 'fredrik.andersson-lindqvist5@mail.example'; people = [('bo@mail.example', 'bo Ek'), (LONG, 'Åsa Ö'), ('cecilia@mail.example', 'Cecilia')]; anna = person('anna@mail.example', 'Zara'); U = lambda f, t=12: pump(anna, f, t); qs = [person(*x) for x in people]
        for m, _ in people: anna.click('#plus'); anna.fill('#who', m); anna.click('#find'); anna.fill('#text', 'hi'); anna.click('#send'); anna.wait_for_selector('#msgs >> text=hi'); anna.click('.back'); anna.wait_for_selector('#plus')
        for q in qs: q.wait_for_selector('.item'); q.click('.item'); q.click('#yes'); q.wait_for_selector('#msgs >> text=hi'); q.click('.back')
        def group(name, n): anna.click('#plus'); anna.click('summary:has-text("A group")'); anna.fill('#gname', name); [x.check() for x in anna.locator('dialog input[type=checkbox]').all()[:n]]; anna.click('#gmake'); anna.wait_for_selector(f'h2:has-text("{name}")')
        clean = lambda t: re.sub('[\u2066-\u2069]', '', t); names = lambda q: [clean(t).split('\n')[0].strip() for t in q.locator('dialog .dev:not(.set):visible .grow').all_inner_texts()]; shot = lambda q, w: q.screenshot(path=f"{os.environ['SHOT']}-{w}.png") if os.environ.get('SHOT') else None
        group('The team', 3); anna.click('#about'); anna.wait_for_selector('#mfind'); l = names(anna); ok([x.split(' (')[0].split(' bo@')[0] for x in l][:1] == ['Zara'] and [x[:2] for x in l[1:]] == ['bo', 'Ce', 'Ås'] or [x[:2] for x in l[1:]] == ['Ås', 'bo', 'Ce'], 'me first, then by name', l)
        ok(anna.evaluate("[...document.querySelectorAll('dialog .dev')].every((d) => { const b = d.querySelector('button'); if (!b) return true; const r = document.createRange(); r.selectNodeContents(d.querySelector('.grow')); return Math.max(...[...r.getClientRects()].map((x) => x.right)) <= b.getBoundingClientRect().left; })"), 'no address runs in under a button'); ok(LONG in clean(anna.locator('dialog').evaluate('(d) => d.textContent')) and anna.evaluate('document.querySelector("dialog").scrollWidth <= document.querySelector("dialog").clientWidth'), 'and it is whole'); shot(anna, 'many')
        ok(anna.evaluate('document.activeElement.id') == 'dt', 'no keyboard comes up by itself', anna.evaluate('document.activeElement.id')); anna.fill('#mfind', 'CECIL'); ok(len(names(anna)) == 1 and names(anna)[0].startswith('Cecilia'), 'a part of a name finds one', names(anna)); anna.fill('#mfind', 'lindqvist5 ås'); ok(len(names(anna)) == 1 and names(anna)[0].startswith('Åsa'), 'so do the address and the name together', names(anna)); anna.fill('#mfind', 'nobody'); ok(names(anna) == [] and 'Nobody here by that name.' in anna.inner_text('dialog'), 'and nobody is said'); shot(anna, 'none'); anna.fill('#mfind', ''); ok(len(names(anna)) == 4 and 'Nobody here' not in anna.inner_text('dialog'), 'an empty field shows all'); 
        q = qs[0]; q.set_viewport_size({'width': 390, 'height': 340}); q.click('.item:has-text("The team")'); q.click('#yes') if q.locator('#yes').count() else None; q.click('#about'); q.wait_for_selector('dialog .dev'); q.wait_for_timeout(300); ok(q.evaluate('document.querySelector("dialog").scrollHeight > document.querySelector("dialog").clientHeight + 40') and q.evaluate('document.querySelector("dialog").scrollTop') == 0, 'for a member it opens at the top, not at Leave', q.evaluate('document.querySelector("dialog").scrollTop')); shot(q, 'member')
        q.keyboard.press('Tab'); ok(q.evaluate('document.activeElement.id') == 'mfind', 'the next one by Tab is the field'); anna.fill('#mfind', 'cecilia'); b_ = anna.locator('dialog .dev:not(.set):visible button'); b_.click(); anna.click('#sureyes'); ok(U(lambda: '3 members' in clean(anna.inner_text('#talk'))), 'Take out, twice, in a list that has been searched: the right one', anna.inner_text('#talk')[:80]); anna.click('#about'); anna.wait_for_selector('dialog .dev'); ok(any(x.startswith('Cecilia') for x in names(anna)) and anna.locator('dialog .dev:has-text("Cecilia") >> text=Add').count() == 1, 'she stands there to be added again', names(anna)); anna.click('dialog >> text=Close'); anna.wait_for_selector('dialog', state='hidden'); anna.wait_for_timeout(300)
        anna.keyboard.press('Escape'); anna.click('.back') if anna.is_visible('.back') else None; group('Two and then', 2); g_ = lambda q: clean(q.inner_text('#msgs')); anna.click('#about'); anna.wait_for_selector('#mfind'); anna.locator('dialog .dev:has-text("not in"), dialog .dev:has(button:text-is("Add"))').first.locator('button').click(); anna.wait_for_selector('dialog', state='hidden'); ok(U(lambda: 'has been added.' in g_(anna)) and 'The members changed' not in g_(anna), 'somebody is added: it says who, and not also that the members changed', g_(anna)); shot(anna, 'in')
        w = re.search(r'(.*) has been added', g_(anna)); q = qs[1] if w and w.group(1).startswith('bo') else qs[0]; q.keyboard.press('Escape'); q.click('.back') if q.is_visible('.back') else None; q.click('.item:has-text("Two and then")'); q.click('#yes') if q.locator('#yes').count() else None; ok(U(lambda: w and w.group(1) + ' has been added.' in g_(q)), 'a member reads the same', g_(q))
        ok(not errs, 'no errors in the pages', errs); b.close()
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
