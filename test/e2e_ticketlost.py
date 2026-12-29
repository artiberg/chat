"""Eve is taken out while Bob has the app closed, and invitations are lost: the word in the old list brings him the new one, and he writes on. Then Dan, and Bob's app cannot read the key in that word: he is told, and what he wrote stays: python e2e_ticketlost.py [engine] [picture dir]."""
import atexit, os, re, shutil, socket, sqlite3, subprocess, sys, tempfile
from playwright.sync_api import sync_playwright
eng = sys.argv[1] if len(sys.argv) > 1 else 'chromium'; pics = sys.argv[2] if len(sys.argv) > 2 else None
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); tmp = tempfile.mkdtemp(); atexit.register(shutil.rmtree, tmp, True); l = [socket.socket() for _ in range(3)]; [s.bind(('127.0.0.1', 0)) for s in l]; PA, PB, PC = (s.getsockname()[1] for s in l); [s.close() for s in l]; A, B, CD = [f'http://127.0.0.1:{x}' for x in (PA, PB, PC)]
os.environ['ARTICHAT_PAGE'] = f'{tmp}/chat.html'; src = f'{tmp}/tree'; shutil.copytree(f'{root}/src', f'{src}/src'); [shutil.copy(f'{root}/{f}', src) for f in ('build.mjs', 'package.json')]; os.symlink(os.path.realpath(f'{root}/node_modules'), f'{src}/node_modules')
js = open(f'{src}/src/client.mjs').read(); F = '  follow(c, g, body) {\n'; assert js.count(F) == 1; open(f'{src}/src/client.mjs', 'w').write(js.replace(F, F + '    if (globalThis.__nokey) return;\n'))          # the page of this test only: an app that gets nothing out of the key
subprocess.run(['node', 'build.mjs', f'{A},{B}', CD, os.environ['ARTICHAT_PAGE']], cwd=src, check=True, stdout=subprocess.DEVNULL); n = bad = 0; srv = []
def up(*a): x = subprocess.Popen(['node', '--no-warnings', *a], cwd=root, stdout=subprocess.PIPE, text=True); srv.append(x); assert 'server' in x.stdout.readline()
def ok(c, w):
    global n, bad; n += 1; bad += not c; print('ok  ' if c else 'FAIL', w, flush=True)
EV = """([kind, sel, files, dir]) => { const d = new DataTransfer(); for (const [n, t] of files) d.items.add(new File([t], n, { type: 'text/plain' })); const e = new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer: d }); document.querySelector(sel).dispatchEvent(e); return e.defaultPrevented; }"""
try:
    up('serve.mjs', str(PA), f'{tmp}/a.db'); up('serve.mjs', str(PB), f'{tmp}/b.db'); up('serve-cards.mjs', str(PC), f'{tmp}/c.db', '--demo')
    big = f'{tmp}/two.txt'; open(big, 'w').write('from the desktop'); os.mkdir(f'{tmp}/folder'); open(f'{tmp}/folder/x', 'w').write('x')
    with sync_playwright() as p:
        b = getattr(p, eng).launch(); errs = []
        def person(mail, name, w=1100):
            q = b.new_context(viewport={'width': w, 'height': 760}).new_page(); q.set_default_timeout(15000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.click('#new'); q.fill('#name', mail); q.fill('#display', name); q.click('button[type=submit]')
            q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('#plus'); return q
        anna, bob, eve, dan = person('anna@mail.example', 'Anna'), person('bob@mail.example', 'Bob'), person('eve@mail.example', 'Eve'), person('dan@mail.example', 'Dan')
        for m in ('bob', 'eve', 'dan'): anna.click('#plus'); anna.fill('#who', m + '@mail.example'); anna.click('#find'); anna.wait_for_selector('#text'); anna.wait_for_timeout(300)
        anna.click('#plus'); anna.click('summary:has-text("A group")'); anna.fill('#gname', 'Julafton'); [x.check() for x in anna.locator('dialog input[type=checkbox]').all()]; anna.click('#gmake'); anna.wait_for_selector('h2:has-text("Julafton")'); anna.fill('#text', 'Hej'); anna.press('#text', 'Enter')
        for q in (bob, eve, dan): q.click('.item'); q.click('#yes'); q.wait_for_selector('#text'); q.click('.item:has-text("Julafton")'); q.wait_for_selector('#msgs >> text=Hej')          # a yes to Anna, who asked first; then her group is shown
        def out(name, q):          # Bob is away; that one is taken out; whatever lies in the inboxes is lost
            bob.fill('#text', 'before ' + name); bob.press('#text', 'Enter'); q.wait_for_selector(f'#msgs >> text=before {name}'); bob.wait_for_timeout(1500); bob.goto('about:blank')
            anna.click('#talk .who button'); anna.wait_for_selector('dialog[open]'); row = anna.locator(f'dialog .dev:has-text("{name}") button'); row.last.click(); anna.wait_for_selector(f'text=/^Take out .*{name}.*[?]/'); anna.click('#sureyes'); anna.wait_for_timeout(2500)
            if anna.locator('dialog[open]').count(): anna.click('dialog >> text=Close')
            if pics: anna.screenshot(path=f'{pics}/tl-anna-{name}.png')
            for f in ('a', 'b'): d = sqlite3.connect(f'{tmp}/{f}.db', timeout=5); d.execute("DELETE FROM blobs WHERE addr LIKE 'inbox:%'"); d.commit(); d.close()
        def back(name):
            bob.goto(A + '/chat.html'); bob.wait_for_selector('.item:has-text("Julafton")'); bob.wait_for_timeout(2500); bob.click('.item:has-text("Julafton")'); bob.wait_for_selector('#text'); bob.fill('#text', 'about ' + name); bob.press('#text', 'Enter'); bob.wait_for_timeout(1500)
            if pics: bob.screenshot(path=f'{pics}/tl-bob-{name}.png')
            return bob.inner_text('#notsent') if bob.locator('#notsent').count() else ''
        out('Eve', eve); t = back('Eve'); anna.wait_for_selector('#msgs >> text=about Eve'); ok(t == '' and bob.input_value('#text') == '', 'the word in the old list brings him the new one: he writes on, and Anna reads it'); ok('no longer in the group' in bob.inner_text('#talk'), 'the page has told him that Eve is out'); ok(eve.locator('#msgs >> text=about Eve').count() == 0, 'Eve does not read it')
        out('Dan', dan); bob.add_init_script('window.__nokey = 1'); t = back('Dan'); ok('Nothing is sent before it comes' in t, 'without the key he is told why nothing is sent'); seen = bob.inner_text('#talk'); ok(re.search(r'Dan[^\n]*no longer in the group', seen) is not None, 'the page has told him that Dan is out'); ok(bob.input_value('#text') == 'about Dan', 'what he wrote is still in the field'); ok(all(q.locator('#msgs >> text=about Dan').count() == 0 for q in (dan, eve, anna)), 'nobody reads it, Dan least of all')
        ok(not errs, 'no errors ' + ' | '.join(errs)[:300]); b.close()
finally:
    for x in srv: x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
