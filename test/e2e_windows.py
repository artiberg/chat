"""The windows: nothing dangerous or silent under the first key, always a way out, seen with forced colours too, room between the buttons. python e2e_windows.py [chromium|webkit|firefox]. Own servers on free ports."""
import atexit, json, os, re, shutil, signal, socket, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright
eng = sys.argv[1] if len(sys.argv) > 1 else 'chromium'
def ports():          # free ones: several runs at a time do not meet
    l = [socket.socket() for _ in range(3)]; [s.bind(('127.0.0.1', 0)) for s in l]; r = [str(s.getsockname()[1]) for s in l]; [s.close() for s in l]; return r
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); tmp = tempfile.mkdtemp(); atexit.register(shutil.rmtree, tmp, True); PA, PB, PC = ports(); A, B, CD = (f'http://127.0.0.1:{x}' for x in (PA, PB, PC)); page, log = f'{tmp}/chat.html', f'{tmp}/log'; open(log, 'w').close()
src = f'{tmp}/tree'; shutil.copytree(f'{root}/src', f'{src}/src'); shutil.copy(f'{root}/build.mjs', src); shutil.copy(f'{root}/package.json', src); os.symlink(os.path.realpath(f'{root}/node_modules'), f'{src}/node_modules')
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
        b = getattr(p, eng).launch()
        clean = lambda t: re.sub('[\u2066-\u2069]', '', t); shot = lambda q, w: q.screenshot(path=f"{os.environ['SHOT']}-{w}.png") if os.environ.get('SHOT') else None
        big = lambda q: (q.set_viewport_size({'width': 320, 'height': 640}), q.evaluate("document.documentElement.style.fontSize = '200%'"))
        def person(mail, name, **more):
            c = b.new_context(viewport={'width': 390, 'height': 780}, service_workers='block', **more); c.add_init_script("{ const f = Date.now; window.__d = Number(localStorage.getItem('d') || 0); Date.now = () => f() + window.__d * 86400000; }"); q = c.new_page(); q.set_default_timeout(8000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.click('#new'); q.fill('#name', mail); q.fill('#display', name); q.click('button[type=submit]')
            q.wait_for_selector('text=the code is')
            if mail.startswith('anna'):
                gap = lambda a, b_: q.evaluate("([a, b]) => { const r = document.querySelector(a).getBoundingClientRect(), s = document.querySelector(b).getBoundingClientRect(); return Math.max(s.top - r.bottom, r.top - s.bottom); }", [a, b_]); l = [gap('#wrongmail', x) for x in ('#mailagain', '#maillater')]; ok(min(l) >= 8, 'just created: "Wrong address?" throws the identity away, so it does not touch its neighbours', l); shot(q, 'mail'); q.wait_for_timeout(200)
                big(q); w = q.evaluate("(() => { const i = document.querySelector('#mailcode'), s = getComputedStyle(i), c = document.createElement('canvas').getContext('2d'); c.font = s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily; return (i.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)) / (c.measureText('8').width + parseFloat(s.letterSpacing)); })()"); ok(w >= 6, 'a narrow phone with twice the size of text: at least six of the eight digits are seen', w); shot(q, 'mail-large'); q.evaluate("document.documentElement.style.fontSize = ''"); q.set_viewport_size({'width': 390, 'height': 780})
            q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden'); return q
        anna, bo = person('anna@mail.example', 'Anna', **({} if eng == 'webkit' else {'forced_colors': 'active'})), person('bo@mail.example', 'Bo')
        anna.click('#plus'); anna.fill('#who', 'bo@mail.example'); anna.click('#find'); anna.fill('#text', 'hi Bo'); anna.click('#send'); bo.wait_for_selector('.item'); bo.click('.item'); bo.click('#yes'); bo.wait_for_selector('#text'); anna.wait_for_selector('#about')
        # ---- a person's window, opened by the keyboard: a second press on the same key changes nothing
        for key in ('Enter', 'Space'):
            bo.focus('#about'); bo.keyboard.press(key); bo.wait_for_selector('dialog .switch'); was = bo.get_attribute('dialog .switch', 'aria-checked'); f = bo.evaluate("document.activeElement.className + '#' + document.activeElement.id"); bo.keyboard.press(key); bo.wait_for_timeout(400); ok(bo.get_attribute('dialog .switch', 'aria-checked') == was, f"a person's window, {key} twice: the notifications are as they were", (was, f)); bo.keyboard.press('Escape'); bo.wait_for_selector('dialog', state='hidden')
        big(bo); bo.focus('#about'); bo.keyboard.press('Enter'); bo.wait_for_selector('dialog .switch'); bo.wait_for_timeout(200); ok(bo.evaluate("document.querySelector('#dlg').scrollTop") == 0, 'large text: it opens at the top, with the name'); bo.keyboard.press('Escape'); bo.evaluate("document.documentElement.style.fontSize = ''"); bo.set_viewport_size({'width': 390, 'height': 780}); bo.wait_for_selector('dialog', state='hidden')
        # ---- forced colours: only borders and the system's own colours are left
        if eng != 'webkit':
            anna.click('#about'); look = "(() => { const l = [...document.querySelectorAll('dialog .switch')].filter((x) => x.offsetWidth); return l.map((x) => { const a = getComputedStyle(x, '::before'), b = getComputedStyle(x, '::after'); return [parseFloat(a.borderTopWidth), a.backgroundColor !== b.backgroundColor]; }); })()"; l = anna.evaluate(look); ok(l and all(x[0] >= 1 and x[1] for x in l), 'forced colours: the switch has an edge, and its knob is seen', l); shot(anna, 'forced'); anna.keyboard.press('Escape'); anna.wait_for_selector('dialog', state='hidden')
        # ---- the way out is the window's own foot: the whole width, at the very bottom, the last one for the keyboard too, and no button beside it
        foot = """(() => { const d = document.querySelector('#dlg'), r = d.getBoundingClientRect(), l = [...d.querySelectorAll('.end button')].filter((x) => x.offsetWidth), e = l.at(-1), s = e.getBoundingClientRect(); d.scrollTop = d.scrollHeight; const t = e.getBoundingClientRect(), k = l.slice(0, -1).map((x) => x.getBoundingClientRect()); return [e.textContent, Math.round(Math.abs(t.left - r.left) + Math.abs(t.right - r.right)), Math.round(Math.abs(r.bottom - t.bottom)), t.height >= 43.5, k.every((x) => x.bottom <= t.top), d.scrollWidth <= d.clientWidth + 1]; })()"""
        for wide in ((390, 780), (1200, 820)):
            bo.set_viewport_size({'width': wide[0], 'height': wide[1]})
            if bo.locator('.back').count() and bo.is_visible('.back'): bo.click('.back')
            for way, word in (('#plus', 'Close'), ('#me', 'Close')):
                bo.click(way); bo.wait_for_selector('dialog .end'); bo.wait_for_timeout(150); f = bo.evaluate(foot); ok(f == [word, 0, 0, True, True, True], f'{way}, {wide[0]} wide: {word} is the foot of the window', f); shot(bo, f'foot{way[1:]}{wide[0]}'); bo.click(f'dialog .end >> text={word}'); bo.wait_for_selector('dialog', state='hidden')
        bo.set_viewport_size({'width': 390, 'height': 780}); bo.click('.item'); bo.wait_for_selector('#text')
        # ---- a picture opens by the keyboard and stays open, also when the key is held; Tab goes as one sees it: Close, Save
        import zlib, struct; chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d)); png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 60, 40, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress((b'\0' + b'\x30\x60\x90' * 60) * 40)) + chunk(b'IEND', b'')
        with bo.expect_file_chooser() as fc: bo.click('#attach')
        fc.value.set_files({'name': 'lake.png', 'mimeType': 'image/png', 'buffer': png}); bo.wait_for_selector('#sendfile:not([disabled])'); bo.click('#sendfile'); bo.wait_for_selector('#msgs img.pic', timeout=20000); bo.wait_for_selector('dialog', state='hidden')
        bo.focus('#msgs img.pic'); bo.evaluate("document.querySelector('#msgs img.pic').closest('.m').id = 'before'"); anna.fill('#text', 'one more'); anna.click('#send'); bo.wait_for_selector('.m >> text="one more"'); bo.wait_for_timeout(300); ok(bo.evaluate("!document.querySelector('#before') && document.activeElement.className") == 'pic', 'a message comes while the keyboard is on a picture: it stays there', bo.evaluate("[!!document.querySelector('#before'), document.activeElement.className]"))
        for times in (1, 5):
            bo.focus('#msgs img.pic')
            for _ in range(times): bo.keyboard.down('Enter'); bo.wait_for_timeout(60)
            bo.keyboard.up('Enter'); bo.wait_for_timeout(300); ok(bo.is_visible('dialog img.big'), f'a picture, Enter {times} time(s) without letting go: it is open')
            if not bo.is_visible('dialog img.big'): bo.focus('#msgs img.pic'); bo.click('#msgs img.pic')
            l = bo.evaluate("(() => [...document.querySelectorAll('dialog .end button')].map((x) => [x.textContent, x.getBoundingClientRect().x]))()"); ok(l[0][0] == 'Close' and l[0][1] < l[1][1], 'on a picture: Close, and to its right what saves it, for the keyboard too', l); bo.keyboard.press('Escape'); bo.wait_for_selector('dialog', state='hidden')
        # ---- a device is added, and the servers fall silent just then: there is a way out
        bo.click('.back'); size = bo.viewport_size; big(bo); bo.wait_for_timeout(300); m = bo.evaluate("['#ring', '#plus', '#me'].map((x) => { const r = document.querySelector(x).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), innerWidth]; })"); ok(all(0 <= l < r <= w for l, r, w in m) and bo.get_attribute('#plus', 'aria-label') == 'New chat', 'the list, a narrow phone with twice the size of text: the ring, New and Me are all on the screen', m); bo.click('#me'); bo.evaluate("document.querySelectorAll('#dlg details').forEach((d) => d.open = true)"); bo.wait_for_timeout(300); m = bo.evaluate("(() => { const d = document.querySelector('#dlg'); return [d.scrollWidth, d.clientWidth, d.querySelectorAll('details[open]').length]; })()"); ok(m[2] > 0 and m[0] <= m[1], 'Me with its folds open, a narrow phone with twice the size of text: nothing is wider than the window', m)
        bo.evaluate("(() => { document.documentElement.style.fontSize = ''; document.querySelectorAll('#dlg details').forEach((d) => d.open = false); })()"); bo.set_viewport_size(size); bo.click('#adddev'); bo.wait_for_selector('#devdigits'); was = bo.viewport_size; bo.set_viewport_size({'width': 320, 'height': 568}); bo.wait_for_timeout(300); m = bo.evaluate("(() => { const d = document.querySelector('#dlg'), r = document.querySelector('#devdigits').getBoundingClientRect(), v = d.getBoundingClientRect(); return [d.scrollTop, Math.round(r.bottom), Math.round(v.bottom), d.scrollWidth - d.clientWidth]; })()"); ok(m[0] == 0 and 0 < m[1] <= m[2] and m[3] <= 0, 'Add a device on the smallest phone: the digits are seen without scrolling', m); big(bo); bo.wait_for_timeout(300); m = bo.evaluate("(() => { const r = document.querySelector('#square').getBoundingClientRect(), v = document.querySelector('#dlg').getBoundingClientRect(); return [r.left, r.right, v.left, v.right].map(Math.round); })()"); ok(m[2] < m[0] and m[1] < m[3] and m[1] - m[0] >= 120, '     and with twice the size of text the square is whole: a camera can read it', m); bo.evaluate("document.documentElement.style.fontSize = ''"); bo.set_viewport_size(was); d = bo.inner_text('#devdigits'); c2 = b.new_context(viewport={'width': 390, 'height': 780}, service_workers='block'); two = c2.new_page(); two.set_default_timeout(8000); two.goto(A + '/chat.html'); two.click('#link'); two.fill('#name', 'bo@mail.example'); two.fill('#digits', d); two.click('button[type=submit]'); bo.wait_for_selector('#devyes', timeout=20000)
        shut = 'dialog .end > button:text-is("Close")'; ok(not bo.is_visible(shut), 'a question with its own two answers: no third'); shot(bo, 'ask'); [srv[k].send_signal(signal.SIGSTOP) for k in 'ab']; bo.click('#devyes'); bo.wait_for_timeout(700); ok(bo.is_visible(shut) and not bo.is_visible('#devyes'), 'Add this device, and no answer: it is said that it goes on, and Close is there', clean(bo.inner_text('dialog'))); shot(bo, 'adding'); [srv[k].send_signal(signal.SIGCONT) for k in 'ab']
        ok(pump(bo, lambda: 'is added' in bo.inner_text('dialog'), 45), 'the servers answer again: the device is added', clean(bo.inner_text('dialog'))); ok(not errs, 'no errors in the pages', errs); b.close()
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
