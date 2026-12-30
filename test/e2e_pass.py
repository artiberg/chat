"""The passcode in the window: set, changed while a server is down, and at the opening: python e2e_pass.py [engine] [picture dir]."""
import atexit, os, re, shutil, socket, subprocess, sys, tempfile
from playwright.sync_api import sync_playwright
eng = sys.argv[1] if len(sys.argv) > 1 else 'chromium'; pics = sys.argv[2] if len(sys.argv) > 2 else None
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); tmp = tempfile.mkdtemp(); atexit.register(shutil.rmtree, tmp, True); l = [socket.socket() for _ in range(3)]; [s.bind(('127.0.0.1', 0)) for s in l]; PA, PB, PC = (s.getsockname()[1] for s in l); [s.close() for s in l]; A, B, CD = [f'http://127.0.0.1:{x}' for x in (PA, PB, PC)]
os.environ['ARTICHAT_PAGE'] = f'{tmp}/chat.html'; subprocess.run(['node', 'build.mjs', f'{A},{B}', CD, os.environ['ARTICHAT_PAGE']], cwd=root, check=True, stdout=subprocess.DEVNULL); n = bad = 0; srv = []
def up(*a): x = subprocess.Popen(['node', '--no-warnings', *a], cwd=root, stdout=subprocess.PIPE, text=True); srv.append(x); assert 'server' in x.stdout.readline()
def ok(c, w):
    global n, bad; n += 1; bad += not c; print('ok  ' if c else 'FAIL', w, flush=True)
try:
    up('serve.mjs', str(PA), f'{tmp}/a.db'); up('serve.mjs', str(PB), f'{tmp}/b.db'); up('serve-cards.mjs', str(PC), f'{tmp}/c.db', '--demo')
    with sync_playwright() as p:
        b = getattr(p, eng).launch(); errs = []
        def person(mail, name, w=1100):
            q = b.new_context(viewport={'width': w, 'height': 760}).new_page(); q.set_default_timeout(15000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.click('#new'); q.fill('#name', mail); q.fill('#display', name); q.click('button[type=submit]')
            q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('#plus'); return q
        anna = person('anna@mail.example', 'Anna')
        def setp(code): anna.click('#me'); anna.locator('details:has(#newpass) > summary').click(); anna.fill('#newpass', code); anna.fill('#newpass2', code); anna.click('dialog >> text=Set the passcode'); anna.wait_for_selector('#passnote:has-text("The passcode is set.")')
        anna.click('#me'); anna.locator('details:has(#newpass) > summary').click(); ok(not anna.is_visible('#newpass2') and 'if you forget it' in anna.inner_text('dialog'), 'the window says what a passcode means'); anna.fill('#newpass', 'first one'); ok(anna.is_visible('#newpass2'), 'it is asked for twice'); anna.fill('#newpass2', 'frist one'); anna.click('dialog >> text=Set the passcode'); anna.wait_for_selector('text=The two passcodes are not the same')
        if pics: anna.locator('#newpass2').scroll_into_view_if_needed(); anna.set_viewport_size({'width': 390, 'height': 760}); anna.screenshot(path=f'{pics}/pass-0.png'); anna.set_viewport_size({'width': 1100, 'height': 760})
        anna.keyboard.press('Escape'); anna.wait_for_timeout(600); anna.reload(); anna.wait_for_selector('#plus'); ok(True, 'a slip in one of them sets nothing: the device opens as before')
        LINE = 'One of your servers has not heard of it yet'
        setp('first one'); anna.wait_for_timeout(1500); ok(LINE not in anna.inner_text('dialog'), 'both servers up: nothing more is said'); anna.keyboard.press('Escape')
        srv[1].terminate(); srv[1].wait(); setp('second one'); anna.wait_for_selector(f'dialog >> text={LINE}'); ok(True, 'one is down: the window says that a copy from before still opens there'); ok(anna.evaluate("document.querySelector('dialog').scrollWidth <= document.querySelector('dialog').clientWidth"), 'and it has room'); ok(0 < anna.locator('#passnote').bounding_box()['y'] - anna.locator('dialog button:text-is("Set the passcode")').bounding_box()['y'] < 90, 'it stands right under the button')
        if pics: anna.locator(f'dialog >> text={LINE}').scroll_into_view_if_needed(); anna.set_viewport_size({'width': 360, 'height': 640}); anna.screenshot(path=f'{pics}/pass-1.png'); anna.set_viewport_size({'width': 1100, 'height': 760})
        up('serve.mjs', str(PB), f'{tmp}/b.db'); anna.reload(); anna.wait_for_selector('#pass'); anna.fill('#pass', 'first one'); anna.click('button[type=submit]'); anna.wait_for_selector('text=Wrong passcode'); ok('older copy' not in anna.inner_text('body'), 'the one before is wrong: ' + anna.locator('text=Wrong passcode').first.inner_text()[:80])
        if pics: anna.screenshot(path=f'{pics}/pass-2.png')
        anna.fill('#pass', 'second one'); anna.click('button[type=submit]'); anna.wait_for_selector('#plus'); ok(True, 'the new one opens'); anna.wait_for_timeout(1500); setp('third one'); anna.wait_for_timeout(1500); ok(LINE not in anna.inner_text('dialog'), 'with both up again nothing is said')
        # the fields are empty when one has been set: one more press takes nothing away. That is a button of its own
        ok(anna.input_value('#newpass') == '', 'the field is empty when it is set'); anna.click('dialog >> text=Set the passcode'); anna.wait_for_selector('#passnote:has-text("Type a passcode first")'); anna.wait_for_timeout(800); anna.keyboard.press('Escape'); anna.reload(); anna.wait_for_selector('#pass'); ok(True, 'a second press with empty fields: the device still asks for its passcode')
        anna.fill('#pass', 'third one'); anna.click('button[type=submit]'); anna.wait_for_selector('#plus'); anna.click('#me'); anna.locator('details:has(#newpass) > summary').click(); ok(anna.is_visible('#nopass'), 'a passcode is taken away by a button of its own'); anna.click('#nopass'); anna.wait_for_selector('#passnote:has-text("The passcode is gone")'); anna.wait_for_timeout(800)
        ok(not anna.is_visible('#nopass'), 'and then there is nothing to take away'); anna.keyboard.press('Escape'); anna.reload(); anna.wait_for_selector('#plus'); ok(True, 'the app opens without one')
        ok(not errs, f'no errors in the page {errs}'); b.close()
finally:
    for x in srv: x.terminate()
print(f'{n - bad} of {n} ok, {eng}'); sys.exit(1 if bad else 0)
