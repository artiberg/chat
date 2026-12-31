"""Contact requests as they look (all in the app): python e2e_asks.py [chromium|webkit]; SHOTS=FOLDER for pictures."""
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
        anna = person('anna@mail.example', 'Anna'); bob = person('bob@mail.example', 'Bob')
        def me(q): q.click('.back') if q.locator('.back').is_visible() else None; q.click('#me'); q.wait_for_selector('#reqset')
        def shut(q): q.click('dialog >> text=Close'); q.wait_for_selector('dialog', state='hidden'); q.wait_for_timeout(300)
        def ask(q, who, text): q.click('.back') if q.locator('.back').is_visible() else None; q.click('#plus'); q.fill('#who', who); q.click('#find'); q.fill('#text', text); q.click('#send')
        me(bob); ok(re.search(r'people I do not know\s+On', bob.inner_text('dialog')) and bob.get_attribute('#reqset', 'aria-checked') == 'true', 'requests are on from the start'); bob.locator('#reqset').scroll_into_view_if_needed(); shot(bob, 'on'); shut(bob)
        ask(anna, 'bob@mail.example', 'Hello Bob, we met on Friday'); bob.wait_for_selector('.item'); shot(bob, 'list'); bob.click('.item'); bob.wait_for_selector('#yes'); ok('Friday' not in bob.inner_text('body'), 'a request, and not what is written in it'); shot(bob, 'request'); bob.click('#yes'); bob.wait_for_selector('#msgs >> text=Friday'); ok(True, 'after the yes it is there')
        bob.click('#about'); bob.wait_for_selector('#hush'); on = lambda: bob.get_attribute('#hush', 'aria-checked'); ok('On, on the devices' in bob.inner_text('dialog') and on() == 'true', 'notifications from one chat are on'); bob.click('#hush'); ok(on() == 'false' and 'Off on all your devices' in bob.inner_text('dialog'), 'and off'); shot(bob, 'hush'); shut(bob); bob.click('.back'); ok(bob.locator('.item .hush svg').count() == 1, 'with a sign in the list'); bob.click('.item'); bob.click('#about'); bob.click('#hush'); shut(bob); bob.click('.back'); ok(bob.locator('.item .hush').count() == 0, 'and on again'); bob.click('.item')
        me(bob); bob.click('#reqset'); ok(pump(bob, lambda: bob.get_attribute('#reqset', 'aria-checked') == 'false', 3) and 'Only your contacts' in bob.inner_text('dialog'), 'turned off'); ok(bob.evaluate("document.activeElement.id") == 'reqset', 'the button keeps the focus'); bob.locator('#reqset').scroll_into_view_if_needed(); shot(bob, 'off'); shut(bob); bob.wait_for_timeout(1500)
        eve = person('eve@mail.example', 'Eve'); ask(eve, 'bob@mail.example', 'You have won'); bob.wait_for_timeout(4000); ok(bob.locator('.item').count() == 1, 'Eve does not come through'); shot(eve, 'eve'); anna.fill('#text', 'still me'); anna.click('#send'); bob.click('.item'); bob.wait_for_selector('#msgs >> text=still me'); ok(True, 'Anna does'); 
        eve.click('.back') if eve.locator('.back').is_visible() else None; eve.click('#plus'); eve.click('summary:has-text("Start a group")'); ok('has not written to you yet' in eve.inner_text('dialog') and 'accepted a message from you' in eve.inner_text('dialog'), 'Eve is told, where she starts a group, that Bob may not see it', eve.inner_text('dialog')); shot(eve, 'group')
        eve.fill('#gname', 'Prizes'); eve.click('dialog input[type=checkbox]'); eve.click('#gmake'); bob.wait_for_timeout(3000); bob.click('.back') if bob.locator('.back').is_visible() else None; ok(bob.locator('.item').count() == 1, 'her group does not come through')
        anna.click('.back') if anna.locator('.back').is_visible() else None; anna.click('#plus'); anna.click('summary:has-text("Start a group")'); ok('accepted a message from you' in anna.inner_text('dialog'), 'Bob has said yes, but not written: Anna is told the same'); anna.fill('#gname', 'Friday'); anna.click('dialog input[type=checkbox]'); anna.click('#gmake'); bob.wait_for_selector('.item >> text=Friday'); ok(bob.locator('.item').count() == 2, 'the group of a contact is there at once'); ok(not errs, 'no errors in the pages', errs)
        # the one who started the group gives it another name
        anna.click('#about'); anna.click('#grename'); anna.wait_for_selector('#gname2'); shot(anna, 'rename'); anna.fill('#gname2', 'Friday and Saturday'); anna.press('#gname2', 'Enter'); anna.wait_for_selector('#msgs >> text=You named the group'); ok(True, 'a group is renamed'); bob.wait_for_selector('text=Friday and Saturday', timeout=15000)
        bob.click('.item:has-text("Friday and Saturday")') if not bob.locator('.back').is_visible() else None; bob.wait_for_selector('#msgs >> text=named the group'); shot(bob, 'renamed'); ok('members changed' not in bob.inner_text('#msgs'), 'the others see who, and the new name'); bob.click('#about'); ok(bob.locator('#grename').count() == 0, 'and cannot do it themselves'); ok(not errs, 'no errors', errs); b.close()
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok'); sys.exit(1 if bad else 0)
