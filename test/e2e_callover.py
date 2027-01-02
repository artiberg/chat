"""A call rings while a window is open: it is seen in the window, and can be answered there; the bar goes back to its place when the window shuts. python e2e_callover.py [chromium|firefox]. Own servers, and a relay of its own (coturn) on 127.0.0.1."""
import atexit, fcntl, os, re, shutil, signal, socket, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright
eng = sys.argv[1] if len(sys.argv) > 1 else 'chromium'; TURN = os.environ.get('TURN') or shutil.which('turnserver') or os.path.expanduser('~/.cache/calls/turn/x/usr/bin/turnserver')
if not os.path.exists(TURN): print('SKIPPED: no turnserver (coturn) here'); sys.exit(0)
one_at_a_time = open(os.path.join(tempfile.gettempdir(), 'e2e_call.lock'), 'w'); fcntl.flock(one_at_a_time, fcntl.LOCK_EX)          # the port of the relay is always the same
def ports():
    l = [socket.socket() for _ in range(3)]; [s.bind(('127.0.0.1', 0)) for s in l]; r = [str(s.getsockname()[1]) for s in l]; [s.close() for s in l]; return r
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); tmp = tempfile.mkdtemp(); atexit.register(shutil.rmtree, tmp, True); PA, PB, PC = ports(); A, B, CD = (f'http://127.0.0.1:{x}' for x in (PA, PB, PC)); page, log = f'{tmp}/chat.html', f'{tmp}/log'; open(log, 'w').close()
subprocess.run(['node', 'build.mjs', f'{A},{B}', CD, page], cwd=root, check=True, stdout=subprocess.DEVNULL); WORD = 'only for this test'
open(f'{tmp}/turn.conf', 'w').write('\n'.join(['listening-ip=127.0.0.1', 'relay-ip=127.0.0.1', 'listening-port=3478', 'min-port=34800', 'max-port=34900', 'use-auth-secret', 'static-auth-secret=' + WORD, 'realm=test', 'no-tls', 'no-dtls', 'no-cli', 'allow-loopback-peers', 'simple-log', f'log-file={tmp}/turn.log', f'pidfile={tmp}/turn.pid', f'userdb={tmp}/turn.db']))
def run(*a, relay=''): x = subprocess.Popen(['node', '--no-warnings', *a], cwd=root, stdout=subprocess.PIPE, text=True, env=dict(os.environ, ARTICHAT_PAGE=page, ARTICHAT_RELAY=relay)); assert 'server' in x.stdout.readline(); return x
def turn():
    lib = os.path.join(os.path.dirname(os.path.dirname(TURN)), 'lib/x86_64-linux-gnu'); x = subprocess.Popen([TURN, '-c', f'{tmp}/turn.conf'], stdout=subprocess.DEVNULL, stderr=open(f'{tmp}/turn.err', 'w'), env=dict(os.environ, **({'LD_LIBRARY_PATH': lib} if TURN[:5] != '/usr/' else {})))
    for _ in range(50):
        try: socket.create_connection(('127.0.0.1', 3478), 1).close(); return x
        except OSError: time.sleep(0.1)
        if x.poll() is not None: break
    print('FAIL the relay does not start:', open(f'{tmp}/turn.err').read()[:300]); sys.exit(1)
srv = {'a': run('test/serve-ring.mjs', PA, f'{tmp}/a.db', log, relay=WORD), 'b': run('test/serve-ring.mjs', PB, f'{tmp}/b.db', log), 'c': run('serve-cards.mjs', PC, f'{tmp}/c.db', '--demo'), 't': turn()}; n = bad = 0; errs = []
def ok(c, w, d=''):
    global n, bad; n += 1; bad += not c; print('ok  ' if c else 'FAIL', w, '' if c else str(d)[:300], flush=True)
def until(f, s=8):
    end = time.time() + s
    while not f() and time.time() < end: time.sleep(0.05)
    return f()

def can(q): return q.locator('#about[title="About, or call"]').count() == 1          # one can call from here: the button stands in the window of the person
def dial(q, **k): q.click('#about', **k); q.click('#call', **k)
def pump(q, f, t):          # waits as until() does, but lets the page's events in
    end = time.time() + t
    while not f() and time.time() < end: q.wait_for_timeout(50)
    return f()
