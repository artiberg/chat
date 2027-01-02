"""What a group is for, as it looks: written, changed, taken away, read by who comes in: python e2e_gabout.py [chromium|webkit|firefox]; SHOTS=FOLDER for pictures."""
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
        b = getattr(p, eng).launch()
        def person(mail, name, w=390):
            q = b.new_context(viewport={'width': w, 'height': 700}).new_page(); q.set_default_timeout(8000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.click('#new'); q.fill('#name', mail); q.fill('#display', name); q.click('button[type=submit]')
            q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden'); return q
        WHAT, LONG = 'For us who share the house: keys, repairs, who is there when.', ('Langesordohnezwischenraum' * 9)[:199] + 'x'
        anna, bob, mia = person('anna@mail.example', 'Anna Holm'), person('bob@mail.example', 'Bob', 320), person('mia@mail.example', 'Mia', 320)
        plain = lambda x: re.sub('[\u2066-\u2069]', '', x or ''); what = lambda q: plain(q.inner_text('#gwhat')).removeprefix('What this group is for: ') if q.locator('#gwhat').count() else ''
        back = lambda q: q.click('.back') if q.locator('.back').is_visible() else None
        for q, name in ((bob, 'bob'), (mia, 'mia')):          # contacts: a group from somebody else is not shown
            back(anna); anna.click('#plus'); anna.fill('#who', name + '@mail.example'); anna.click('#find'); anna.fill('#text', 'Hello ' + name); anna.click('#send'); q.wait_for_selector('.item'); q.click('.item'); q.click('#yes'); q.fill('#text', 'hello from ' + name); q.click('#send'); anna.wait_for_selector('#msgs >> text=hello from ' + name)
        back(anna); anna.click('#plus'); anna.click('summary:has-text("Start a group")'); anna.fill('#gname', 'The house by the lake'); anna.locator('dialog .dev:has-text("bob@"), dialog label:has-text("bob@")').first.locator('input[type=checkbox]').check(); anna.click('#gmake'); back(bob); bob.click('.item:has-text("The house")'); bob.wait_for_selector('#about')
        bob.click('#about'); ok(not bob.locator('#gwhat').count() and not bob.locator('#gabouted').count(), 'who did not start the group has nothing to press, and no words stand there'); bob.click('dialog >> text=Close')
        anna.click('#about'); ok('What the group is for' in anna.inner_text('dialog') and anna.inner_text('#gabouted') == 'Write' and not anna.locator('#gabout').is_visible(), 'the one who started it may write'); shot(anna, 'none'); anna.click('#gabouted'); ok(anna.evaluate('document.activeElement.id') == 'gabout', 'the field has the focus'); shot(anna, 'write'); anna.fill('#gabout', WHAT); anna.press('#gabout', 'Enter'); anna.wait_for_selector('dialog', state='hidden')
        anna.click('#about'); ok(plain(anna.inner_text('#gwhat')) == 'What this group is for: ' + WHAT and anna.inner_text('#gabouted') == 'Change', 'it stands under the name, and what it is is said: it is not the app that speaks'); shot(anna, 'anna'); anna.click('dialog >> text=Close')
        def reads(q, w):          # the window shows what was when it opened
            for _ in range(40):
                q.click('#about'); q.wait_for_selector('#dt'); t = what(q); q.click('dialog >> text=Close'); q.wait_for_selector('dialog', state='hidden')
                if t == w: return True
                q.wait_for_timeout(200)
            return False
        ok(reads(bob, WHAT), 'Bob reads it there'); ok('What this group is for' not in bob.inner_text('#msgs'), 'and no line comes in his chat')
        anna.click('#about'); anna.locator('dialog .dev:has-text("mia@") >> button').click(); anna.wait_for_selector('dialog', state='hidden'); back(mia); mia.click('.item:has-text("The house")'); mia.wait_for_selector('#msgs >> text=What this group is for'); ok(mia.locator('#msgs .note:has-text("What this group is for")').count() == 1 and WHAT in mia.inner_text('#msgs'), 'Mia comes in and reads it in the chat'); shot(mia, 'mia')
        anna.click('#about'); anna.click('#gabouted'); ok(anna.input_value('#gabout') == WHAT, 'what stands there is in the field'); anna.fill('#gabout', LONG); anna.click('#gasave'); anna.wait_for_selector('dialog', state='hidden'); ok(reads(bob, LONG), '200 signs without a space'); bob.click('#about')
        for z in (1, 2):
            bob.evaluate('z => { document.documentElement.style.fontSize = z * 100 + "%"; }', z); w = bob.evaluate('() => { const d = document.querySelector("dialog"), r = d.getBoundingClientRect(), p = document.querySelector("#gwhat").getBoundingClientRect(); return [d.scrollWidth - d.clientWidth, document.documentElement.scrollWidth - innerWidth, Math.round(p.right - r.right)]; }'); ok(w[0] <= 0 and w[1] <= 0 and w[2] <= 0, f'nothing is wider than a phone of 320, text at {z}00 %', w); shot(bob, f'long{z}')
        bob.evaluate('() => { document.documentElement.style.fontSize = ""; }'); bob.click('dialog >> text=Close')
        anna.click('#about'); anna.click('#gabouted'); anna.fill('#gabout', '<b onclick=alert(1)>hi</b> \u202eabc'); anna.click('#gasave'); ok(reads(bob, '<b onclick=alert(1)>hi</b> abc') or reads(bob, '<b onclick=alert(1)>hi</b>  abc'), 'mark-up is shown as text, and a mark that turns the line is gone'); bob.click('#about'); ok(bob.locator('#gwhat').count() == 1 and not bob.locator('#gwhat b').count(), 'nothing of theirs becomes part of the page'); bob.click('dialog >> text=Close')
        anna.click('#about'); anna.click('#gabouted'); anna.fill('#gabout', ''); anna.click('#gasave'); ok(reads(bob, ''), 'taken away'); anna.click('#about'); ok(anna.inner_text('#gabouted') == 'Write' and not anna.locator('#gwhat').count(), 'and it can be written again'); ok(not errs, 'no error in the page', errs)
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
