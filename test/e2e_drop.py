"""A file dropped on the window: python e2e_drop.py [engine] [picture dir]. In Chromium with real drags (the browser's own input), and the drop events made by hand in the others."""
import atexit, os, re, shutil, socket, subprocess, sys, tempfile
from playwright.sync_api import sync_playwright
eng = sys.argv[1] if len(sys.argv) > 1 else 'chromium'; pics = sys.argv[2] if len(sys.argv) > 2 else None
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); tmp = tempfile.mkdtemp(); atexit.register(shutil.rmtree, tmp, True); l = [socket.socket() for _ in range(3)]; [s.bind(('127.0.0.1', 0)) for s in l]; PA, PB, PC = (s.getsockname()[1] for s in l); [s.close() for s in l]; A, B, CD = [f'http://127.0.0.1:{x}' for x in (PA, PB, PC)]
os.environ['ARTICHAT_PAGE'] = f'{tmp}/chat.html'; subprocess.run(['node', 'build.mjs', f'{A},{B}', CD, os.environ['ARTICHAT_PAGE']], cwd=root, check=True, stdout=subprocess.DEVNULL); n = bad = 0; srv = []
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
        anna, bob = person('anna@mail.example', 'Anna'), person('bob@mail.example', 'Bob')
        ev = lambda kind, sel, files=[['note.txt', 'hello']]: anna.evaluate(EV, [kind, sel, files, None])
        if eng == 'chromium':
            cdp = anna.context.new_cdp_session(anna)
            def drag(x, y, paths, *kinds):
                for k in kinds: cdp.send('Input.dispatchDragEvent', {'type': k, 'x': x, 'y': y, 'data': {'items': [], 'files': paths, 'dragOperationsMask': 1}}); anna.wait_for_timeout(60)
        ok(ev('dragover', 'body') and ev('drop', 'body') and not anna.locator('dialog[open]').count(), 'no conversation is open: the file is let go, and the browser does not take it')
        anna.click('#plus'); anna.fill('#who', 'bob@mail.example'); anna.click('#find'); anna.wait_for_selector('#text'); anna.fill('#text', 'Hej'); anna.press('#text', 'Enter'); bob.click('.item'); bob.click('#yes'); bob.wait_for_selector('#text')
        anna.fill('#text', 'half a line'); ok(ev('dragover', '#msgs') and anna.locator('#talk.drop').count() == 1, 'held over the conversation: it says where to drop')
        if pics: anna.screenshot(path=f'{pics}/drop-1.png')
        anna.wait_for_timeout(1000); ok(anna.locator('#talk.drop').count() == 0, 'and goes when the file is taken away again')
        ev('drop', '#text'); anna.wait_for_selector('#sendfile:not([disabled])'); ok('To Bob' in anna.inner_text('dialog') and 'note.txt' in anna.inner_text('dialog') and bob.locator('#msgs >> text=note.txt').count() == 0, 'dropped on the text field: it is shown, and to whom, before it goes')
        if pics: anna.screenshot(path=f'{pics}/drop-2.png')
        ev('dragover', '#talk'); ok(anna.locator('#talk.drop').count() == 0 and ev('drop', 'dialog', [['other.txt', 'x']]) and 'other.txt' not in anna.inner_text('dialog'), 'a second one while the first is asked about: let go'); anna.click('#sendfile'); bob.wait_for_selector('#msgs >> text=note.txt')
        with bob.expect_download() as dl: bob.click('#msgs button:has-text("note.txt")')
        ok(open(dl.value.path()).read() == 'hello', 'and it comes whole'); anna.wait_for_selector('dialog[open]', state='detached'); ok(anna.input_value('#text') == 'half a line', 'the half line is still there')
        ev('drop', '#msgs', [['a.txt', '1'], ['b.txt', '2']]); anna.wait_for_selector('#sendfile:not([disabled])'); t = anna.inner_text('dialog'); ok('a.txt' in t and 'b.txt' in t, 'two at once, and Enter sends them'); anna.keyboard.press('Enter'); bob.wait_for_selector('#msgs >> text=b.txt'); anna.wait_for_selector('dialog[open]', state='detached')
        ok(not anna.evaluate("() => { const d = new DataTransfer(); d.setData('text/plain', 'words'); const e = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: d }); document.querySelector('#text').dispatchEvent(e); return e.defaultPrevented; }"), 'a piece of text is not touched: it lands in the field as before')
        # in one go: between two steps of a made-up drag the browser may tell of a pointer that has not moved, which it never does during a real one (that one is below)
        own = "() => { const m = document.querySelector('#msgs'), d = new DataTransfer(); d.items.add(new File(['1'], 'own.png', { type: 'image/png' })); const go = (k) => m.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: d })); go('dragstart'); go('dragover'); go('drop'); const open = !!document.querySelector('dialog[open]'); go('dragend'); return open; }"
        ok(not anna.evaluate(own) and not anna.locator('dialog[open]').count(), 'a picture dragged out of the conversation is not offered back')
        if eng == 'chromium':
            pic = "async () => { const c = document.createElement('canvas'); c.width = c.height = 120; const i = new Image(); i.id = 'ownpic'; i.src = URL.createObjectURL(await new Promise((r) => c.toBlob(r))); await i.decode(); i.style.display = 'block'; document.querySelector('#ownpic')?.remove(); document.querySelector('#msgs').append(i); i.scrollIntoView(); if (!window.sawDrop) { window.sawDrop = []; for (const k of ['dragstart', 'drop']) addEventListener(k, (e) => sawDrop.push(k + ' ' + e.isTrusted + ' ' + [...(e.dataTransfer?.types || [])].includes('Files')), true); } const b = i.getBoundingClientRect(); return [b.x + 60, b.y + 60]; }"
            anna.wait_for_timeout(1500); x, y = anna.evaluate(pic); anna.mouse.move(x, y); anna.mouse.down()          # (placed and found in one go: the list may be drawn anew at any moment)
            for k in range(1, 12): anna.mouse.move(x + 12 * k, y - 6 * k); anna.wait_for_timeout(60)
            anna.mouse.up(); anna.wait_for_timeout(400); saw = anna.evaluate('sawDrop'); ok('dragstart true' in ' '.join(saw) and not anna.locator('dialog[open]').count(), f'nor when it is really dragged with the mouse, slowly ({saw})'); anna.evaluate("document.querySelector('#ownpic')?.remove()")
        anna.evaluate("document.querySelector('#msgs').dispatchEvent(new DragEvent('dragstart', { bubbles: true }))"); anna.mouse.move(600, 300); anna.mouse.move(610, 310); ev('drop', '#msgs', [['late.txt', '1']]); anna.wait_for_timeout(500); ok(anna.locator('dialog >> text=late.txt').count() == 1, 'the end of that drag was never told (the list was drawn anew): the next file is taken all the same')
        if anna.locator('dialog[open]').count(): anna.click('dialog >> text=Cancel')
        gap = "() => { const drop = (n) => { const d = new DataTransfer(); d.items.add(new File(['1'], n, { type: 'text/plain' })); document.querySelector('#msgs').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d })); }; [...document.querySelectorAll('dialog button')].find((b) => b.textContent === 'Cancel').click(); drop('quick.txt'); }"
        ev('drop', '#msgs', [['first.txt', '1']]); anna.wait_for_selector('dialog >> text=first.txt'); anna.evaluate(gap); anna.wait_for_timeout(1500); anna.wait_for_timeout(1500); ok(anna.locator('dialog[open]').count() == 1 and 'quick.txt' in anna.inner_text('dialog') and anna.locator('dialog >> text=Cancel').count() == 1, 'one window is closed and the next opens at once: it is whole ' + repr(anna.inner_text('dialog')[:60]))
        anna.keyboard.press('Escape'); anna.wait_for_timeout(400)
        anna.evaluate("() => { const i = document.createElement('i'); document.querySelector('#msgs').append(i); i.dispatchEvent(new DragEvent('dragstart', { bubbles: true })); i.remove(); i.dispatchEvent(new DragEvent('dragend', { bubbles: true })); }"); ev('dragover', '#msgs'); ev('drop', '#msgs', [['desk.txt', '1']]); anna.wait_for_timeout(500); ok(anna.locator('dialog[open]').count() == 1 and 'desk.txt' in anna.inner_text('dialog'), 'a picture was dragged out and its place drawn anew meanwhile: the next file, straight from the desktop, is taken')
        if anna.locator('dialog[open]').count(): anna.click('dialog >> text=Cancel')
        if eng == 'chromium':
            url = anna.url; drag(700, 300, [big], 'dragEnter', 'dragOver', 'drop'); anna.wait_for_selector('#sendfile:not([disabled])'); ok('two.txt' in anna.inner_text('dialog'), 'a real drag from outside'); anna.click('#sendfile'); bob.wait_for_selector('#msgs >> text=two.txt'); anna.wait_for_selector('dialog[open]', state='detached')
            drag(700, 300, [f'{tmp}/folder'], 'dragEnter', 'dragOver', 'drop'); anna.wait_for_selector('dialog >> text=A folder cannot be sent'); ok(True, 'a folder: says so'); anna.click('dialog >> text=Close'); ok(anna.url == url, 'and the app is still there')
        ok(not errs, 'no errors ' + ' | '.join(errs)[:300]); b.close()
finally:
    for x in srv: x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
