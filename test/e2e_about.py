"""The ring in the top bar: the name, the version, and the notices of others: python e2e_about.py [engine] [picture dir]."""
import atexit, json, os, re, shutil, socket, subprocess, sys, tempfile, urllib.request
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
        def person(mail, name, w=1100, **o):
            q = b.new_context(viewport={'width': w, 'height': 760}, **o).new_page(); q.set_default_timeout(15000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.click('#new'); q.fill('#name', mail); q.fill('#display', name); q.click('button[type=submit]')
            q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('#plus'); return q
        anna = person('anna@mail.example', 'Anna')
        fits = "() => { const h = document.querySelector('.side .top h1'); return [h.innerText.trim(), h.scrollWidth <= h.clientWidth, h.scrollWidth, h.clientWidth]; }"
        for wide in (1280, 720, 412, 390, 375, 360, 320):
            anna.set_viewport_size({'width': wide, 'height': 800}); anna.wait_for_timeout(120); r = anna.evaluate(fits); ok(r[1] and r[0] == ('Chat' if wide < 352 else 'Arti Berg Chat'), f'at {wide} the bar says {r[0]!r}, whole ({r[2]} of {r[3]})')
        anna.set_viewport_size({'width': 1280, 'height': 800})
        ok(anna.title() == 'Arti Berg Chat', 'the tab says the whole name'); ok('fill=%27%23F6502C%27' in anna.get_attribute('link[rel=icon]', 'href'), 'and shows the ring'); box = anna.locator('#ring').bounding_box(); ok(box['width'] >= 43.9 and box['height'] >= 43.9, 'the ring is large enough for a finger')
        if pics: anna.screenshot(path=f'{pics}/ring-1.png')
        anna.focus('#ring'); anna.keyboard.press('Enter'); anna.wait_for_selector('dialog[open]'); t = anna.inner_text('dialog'); ok('Arti Berg Chat' in t and re.search(r'Version \S+, build [0-9a-f]{8}\b', t), 'it says the name and the version: ' + anna.inner_text('#version')); ok(all(x in t for x in ('© 2026 Borgvolt Precision AB', 'Design and architecture: Frans Lundberg', 'Code: Arti Berg and Erik Lind', 'Arti and Erik are consultants, and they are AI.', 'Hire them at arti.se')) and '__' not in t, 'the copyright, and who made it, and nothing left unfilled'); a = anna.locator('dialog a').all(); ok([(x.get_attribute('href'), x.get_attribute('target'), x.get_attribute('rel')) for x in a] == [(x, '_blank', 'noopener noreferrer') for x in ('https://arti.se', 'https://github.com/artiberg/chat')], 'arti.se is a link, and the source code'); ok('Open source, AGPL-3.0, without warranty.' in t.split('Licences of what')[0], 'and its licence is said')
        if pics: anna.screenshot(path=f'{pics}/ring-2.png')
        anna.click('#notices summary'); t = anna.inner_text('#notices'); ok(all(w in t for w in ('© 2026 Borgvolt Precision AB', 'Source code: https://github.com/artiberg/chat', '@noble/curves', 'Paul Miller', 'UNICODE LICENSE V3', 'SIL OPEN FONT LICENSE')), 'the notices can be read there'); ok(anna.evaluate("document.documentElement.scrollWidth <= innerWidth && document.querySelector('dialog').scrollWidth <= document.querySelector('dialog').clientWidth"), 'nothing sticks out')
        if pics: anna.screenshot(path=f'{pics}/ring-3.png')
        anna.set_viewport_size({'width': 360, 'height': 700}); ok(anna.evaluate("document.documentElement.scrollWidth <= innerWidth && document.querySelector('dialog').scrollWidth <= document.querySelector('dialog').clientWidth"), 'nor on a narrow phone')
        if pics: anna.screenshot(path=f'{pics}/ring-4.png')
        anna.click('dialog >> text=Close'); anna.wait_for_selector('dialog[open]', state='detached')
        if pics: anna.screenshot(path=f'{pics}/ring-5.png')
        m = json.load(urllib.request.urlopen(A + '/manifest.webmanifest')); ok(m['name'] == 'Arti Berg Chat' and m['short_name'] == 'Chat', "under the icon: 'Chat'"); w = urllib.request.urlopen(A + '/sw.js').read().decode(); ok("? 'Chat' : 'Arti Berg Chat', { body: 'Something new'" in w and '__' not in w, 'and in the notice on the phone'); ok(anna.evaluate("document.querySelector('meta[name=apple-mobile-web-app-title]').content") == 'Chat', 'on an iPhone too')
        # a phone with a narrow screen and large letters: a line that is pressed to open something may break in two, and then it stands as text does, and is still large enough for a finger
        q = person('bob@mail.example', 'Bob', 320, has_touch=True, **({} if eng == 'firefox' else {'is_mobile': True})); q.evaluate("document.documentElement.style.fontSize = '22px'"); q.click('#ring'); q.wait_for_selector('#notices summary')
        r = q.evaluate("() => { const s = document.querySelector('#notices summary'), g = document.createRange(); g.selectNodeContents(s); const t = [...new Set([...g.getClientRects()].map((x) => Math.round(x.top)))], f = parseFloat(getComputedStyle(s).fontSize); return [t.length, Math.max(0, ...t.slice(1).map((y, i) => y - t[i])) / f, s.getBoundingClientRect().height / parseFloat(getComputedStyle(document.documentElement).fontSize), matchMedia('(pointer:coarse)').matches]; }")
        ok(r[0] >= 2 and r[1] <= 1.8 and r[2] >= 2.74, f'a line that breaks in two on a narrow phone has no gap in it: {r[0]} lines, {r[1]:.2f} of the letters apart, {r[2]:.2f} rem high, a finger: {r[3]}')
        if pics: q.screenshot(path=f'{pics}/ring-6.png')
        ok(not errs, 'no errors ' + ' | '.join(errs)[:300]); b.close()
finally:
    for x in srv: x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
