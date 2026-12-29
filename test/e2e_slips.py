"""The page: slips of an ordinary person, and what must not disturb them. python e2e_slips.py ENGINE"""
import atexit, os, re, shutil, subprocess, sys, tempfile
from playwright.sync_api import sync_playwright
eng = sys.argv[1] if len(sys.argv) > 1 else 'chromium'; root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); tmp = tempfile.mkdtemp(); atexit.register(shutil.rmtree, tmp, True); P = (9196, 9197, 9198); A, B, CD = [f'http://127.0.0.1:{i}' for i in P]; bad = 0; n = 0
def ok(c, w):
    global bad, n; n += 1; bad += not c; print('ok  ' if c else 'FAIL', w)
subprocess.run(['node', 'build.mjs', f'{A},{B}', CD, f'{tmp}/chat.html'], cwd=root, check=True, stdout=subprocess.DEVNULL)
def up(p, fresh=''): x = subprocess.Popen(['node', '--no-warnings', 'serve.mjs', str(p), f'{tmp}/{p}{fresh}.db'], cwd=root, stdout=subprocess.PIPE, text=True, env={**os.environ, 'ARTICHAT_PAGE': f'{tmp}/chat.html'}); assert 'server' in x.stdout.readline(); return x
srv = {p: up(p) for p in P[:2]}; cs = subprocess.Popen(['node', '--no-warnings', 'serve-cards.mjs', str(P[2]), f'{tmp}/c.db', '--demo'], cwd=root, stdout=subprocess.PIPE, text=True); assert 'server' in cs.stdout.readline()          # under 10240: where a machine gives ports above it to outgoing connections, one of them may sit on ours
try:
    with sync_playwright() as p:
        b = getattr(p, eng).launch()
        def person(**k): c = b.new_context(**k); q = c.new_page(); q.set_default_timeout(15000); q.goto(A + '/chat.html'); return q
        def code(q):
            try: q.wait_for_selector('text=the code is')
            except Exception: print('FAIL no code; the page says:', q.inner_text('body')[:600]); raise
            q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden')
        def new(q, mail, name): q.click('#new'); q.fill('#name', mail); q.fill('#display', name); q.click('button[type=submit]'); code(q)
        q = person(); q.click('#new'); q.fill('#name', 'frans@mail'); q.click('button[type=submit]'); q.wait_for_selector('text=should look like'); q.click('button[type=submit]'); q.wait_for_timeout(300); ok(not q.query_selector('.two'), 'a slip in the address is stopped, also at the second press')
        q.fill('#name', 'Frans'); q.click('button[type=submit]'); q.wait_for_timeout(300); ok(not q.query_selector('.two') and 'should look like' in q.inner_text('form'), 'nor is a name taken for an address'); q.click('summary'); q.check('#free'); q.click('button[type=submit]'); q.wait_for_selector('.two'); ok(True, 'a name that is no address is chosen under Advanced')
        lap = person(); new(lap, 'anna@mail.example', 'Anna'); ph = person(viewport={'width': 390, 'height': 780}); ph.click('#new'); ph.fill('#name', 'anna@mail.example'); ph.click('button[type=submit]'); ph.wait_for_selector('text=in use already'); ok(not ph.query_selector('.two'), '"Create an identity" on the second device is stopped')
        lap.click('#me'); lap.click('#adddev'); d = lap.inner_text('#devdigits'); ph.click('button:has-text("Back")'); ph.click('#link'); ph.fill('#name', 'anna@mail.example'); ph.fill('#digits', d); ph.click('button[type=submit]'); lap.click('#devyes'); ph.wait_for_selector('.two'); lap.click('dialog >> text=Close'); ok(True, 'and becomes a second device instead')
        bob = person(); new(bob, 'bob@mail.example', 'Bob'); lap.click('#plus'); lap.fill('#who', 'bob@mail.example'); lap.click('#find'); lap.wait_for_selector('#text'); lap.fill('#text', 'one'); lap.press('#text', 'Enter'); bob.click('.item'); bob.click('#yes'); bob.wait_for_selector('.m >> text=one')
        bob.click('#text'); bob.keyboard.type('Meet at the station', delay=10); [bob.keyboard.press('ArrowLeft') for _ in range(11)]; lap.fill('#text', 'two'); lap.press('#text', 'Enter'); bob.wait_for_selector('.m >> text=two'); bob.wait_for_timeout(200); bob.keyboard.type('10 at '); v = bob.input_value('#text'); ok(v == 'Meet at 10 at the station', 'the caret stays when a message comes: ' + v)
        lap.click('#about'); lap.click('#advabout'); lap.click('#chkstart'); d = lap.inner_text('#chkd'); bob.wait_for_selector('#chk'); v = bob.input_value('#text'); ok(v == 'Meet at 10 at the station', 'what I write stays when the check comes'); bob.click('#chk'); bob.keyboard.type(d[:2]); lap.click('dialog >> text=Close'); lap.fill('#text', 'three'); lap.press('#text', 'Enter'); bob.wait_for_selector('.m >> text=three'); bob.wait_for_timeout(200); bob.keyboard.type(d[2:]); v = bob.input_value('#chk'); ok(v == d, 'half-typed digits stay')
        bob.click('button:has-text("Verify")'); bob.wait_for_selector('text=verified with 4 digits'); ok(True, 'and the check goes through')
        # wrong digits: both hear it, in the chat; new ones that are right take it away
        lap.click('#about'); lap.click('#advabout'); lap.click('#chkstart'); d = lap.inner_text('#chkd'); lap.click('dialog >> text=Close'); bob.wait_for_selector('#chk')
        bob.fill('#chk', d[:3] + str((int(d[3]) + 1) % 10)); bob.press('#chk', 'Enter'); [x.wait_for_selector('#chkno >> text=The digits did not match') for x in (lap, bob)]; ok(True, 'a wrong digit: both are told in the chat, and what to do'); lap.click('#about'); lap.click('#advabout'); ok(lap.is_visible('text=All 60 digits are the same'), 'the long codes can be compared too'); lap.click('#chkstart'); d = lap.inner_text('#chkd'); ok(not lap.is_visible('text=All 60 digits are the same') and not lap.is_visible('text=Or ask them to read'), 'but not while the 4 digits show')
        bob.wait_for_selector('#chk'); bob.fill('#chk', str((int(d[0]) + 1) % 10) + d[1:]); bob.press('#chk', 'Enter'); lap.wait_for_selector('dialog >> text=The digits did not match'); ok(not lap.is_visible('#chkd') and lap.is_visible('#chkstart'), 'the window with the digits does not go on showing dead ones'); lap.click('#chkstart'); d = lap.inner_text('#chkd'); bob.wait_for_selector('#chk'); bob.fill('#chk', d); bob.press('#chk', 'Enter'); lap.wait_for_selector('dialog >> text=Verified: nobody is between'); [x.wait_for_selector('.top .good >> text=4 digits') for x in (lap, bob)]; ok(not lap.query_selector('#chkno') and not bob.query_selector('#chkno'), 'the right ones: verified, and the word of the failure is gone'); lap.click('dialog >> text=Close')
        lap.click('#me'); r = lap.locator('dialog .dev button:text-is("Block")').first; r.dblclick(); ok(lap.locator('dialog button:has-text("Block for good?")').count() == 1 and lap.locator('dialog .dev >> text=blocked').count() == 0, 'a double click asks, and blocks nobody'); lap.click('dialog >> text=Close'); [x.click('dialog >> text=OK') for x in ()]
        # ---- the app on the home screen beside the tab it was installed from (one lock): who is seen has the turn, and it goes both ways. (An engine without a screen calls every page visible: here the page's own word is set.)
        hide = "(h) => { window.name = h ? 'hidden' : ''; document.dispatchEvent(new Event('visibilitychange')); }"; init = "if (document.visibilityState !== undefined) Object.defineProperty(document, 'visibilityState', { get: () => window.name === 'hidden' ? 'hidden' : 'visible' })"
        x = b.new_context(); x.add_init_script(init); tab = x.new_page(); tab.set_default_timeout(15000); tab.goto(A + '/chat.html'); new(tab, 'hemma@mail.example', 'Hemma'); tab.wait_for_selector('#me')
        hem = x.new_page(); hem.set_default_timeout(15000); hem.goto(A + '/chat.html'); hem.wait_for_selector('text=open in another tab'); hem.wait_for_timeout(2500); ok(not hem.query_selector('#me') and tab.query_selector('#me'), 'both in sight: the first keeps its turn')
        tab.evaluate(hide, True); hem.wait_for_selector('#me'); tab.wait_for_selector('text=open in another tab'); ok(True, 'the tab is hidden: the app from the home screen opens')
        tab.wait_for_timeout(2500); ok(hem.query_selector('#me'), 'and keeps its turn while it is seen'); hem.evaluate(hide, True); tab.evaluate(hide, False); tab.wait_for_selector('#me'); ok(True, 'back to the tab: it opens there')
        hem.close(); q2 = x.new_page(); q2.set_default_timeout(15000); tab.evaluate(hide, True); tab.evaluate("() => { window.stays = 1; }"); q2.goto('about:blank'); tab.wait_for_timeout(2500); ok(tab.evaluate("window.stays === 1"), 'nobody asks: a hidden tab stays as it is'); x.close()
        # ---- an identity half made is not thrown away because another page wants the turn
        x = b.new_context(service_workers='block'); x.add_init_script(init); tab = x.new_page(); tab.set_default_timeout(15000); tab.goto(A + '/chat.html'); held, go = [], []; tab.route('**/v2/half', lambda r: r.continue_() if go else held.append(r)); tab.click('#new'); tab.fill('#name', 'halva@mail.example'); tab.fill('#display', 'Halva'); tab.click('button[type=submit]')
        for _ in range(50):
            if held: break
            tab.wait_for_timeout(100)
        ok(held, 'the making is held in the middle'); tab.evaluate(hide, True); hem = x.new_page(); hem.set_default_timeout(20000); hem.goto(A + '/chat.html'); hem.wait_for_selector('text=open in another tab'); hem.wait_for_timeout(2500); ok(not hem.query_selector('#new'), 'the other page waits')
        go.append(1); [r.continue_() for r in held]; hem.wait_for_selector('#me'); ok(True, 'and opens the whole identity when it is made'); x.close()
        bob.goto('about:blank')
        for x in srv.values(): x.terminate(); x.wait()
        srv.update({p_: up(p_, 'new') for p_ in srv}); bob.goto(A + '/chat.html'); bob.wait_for_selector('#over'); bob.click('#over'); bob.wait_for_selector('text=This erases'); ok(bob.query_selector('#new') is None, 'servers emptied: a way out, after a question'); bob.click('#over'); bob.wait_for_selector('#new'); bob.reload(); bob.wait_for_selector('#new'); ok(True, 'and one can begin again')
        # ---- the first question to the card directory falls on the way, twice: the page asks again, and nobody sees it. Three times: it says so
        y = person(service_workers='block'); fell = []; y.route('**/v2/card', lambda r: (fell.append(1), r.abort())[1] if len(fell) < 2 else r.continue_()); new(y, 'ylva@mail.example', 'Ylva'); ok(len(fell) == 2, 'a question to the directory that falls on the way is asked again')
        y = person(service_workers='block'); y.route('**/v2/card', lambda r: r.abort()); y.click('#new'); y.fill('#name', 'yngve@mail.example'); y.click('button[type=submit]'); y.wait_for_selector('text=card directory does not answer'); ok(True, 'and when it never comes through, the page says so')
        # ---- a busy phone: the answer to our own step back comes late, and is not somebody pressing Back
        z = person(viewport={'width': 390, 'height': 780}); new(z, 'zoe@mail.example', 'Zoe'); z.click('#me'); z.wait_for_selector('#adddev'); z.wait_for_timeout(400)
        z.evaluate("() => { document.querySelector('dialog').close(); setTimeout(() => { document.querySelector('#me').click(); const t = performance.now(); while (performance.now() - t < 1500); }, 0); }"); z.wait_for_timeout(2500)
        ok(z.evaluate("document.querySelector('dialog').open && history.state?.ac === 1"), 'a window opened while the phone is busy stays open')
        # ---- no code comes: the page says so, and does not stand at 'A moment'
        i = person(); i.click('#new'); i.fill('#name', 'ida@mail.example'); i.fill('#display', 'Ida'); i.click('button[type=submit]'); i.wait_for_selector('text=the code is')
        for _ in range(2): d = i.inner_text('dialog'); i.click('text=Send a new code'); i.wait_for_timeout(700); ok(i.inner_text('dialog') != d and 'the code is' in i.inner_text('dialog'), 'a new code when one asks')
        i.click('text=Send a new code'); i.wait_for_selector('text=too many codes'); v = i.inner_text('dialog'); ok('No code was sent' in v and 'A moment' not in v and 'the code is' not in v, 'refused: no code was sent, it says')
        cs.kill(); cs.wait(); i.click('text=Send a new code'); i.wait_for_selector('text=no answer'); v = i.inner_text('dialog'); ok('not certain' in v and 'A moment' not in v and i.is_enabled('text=Send a new code'), 'no answer: it is not certain, it says, and one can ask again')
        b.close()
finally:
    for x in [*srv.values(), cs]: x.kill()
print(f'{n - bad} of {n} ok, {eng}'); sys.exit(bad > 0)
