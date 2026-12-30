"""The face, the name and the line under it are one button that tells more. python e2e_who.py [chromium|webkit]; SHOTS=FOLDER for pictures."""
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
        b = (p.chromium if eng == 'chromium' else p.webkit).launch()
        def person(mail, name, w=390):
            q = b.new_context(viewport={'width': w, 'height': 700}).new_page(); q.set_default_timeout(8000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.click('#new'); q.fill('#name', mail); q.fill('#display', name); q.click('button[type=submit]')
            q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden'); return q
        anna = person('anna@mail.example', 'Anna'); bob = person('bob@mail.example', 'Bob with a name that is much too long for the line of a telephone', 1000); U = lambda f, t=12: pump(anna, f, t); top = '.talk > .top'
        def shut(q): q.click('dialog >> text=Close'); q.wait_for_selector('dialog', state='hidden'); q.wait_for_timeout(300)          # (nobody presses again within a tenth of a second: the page then still takes its own step back)
        def at(q, x, y): r = q.locator(top).bounding_box(); q.mouse.click(r['x'] + (x if x >= 0 else r['width'] + x), r['y'] + r['height'] * y)
        anna.click('#plus'); anna.fill('#who', 'bob@mail.example'); anna.click('#find'); anna.fill('#text', 'hello'); anna.click('#send'); bob.wait_for_selector('.item'); bob.click('.item'); bob.wait_for_selector('#yes'); ok(bob.locator('#about').count() == 0 and bob.locator(top + ' h2').count() == 1, 'somebody who asks: a name, no button'); bob.click('#yes'); bob.wait_for_selector('#about')
        ok(anna.locator('#about svg').count() == 0 and anna.locator(top + ' button').count() == 2, 'only Back and the name can be pressed')
        ok(not anna.locator(top + ' .face').is_visible(), 'no circle beside Back on a phone')
        for y in (.04, .5, .96):
            for x in (2, 68): at(anna, x, y); ok(U(lambda: anna.locator('.item').is_visible() and not anna.locator('dialog[open]').count(), 3), f'back, pressed {x} from the edge and {y:.0%} down'); anna.click('.item'); anna.wait_for_selector('#about')
        for what, x, y in (('just right of Back', 84, .3), ('the line under the name', 160, .72), ('the right edge', -14, .5)): at(anna, x, y); ok(U(lambda: 'bob@mail.example' in anna.inner_text('dialog'), 3), what + ' opens it'); shut(anna)
        ok(anna.get_by_role('heading', name='Bob with a name').count() == 1 and anna.get_by_role('button', name='Bob with a name').count() >= 1, 'the name is a heading and a button'); r = anna.locator('#about').bounding_box(); ok(r['x'] + r['width'] <= 390 - 8 and anna.evaluate("document.querySelector('#about').scrollWidth > document.querySelector('#about').clientWidth") and anna.evaluate('document.documentElement.scrollWidth') <= 390, 'a long name is cut, and nothing is pushed out', r); shot(anna, 'person')
        whole = lambda q: q.evaluate("(() => { const e = document.querySelector('#about'); return e.scrollWidth <= e.clientWidth + 1 && e.clientWidth > 25; })()"); ok(whole(bob) and bob.inner_text('#about') == 'Anna', 'a short name is whole'); ok(r['width'] > 230, 'the long one has all the room there is', r)
        bob.locator(top).hover(); bob.wait_for_timeout(200); shot(bob, 'pointed'); bob.mouse.move(500, 600); bob.focus('#text'); bob.focus('#about'); bob.keyboard.press('Enter'); ok(U(lambda: 'anna@mail.example' in bob.inner_text('dialog'), 3), 'by the keyboard too'); shut(bob)
        bob.fill('#text', 'and back'); bob.click('#send'); anna.wait_for_selector('#msgs >> text=and back'); anna.click('.back'); anna.wait_for_selector('#plus'); ok(anna.locator('dialog[open]').count() == 0, 'Back is still Back')
        anna.click('#plus'); anna.click('summary:has-text("A group")'); anna.fill('#gname', 'The team'); [x.check() for x in anna.locator('dialog input[type=checkbox]').all()]; anna.click('#gmake'); anna.wait_for_selector(top + ' h2:has-text("The team")'); anna.wait_for_selector('#about'); ok(whole(anna), 'the name of a group is whole'); at(anna, 160, .72); ok(U(lambda: '(you)' in anna.inner_text('dialog'), 3), 'in a group: the members'); shut(anna); anna.fill('#text', 'Welcome'); anna.click('#send'); anna.wait_for_selector('#msgs >> text=Welcome'); shot(anna, 'group')
        # the mark before a name: high and narrow; a group's is dark, and says how many are in it, for ears too
        bob.wait_for_selector('#list .item .face.group'); g = bob.locator('#list .face.group'); one = bob.locator('#list .face:not(.group)').first; r = bob.evaluate("[...document.querySelectorAll('#list .face')].map((e) => [e.offsetWidth, e.offsetHeight])"); ok(len(r) == 2 and r[0] == r[1] and 0 < r[0][0] < r[0][1] / 2, 'the marks are narrow, and all of one size', r)          # (read at one moment: the list is drawn anew when something comes)
        ok(g.inner_text().strip() == '2' and g.get_attribute('aria-label') == 'group of 2' and bob.get_by_role('button', name='group of 2 The team').count() == 1, 'a group: how many are in it, read aloud too', g.inner_text()); ok(one.inner_text() == 'A' and one.get_attribute('aria-hidden') == 'true', 'a person: the first letter')
        inside = "(e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight"; ok(g.evaluate(inside) and one.evaluate(inside) and g.evaluate("(e) => { e.lastChild.data = '128'; e.classList.add('many'); const r = document.createRange(); r.selectNodeContents(e); const w = r.getBoundingClientRect().width; e.lastChild.data = '2'; e.classList.remove('many'); return w > 5 && w < e.clientWidth; }"), 'nothing sticks out, not with 128 in it either')
        shot(bob, 'marks'); anna.click('#about'); anna.wait_for_timeout(300); shot(anna, 'members'); shut(anna); anna.click('.back'); anna.wait_for_selector('#plus'); shot(anna, 'marks'); ok(anna.locator('#list .item b > .small').count() == 2 and all(x.evaluate("(e) => e.scrollWidth <= e.clientWidth") for x in anna.locator('#list .item b > .small').all()), 'the time is whole, beside a long name too')
        # a server that is silent: a change of the group waits for it when the app has just been opened, and the page says so as long as it does
        srv['b'].send_signal(signal.SIGSTOP); anna.reload(); anna.click('.item:has-text("The team")'); anna.click('#about'); anna.click('#grename'); anna.fill('#gname2', 'The crew'); anna.press('#gname2', 'Enter'); anna.wait_for_selector(top + ' h2:has-text("The crew")'); anna.fill('#text', 'half a thou'); anna.evaluate("window.__t = document.querySelector('#text'); window.__i = document.querySelector('.item')"); ok(U(lambda: anna.locator('#unlisted').is_visible() and 'not gone out yet' in anna.inner_text('#unlisted'), 8), 'a change that has not gone out: the page says so'); ok(anna.evaluate("window.__t === document.querySelector('#text') && window.__t.value === 'half a thou'"), 'and the field that somebody writes in is not touched'); anna.fill('#text', ''); shot(anna, 'unlisted')
        ok('The team' in bob.inner_text('#list'), 'and so it is: Bob sees the old name'); ok(U(lambda: not anna.locator('#unlisted').is_visible(), 30) and pump(bob, lambda: 'The crew' in bob.inner_text('#list'), 10), 'the line goes when it is out, and Bob sees the new name'); srv['b'].send_signal(signal.SIGCONT)
        ok(not errs, 'no errors in the pages', errs); b.close()
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