SH = os.environ.get('SHOTS')
def shot(q, w): q.screenshot(path=f'{SH}/{eng}-{w}.png') if SH else None
SPY = "(() => { const R = window.RTCPeerConnection; window.pcs = []; window.RTCPeerConnection = class extends R { constructor(...a) { super(...a); window.pcs.push(this); } }; window.tracks = []; const m = navigator.mediaDevices, g = m.getUserMedia.bind(m); m.getUserMedia = async (...a) => { const s = await g(...a); window.tracks.push(...s.getTracks()); return s; }; })()"
NUM = """async () => { const o = { heard: 0, got: 0, lost: 0, spoken: 0, ways: [], n: window.pcs.length }, p = window.pcs.at(-1); if (!p) return o; o.state = p.connectionState; const l = [...(await p.getStats()).values()]; for (const s of l) { if (s.type === 'inbound-rtp') Object.assign(o, { heard: s.totalAudioEnergy, got: s.packetsReceived, lost: s.packetsLost }); if (s.type === 'outbound-rtp') o.sent = s.packetsSent; if (s.type === 'media-source') o.spoken = s.totalAudioEnergy; if (s.type === 'local-candidate') o.ways.push(s.candidateType); } return o; }"""
try:
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']) if eng == 'chromium' else p.firefox.launch(firefox_user_prefs={'media.navigator.streams.fake': True, 'media.navigator.permission.disabled': True, 'media.peerconnection.ice.loopback': True, 'media.autoplay.default': 0})
        def new(a, n):
            q = b.new_context(viewport={'width': 390, 'height': 780}).new_page(); q.set_default_timeout(8000); q.add_init_script(SPY); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.click('#new'); q.fill('#name', a); q.fill('#display', n); q.click('button[type=submit]')
            q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden'); return q
        num = lambda q: q.evaluate(NUM); bar = lambda q: re.sub('[\u2066-\u2069]', '', q.evaluate("document.querySelector('.bar.call')?.innerText || ''"))          # in one go: it can go away at any time
        anna, bob = new('anna@mail.example', 'Anna'), new('bob@mail.example', 'Bob'); anna.click('#plus'); anna.fill('#who', 'bob@mail.example'); anna.click('#find'); anna.wait_for_selector('#text'); anna.fill('#text', 'hello'); anna.click('#send'); anna.wait_for_timeout(2500)
        anna.wait_for_selector('.m >> text=hello'); bob.click('.item:has-text("Anna")'); bob.click('#yes'); bob.wait_for_selector('.m >> text=hello'); bob.fill('#text', 'hi'); bob.click('#send'); ok(pump(anna, lambda: can(anna), 15) and pump(bob, lambda: can(bob), 8), 'both can call')
        IN = "document.querySelector('dialog[open] .bar.call') !== null"; SEEN = "(i) => { const e = document.querySelector(i), r = e?.getBoundingClientRect(); return !!r && r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest(i) === e; }"          # what a finger would meet there
        both = lambda f, s: pump(anna, lambda: f(anna) and f(bob), s); idle = lambda: both(lambda q: can(q) and not bar(q), 14)
        talk = lambda: ok(both(lambda q: 'In the call' in bar(q), 12), '     and they are in the call', (bar(anna), bar(bob)))
        for w, h, name in ((390, 780, 'a phone'), (1200, 800, 'a computer'), (667, 375, 'a phone on its side')):
            print(name); bob.set_viewport_size({'width': w, 'height': h}); bob.wait_for_timeout(300)
            if not bob.locator('#talk .top').is_visible(): bob.click('.item:has-text("Anna")')
            if w < 700: bob.click('.back') if bob.locator('.back').is_visible() else None
            bob.click('#me'); bob.wait_for_selector('dialog[open] h2'); size = bob.evaluate("getComputedStyle(document.querySelector('#dt')).fontSize"); dial(anna)
            ok(pump(bob, lambda: 'Anna is calling' in bar(bob), 8), 'the phone rings while a window is open', bar(bob)); bob.wait_for_timeout(1300); shot(bob, f'over-{w}')
            ok(bob.evaluate(SEEN, '#callyes') and bob.evaluate(SEEN, '#callno'), 'Answer and Decline are seen, and nothing lies over them'); ok(bob.evaluate("getComputedStyle(document.querySelector('#dt')).fontSize") == size, "the window's title is as it was"); ok(bob.locator('.bar.call').count() == 1, 'the bar is there once')
            bob.evaluate("document.querySelector('dialog[open]').scrollTop = 1e6"); bob.wait_for_timeout(200); ok(bob.evaluate(SEEN, '#callyes'), 'also when the window is scrolled to its end')
            bob.focus('#callyes'); bob.wait_for_timeout(2300); ok(bob.evaluate("document.activeElement?.id") == 'callyes', 'the button keeps its place while the time runs', bob.evaluate("document.activeElement?.id")); bob.click('#callyes', timeout=3000); ok(bob.evaluate("document.querySelector('#dlg').open"), 'answered: the window stays'); talk()
            ok(bob.evaluate(IN) and bob.evaluate(SEEN, '#callend'), 'End is seen in the window'); bob.wait_for_timeout(700)
            grown = bob.evaluate("() => { window.heard = 0; document.addEventListener('click', window.hear = () => { window.heard++; }); const e = document.querySelector('#calltime'), b = e.closest('.bar'), h = b.offsetHeight; e.style.display = 'block'; e.style.paddingBottom = '60px'; return b.offsetHeight - h; }") > 9; h, k = (bob.locator(z).bounding_box() for z in ('dialog[open]', 'dialog[open] .bar.call')); y = k['y'] + k['height']; y += (min(y + 200, h['y'] + h['height']) - y) / 2; free = bob.evaluate("(p) => { const e = document.elementFromPoint(...p); return !!e.closest('dialog') && !e.closest('.bar, button'); }", [h['x'] + 6, y]); [(bob.mouse.click(h['x'] + 6, y), bob.wait_for_timeout(110)) for i in range(14)]
            clicks = bob.evaluate("() => { document.removeEventListener('click', window.hear); document.querySelector('#calltime').removeAttribute('style'); return window.heard; }"); ok(grown and free and clicks == 14, 'the bar gets a line more by the time alone: no press in the window is lost', (grown, free, clicks)); bob.wait_for_timeout(1700)
            bob.click('dialog[open] .shut'); bob.wait_for_selector('dialog', state='hidden'); ok(pump(bob, lambda: bob.locator('.two .bar.call').count() == 1 and 'In the call' in bar(bob), 3), 'the window is shut: the bar is in its place again', bar(bob))
            bob.click('#me'); ok(pump(bob, lambda: bob.evaluate(IN) and bob.evaluate(SEEN, '#callend'), 3), 'opened again in the call: it is in the window again'); bob.click('#callend'); ok(pump(anna, lambda: 'has ended' in bar(anna), 8), 'End in the window ends it', bar(anna)); bob.wait_for_timeout(700); bob.click('dialog[open] .shut'); bob.wait_for_selector('dialog', state='hidden')
            if not bob.locator('#talk .top').is_visible(): bob.click('.item:has-text("Anna")')
            idle()
        print('a window is opened while it rings'); bob.set_viewport_size({'width': 390, 'height': 780}); bob.wait_for_timeout(300); bob.click('.item:has-text("Anna")') if not bob.locator('#talk .top').is_visible() else None
        focus = lambda: bob.evaluate("document.activeElement?.id"); esc = lambda: (bob.keyboard.press('Escape'), bob.wait_for_selector('dialog', state='hidden'), bob.wait_for_timeout(300)); half = 'half a line, not sent'
        mics = bob.evaluate('window.tracks.length'); dial(anna); pump(bob, lambda: 'Anna is calling' in bar(bob), 8); bob.wait_for_timeout(1400); ok(bob.is_enabled('#callyes'), 'it has rung for over a second: Answer can be pressed')
        now = bob.evaluate("(() => { document.querySelector('#about').click(); const d = document.querySelector('dialog[open]'), y = d?.querySelector('#callyes'); return [!!y, !!y?.disabled]; })()"); ok(now[0], 'the bar is in the window at once, not at the next second'); ok(now[1], '     and it is deaf at first: it has come in under the finger')
        esc(); ok(bob.locator('.talk .bar.call').count() == 1, 'shut: the bar is in the chat again'); ok(bob.is_disabled('#callyes'), '     deaf again, for it has moved'); bob.wait_for_timeout(1500); ok(bob.is_enabled('#callyes'), '     and a second later it hears')
        r = bob.locator('.talk>.top .who').bounding_box(); x, y = r['x'] + r['width'] / 2, r['y'] + r['height'] / 2; bob.mouse.click(x, y); bob.wait_for_timeout(180); bob.mouse.click(x, y); bob.wait_for_timeout(700); ok('Anna is calling' in bar(bob), 'two quick taps on the header: nobody has answered or declined', bar(bob)); ok(bob.evaluate('window.tracks.length') == mics, '     and no microphone is open')
        esc() if bob.locator('dialog[open]').count() else None; bob.wait_for_timeout(1200); bob.fill('#text', half); bob.focus('#text'); mark = bob.evaluate("(() => { const t = document.querySelector('#text'); t.__same = 1; t.setSelectionRange(4, 4); document.querySelector('#about').click(); return 1; })()"); bob.wait_for_timeout(1300); esc()
        ok(focus() == 'text', 'a window opened and shut with Escape while it rings: one goes on writing where one was', focus()); ok(bob.evaluate("document.querySelector('#text').__same === 1 && document.querySelector('#text').selectionStart === 4"), '     in the same field, at the same place'); ok(bob.input_value('#text') == half, '     and what was half written stands'); bob.fill('#text', '')
        bob.wait_for_timeout(1200); bob.click('#callno'); idle(); 
        print('the buttons move under the finger'); bob.click('.back') if bob.locator('.back').is_visible() else None; bob.click('#me'); bob.wait_for_selector('#dlg[open]'); bob.evaluate("() => { window.hit = 0; document.querySelector('#dlg').addEventListener('click', (e) => { if (!e.target.closest('.bar.call')) window.hit++; }); window.came = (yes) => new Promise((r) => { const f = () => (!!document.querySelector('#dlg .bar.call') === yes ? r() : requestAnimationFrame(f)); f(); }); }"); r = bob.evaluate("(() => { const q = document.querySelector('#dlg h2').getBoundingClientRect(); return [q.left + 20, q.top + 10]; })()"); under = r[0], r[1] + 300
        for yes, what in ((True, 'comes'), (False, 'goes')):
            dial(anna) if yes else anna.click('#callend'); bob.evaluate('(y) => window.came(y)', yes); bob.evaluate('window.hit = 0'); bob.mouse.click(*under); ok(bob.evaluate('window.hit') == 0, f'the bar {what} while a window is open: a press in that moment hits nothing', bob.evaluate('window.hit')); bob.wait_for_timeout(600); bob.mouse.click(*under); ok(bob.evaluate('window.hit') == 1, '     and half a second later it does', bob.evaluate('window.hit')); bob.wait_for_timeout(700)
        if bob.locator('dialog[open]').count(): bob.keyboard.press('Escape')
        bob.wait_for_selector('dialog', state='hidden'); idle(); bob.click('.item:has-text("Anna")')
        print('the longest name on the smallest phone'); long = new('max@mail.example', 'Maximiliana Alexandrina von Hohenzollern-Sigmaringen Bernadotte'); long.click('#plus'); long.fill('#who', 'bob@mail.example'); long.click('#find'); long.wait_for_selector('#text'); long.fill('#text', 'hello from me'); long.click('#send')
        bob.click('.back'); bob.click('.item:has-text("Maximiliana")', timeout=15000); bob.click('#yes'); bob.wait_for_selector('.m >> text=hello from me'); bob.fill('#text', 'hi'); bob.click('#send'); ok(pump(long, lambda: can(long), 15), 'she can call')
        bob.set_viewport_size({'width': 320, 'height': 568}); bob.click('.top .who'); bob.wait_for_selector('dialog[open]'); dial(long); pump(bob, lambda: 'is calling' in bar(bob), 8); bob.wait_for_timeout(1300); shot(bob, 'over-long'); tall = bob.evaluate("(() => { const h = (q) => document.querySelector(q).getBoundingClientRect().height; return h('dialog[open] .bar.call') / h('dialog[open]'); })()")
        ok('Maximiliana Alexandrina von Hohenzollern-Sigmaringen Bernadotte is calling' in ' '.join(bar(bob).split()), 'the whole name is there', bar(bob)); ok(bob.evaluate(SEEN, '#callyes') and bob.evaluate(SEEN, '#callno'), 'Answer and Decline are seen'); ok(tall < 0.4, 'and the bar leaves more than half of the window', f'{tall:.2f}')
        bob.keyboard.press('Escape'); bob.wait_for_selector('dialog', state='hidden'); bob.click('.back'); bob.set_viewport_size({'width': 195, 'height': 390}); bob.wait_for_timeout(200); shot(bob, 'over-long-tiny'); ok(bob.evaluate(SEEN, '#callyes') and bob.evaluate(SEEN, '#callno'), 'and on a phone made twice as large: Answer and Decline are still on the screen'); bob.set_viewport_size({'width': 320, 'height': 568}); bob.click('#callyes', timeout=3000); ok(pump(bob, lambda: 'In the call' in bar(bob), 12), 'answered from the list', bar(bob)); bob.click('#callmute'); bob.wait_for_timeout(200); shot(bob, 'over-long-on')
        r = bob.evaluate("(() => { const q = (i) => document.querySelector(i).getBoundingClientRect(), t = q('.bar.call .grow'), m = q('#callmute'), e = q('#callend'); return { text: t.width, high: t.height, right: Math.max(m.right, e.right) <= innerWidth, side: Math.abs(m.top - e.top) < 2, one: m.height < 60 && document.querySelector('#callmute').scrollWidth <= document.querySelector('#callmute').clientWidth + 1 }; })()"); ok(r['text'] > 140 and r['high'] < 200 and r['right'] and r['side'] and r['one'], 'a call that is on, seen from the list: the name has room, and Microphone on and End stand beside each other', r)
        odd = []
        for w in range(250, 421, 5):
            bob.set_viewport_size({'width': w, 'height': 568}); bob.wait_for_timeout(40)
            odd += bob.evaluate("(w) => { const e = document.querySelector('#calltime'), b = document.querySelector('.bar.call'), t = e.querySelector('.time'), put = (x) => { if (t) t.textContent = x; else e.textContent = e.textContent.replace(/[0-9:]+$/, x); return b.offsetHeight; }, h = ['1:11', '4:44', '11:11', '44:44'].map(put); return new Set(h).size > 1 ? [[w, ...h]] : []; }", w)
        ok(not odd, 'the height of the bar is the same whatever the time is, at 35 widths', odd); bob.set_viewport_size({'width': 320, 'height': 568})
        bob.click('.item:has-text("Maximiliana")'); bob.wait_for_selector('#talk .top'); bob.click('#callmute'); odd, cut = [], []          # in the chat of the call itself there is no name in the bar, and the line is nearly full
        for mute in (0, 1):
            if mute: bob.click('#callmute')
            for z in (100, 110, 115, 120, 125):
                bob.evaluate(f"document.documentElement.style.fontSize = '{z}%'")
                for w in range(320, 431, 5):
                    bob.set_viewport_size({'width': w, 'height': 700}); r = bob.evaluate("() => { const e = document.querySelector('#calltime'), b = document.querySelector('.bar.call'), g = b.querySelector('.grow'), t = e.querySelector('.time'), put = (x) => { if (t) t.textContent = x; else e.textContent = e.textContent.replace(/[0-9:]+$/, x); const q = document.createRange(); q.selectNodeContents(e); return [b.offsetHeight, Math.max(...[...q.getClientRects()].map((y) => y.right)) - g.getBoundingClientRect().right, g.scrollWidth - g.clientWidth, document.documentElement.scrollWidth - innerWidth]; }; return ['1:11', '4:44', '11:11', '44:44'].map(put); }")
                    if z == 100 and len({x[0] for x in r}) > 1: odd.append((mute, w, [x[0] for x in r]))
                    if any(x[1] > 1 or x[2] > 0 or x[3] > 0 for x in r): cut.append((mute, z, w, [round(x[1]) for x in r]))
        ok(not odd, 'nor in the chat of the call itself, at 23 widths', odd[:6]); ok(not cut, 'and the whole time is seen, text up to 125 %', cut[:6]); bob.evaluate("document.documentElement.style.fontSize = ''"); bob.set_viewport_size({'width': 320, 'height': 568})
        bob.set_viewport_size({'width': 360, 'height': 780}); bob.evaluate("document.documentElement.style.fontSize = '200%'"); bob.click('.item:has-text("calls you")') if bob.locator('.item:has-text("calls you")').count() else None; bob.wait_for_timeout(300); shot(bob, 'over-200'); r = bob.evaluate("() => { const e = document.querySelector('#callend').getBoundingClientRect(); return [Math.round(e.left), Math.round(e.right), innerWidth, document.querySelector('#callmute').textContent]; }"); ok(r[1] <= r[2] and r[0] >= 0 and r[3] == 'Microphone on', 'text twice as large, muted: End is whole on the screen', r); bob.evaluate("document.documentElement.style.fontSize = ''"); bob.set_viewport_size({'width': 320, 'height': 568})
        bob.click('#callend'); pump(bob, lambda: not bar(bob), 12); esc() if bob.locator('dialog[open]').count() else None
        ok(bob.evaluate("!document.querySelector('#dlg .bar.call')") and not bar(bob), 'and nothing is left of it'); ok(not errs, 'no errors in the pages', errs)
except Exception as e: ok(False, 'the walk stopped: ' + str(e)[:300])
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok ({eng})'); sys.exit(1 if bad else 0)
