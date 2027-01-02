"""A PDF opens in a new tab on a computer, as a PDF and as nothing else; Save stands beside it: python e2e_pdf.py [chromium|webkit|firefox]; SHOTS=FOLDER for pictures."""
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
        b = p.chromium.launch(channel='chromium') if eng == 'chromium' else p.firefox.launch(firefox_user_prefs={'pdfjs.disabled': False}) if eng == 'firefox' else p.webkit.launch()          # the small Chromium of the other tests has no viewer
        def person(mail, name, w=390):
            q = b.new_context(viewport={'width': w, 'height': 700}).new_page(); q.set_default_timeout(8000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.click('#new'); q.fill('#name', mail); q.fill('#display', name); q.click('button[type=submit]')
            q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden'); return q
        # a PDF made here: one page, one line; and files that only say that they are one
        o = [b'<</Type/Catalog/Pages 2 0 R>>', b'<</Type/Pages/Kids[3 0 R]/Count 1>>', b'<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>>>>>>>', b'<</Length 44>>stream\nBT /F 24 Tf 40 100 Td (One line of text) Tj ET\nendstream']; pdf, at = b'%PDF-1.4\n', []
        for k, x in enumerate(o): at.append(len(pdf)); pdf += b'%d 0 obj' % (k + 1) + x + b'endobj\n'
        x0 = len(pdf); pdf += b'xref\n0 5\n0000000000 65535 f \n' + b''.join(b'%010d 00000 n \n' % x for x in at) + b'trailer<</Size 5/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF' % x0
        evil = b'<!doctype html><title>x</title><script>document.title = "RAN " + !!window.opener</script>'; files = {'plan.pdf': ('application/pdf', pdf), 'page.pdf': ('application/pdf', evil), 'both.pdf': ('application/pdf', evil + b'%PDF-1.4'), 'real.html': ('text/html', evil), 'drawing.svg': ('image/svg+xml', b'<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'), 'noname': ('application/pdf', pdf), 'big.pdf': ('application/pdf', pdf + b'\n' + b'%' * 300_000)}
        anna, bob = person('anna@mail.example', 'Anna Holm'), person('bob@mail.example', 'Bob', 900); box = lambda q, f: q.locator(f'.m:has(.file:has-text("{f}"))')
        anna.click('#plus'); anna.fill('#who', 'bob@mail.example'); anna.click('#find'); anna.fill('#text', 'Hello Bob'); anna.click('#send'); bob.wait_for_selector('.item'); bob.click('.item'); bob.click('#yes'); bob.fill('#text', 'hello'); bob.click('#send'); anna.wait_for_selector('#msgs >> text=hello')
        for f, (t, d) in files.items(): 
            with anna.expect_file_chooser() as fc: anna.click('#attach')
            fc.value.set_files({'name': f, 'mimeType': t, 'buffer': d}); anna.click('dialog button:text-is("Send")'); anna.wait_for_selector('dialog', state='hidden', timeout=15000); box(bob, f).wait_for(timeout=15000)
        shot(bob, 'pdf'); ok([f for f in files if box(bob, f).locator('.savepdf').count()] == ['plan.pdf', 'page.pdf', 'both.pdf', 'noname', 'big.pdf'], 'Save stands beside what is called a PDF, and only there')
        kinds = """(() => { window.made = []; const f = URL.createObjectURL; URL.createObjectURL = (b) => { window.made.push(b.type); return f.call(URL, b); }; })()"""; bob.evaluate(kinds)
        def press(f):          # what comes: a tab, a download, or neither
            new, down = [], []; g = lambda q: new.append(q); h = lambda d: down.append(d.suggested_filename); bob.context.on('page', g); bob.on('download', h); bob.evaluate('window.made = []'); box(bob, f).locator('button.file').click(); bob.wait_for_timeout(2500); bob.context.remove_listener('page', g); bob.remove_listener('download', h); return new, down, bob.evaluate('window.made'), box(bob, f).inner_text()
        for f in ('plan.pdf', 'noname', 'big.pdf'):
            new, down, made, _ = press(f); ok(len(new) == 1 and not down and made[-1] == 'application/pdf', f'{f}: one new tab, nothing among the downloads of the app, and it is given as a PDF', (len(new), down, made))
            if eng != 'webkit': ok(new and not new[0].is_closed() and new[0].url.startswith('blob:' + A), '     the tab has the file', [q.url for q in new])          # WebKit on Linux has no viewer
            if eng != 'webkit' and f == 'plan.pdf' and new: new[0].wait_for_timeout(1500); SH and eng == 'chromium' and new[0].screenshot(path=f'{SH}/{eng}-tab.png')
            [q.close() for q in new if not q.is_closed()]
        new, down, made, t = press('page.pdf'); ok(all(q.is_closed() for q in new) and not down and 'application/pdf' not in made and 'This is no PDF' in t, 'a page that calls itself a PDF: the tab is shut again, and it is said why', t)
        new, down, made, t = press('both.pdf'); ok(made[-1:] == ['application/pdf'] and not any('RAN' in q.title() for q in new if not q.is_closed()), 'a page with the mark of a PDF in it is given as a PDF: nothing in it runs', made); [q.close() for q in new if not q.is_closed()]
        with anna.expect_file_chooser() as fc: anna.click('#attach')
        fc.value.set_files({'name': 'late.pdf', 'mimeType': 'application/pdf', 'buffer': evil + b' ' * 300_000}); anna.click('dialog button:text-is("Send")'); anna.wait_for_selector('dialog', state='hidden', timeout=15000); box(bob, 'late.pdf').wait_for(timeout=15000); bob.wait_for_timeout(500)
        bob.evaluate("() => { const f = window.fetch; window.fetch = async (...a) => { const r = await f(...a); await new Promise((k) => setTimeout(k, 1500)); return r; }; window.fast = () => { window.fetch = f; }; window.was = [...document.querySelectorAll('.m')].find((m) => m.textContent.includes('late.pdf')).querySelector('.file'); }")
        new = []; g = lambda q: new.append(q); bob.context.on('page', g); box(bob, 'late.pdf').locator('button.file').click(); bob.wait_for_timeout(300); bob.fill('#text', 'written while it comes'); bob.click('#send'); bob.wait_for_timeout(9000); bob.context.remove_listener('page', g); bob.bring_to_front(); bob.fill('#text', 'and after it'); bob.click('#send'); bob.wait_for_function('!window.was.isConnected'); bob.wait_for_timeout(2500); t = box(bob, 'late.pdf').inner_text()
        ok(not bob.evaluate('window.was.isConnected') and 'This is no PDF' in t, 'the chat is drawn anew while it comes: what went wrong is said where it is seen', (bob.evaluate('window.was.isConnected'), t)); [q.close() for q in new if not q.is_closed()]
        with anna.expect_file_chooser() as fc: anna.click('#attach')
        fc.value.set_files({'name': 'gone.pdf', 'mimeType': 'application/pdf', 'buffer': pdf + b' ' * 300_000}); anna.click('dialog button:text-is("Send")'); anna.wait_for_selector('dialog', state='hidden', timeout=15000); box(bob, 'gone.pdf').wait_for(timeout=15000); bob.wait_for_timeout(500)
        with bob.expect_popup() as w: box(bob, 'gone.pdf').locator('button.file').click()
        w.value.goto(B + '/chat.html'); w.value.wait_for_timeout(8000); bob.bring_to_front(); bob.evaluate('window.fast()'); t = box(bob, 'gone.pdf').inner_text(); ok(not w.value.is_closed() and w.value.url == B + '/chat.html' and t.split('Save')[1].strip()[:2].isdigit(), 'whoever goes to another page in the new tab meanwhile keeps that page, and nothing is said', (w.value.is_closed(), w.value.url, t)); w.value.close()
        for f in ('real.html', 'drawing.svg'): new, down, made, _ = press(f); ok(not new and down == [f] and not set(made) & {'text/html', 'image/svg+xml'}, f'{f}: saved as before, never opened', (len(new), down, made))
        if eng != 'firefox':
            with bob.expect_download() as d: box(bob, 'plan.pdf').locator('.savepdf').evaluate('(x) => x.click()')
            ok(d.value.suggested_filename == 'plan.pdf' and open(d.value.path(), 'rb').read() == pdf, 'Save: under its own name, each byte')
        bob.evaluate("() => { Object.defineProperty(navigator, 'pdfViewerEnabled', { value: false, configurable: true }); window.was = [...document.querySelectorAll('.m')].find((m) => m.textContent.includes('plan.pdf')).querySelector('.file'); }"); bob.fill('#text', 'no viewer'); bob.click('#send'); bob.wait_for_function('!window.was.isConnected'); ok(not box(bob, 'plan.pdf').locator('.savepdf').count(), 'a browser without a viewer: one button, as before')
        if eng != 'firefox': new, down, made, t = press('plan.pdf'); ok(not new and down == ['plan.pdf'], '     and it is saved under its own name, no empty tab', (len(new), down)); [q.close() for q in new if not q.is_closed()]
        bob.evaluate("() => { delete navigator.pdfViewerEnabled; window.was = [...document.querySelectorAll('.m')].find((m) => m.textContent.includes('plan.pdf')).querySelector('.file'); }"); bob.fill('#text', 'a viewer again'); bob.click('#send'); bob.wait_for_function('!window.was.isConnected')
        bob.evaluate('window.open = () => null'); new, down, made, t = press('plan.pdf'); ok(not new and 'did not let a new tab open' in t, 'a browser that stops the tab: it says what to do', t); phone = b.new_context(viewport={'width': 390, 'height': 700}, has_touch=True, **({'is_mobile': True} if eng != 'firefox' else {})).new_page(); ok(phone.evaluate("matchMedia('(hover:none) and (pointer:coarse)').matches") or eng == 'firefox', 'a phone is known by its touch, and has it as before')
        bob.evaluate('() => { document.documentElement.style.fontSize = "200%"; }'); bob.set_viewport_size({'width': 320, 'height': 568}); bob.wait_for_timeout(300); ok(bob.evaluate('document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".savepdf")].every((x) => x.getBoundingClientRect().right <= innerWidth)'), 'it has room at 320 px with the text at 200 %'); shot(bob, 'pdf-small'); ok(not errs, 'no error in the page', errs)
        if eng == 'firefox':          # last, for the page then waits for ever in the test tool: it saves a PDF and then shows it, from the disk: that is its own way, also without us
            new = []; bob.context.on('page', lambda q: new.append(q)); box(bob, 'plan.pdf').locator('.savepdf').evaluate('(x) => x.click()'); bob.wait_for_timeout(2500); ok(len(new) == 1 and not new[0].url.startswith('blob:'), 'Save: Firefox has it on the disk', [q.url[:40] for q in new]); [q.close() for q in new]
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
