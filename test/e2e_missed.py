"""A call that nobody took leaves a line in the chat: missed, no answer, declined; three in a row are one; one that was taken leaves none. python e2e_missed.py [chromium|firefox]; TURN and port 3478 as in e2e_call.py."""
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
SPY = "(() => { const R = window.RTCPeerConnection; window.pcs = []; window.RTCPeerConnection = class extends R { constructor(...a) { super(...a); window.pcs.push(this); } }; window.tracks = []; const m = navigator.mediaDevices, g = m.getUserMedia.bind(m); m.getUserMedia = async (...a) => { const s = await g(...a); window.tracks.push(...s.getTracks()); return s; }; window.gum = m.getUserMedia; })()"
NUM = """async () => { const o = { heard: 0, got: 0, lost: 0, spoken: 0, ways: [], n: window.pcs.length }, p = window.pcs.at(-1); if (!p) return o; o.state = p.connectionState; const l = [...(await p.getStats()).values()]; for (const s of l) { if (s.type === 'inbound-rtp') Object.assign(o, { heard: s.totalAudioEnergy, got: s.packetsReceived, lost: s.packetsLost }); if (s.type === 'outbound-rtp') o.sent = s.packetsSent; if (s.type === 'media-source') o.spoken = s.totalAudioEnergy; if (s.type === 'local-candidate') o.ways.push(s.candidateType); } return o; }"""
try:
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']) if eng == 'chromium' else p.firefox.launch(firefox_user_prefs={'media.navigator.streams.fake': True, 'media.navigator.permission.disabled': True, 'media.peerconnection.ice.loopback': True, 'media.autoplay.default': 0})
        def new(a, n):
            q = b.new_context(viewport={'width': 390, 'height': 780}).new_page(); q.set_default_timeout(8000); q.add_init_script(SPY); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.click('#new'); q.fill('#name', a); q.fill('#display', n); q.click('button[type=submit]')
            q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden'); return q
        num = lambda q: q.evaluate(NUM); bar = lambda q: re.sub('[\u2066-\u2069]', '', q.evaluate("document.querySelector('.bar.call')?.innerText || ''"))          # in one go: it can go away at any time
        anna, bob = new('anna@mail.example', 'Anna'), new('bob@mail.example', 'Bob'); anna.click('#plus'); anna.fill('#who', 'bob@mail.example'); anna.click('#find'); anna.wait_for_selector('#text'); anna.fill('#text', 'hello'); anna.click('#send'); anna.wait_for_timeout(2500)
        ok(not can(bob), 'no button before the yes'); bob.click('.item:has-text("Anna")'); bob.click('#yes'); bob.wait_for_selector('.m >> text=hello'); ok(pump(bob, lambda: can(bob), 8) and not can(anna), 'Bob can call, and Anna not yet: nothing has come from him'); bob.fill('#text', 'hi'); bob.click('#send'); ok(pump(anna, lambda: can(anna), 15) and pump(bob, lambda: can(bob), 8), 'a button to call with, at both'); shot(anna, '1-button')
        note = lambda q: re.sub('[\u2066-\u2069]', '', ' | '.join(q.locator('.note.called1').all_inner_texts())); idle = lambda: pump(anna, lambda: not bar(anna) and not bar(bob) and can(anna) and can(bob), 15)
        ring = lambda q, o: (pump(q, lambda: can(q), 12), dial(q), ok(pump(o, lambda: 'is calling' in bar(o), 10), 'it rings', (bar(q), bar(o))))
        ring(anna, bob); ok(not note(bob) and not note(anna), 'while it rings nothing is said of a missed call', (note(bob), note(anna))); anna.click('#callend'); ok(pump(bob, lambda: re.fullmatch(r'Missed call from Anna, \d\d:\d\d', note(bob)), 8), 'she gives up: he reads that he has missed a call', note(bob)); ok(re.fullmatch(r'You called\. No answer, \d\d:\d\d', note(anna)), 'and she that nobody answered', note(anna)); shot(bob, '1-missed'); idle()
        for _ in range(2): ring(anna, bob); anna.click('#callend'); idle()
        ok(pump(bob, lambda: 'Missed call from Anna (3 times)' in note(bob) and '|' not in note(bob), 8), 'three in a row are one line', note(bob)); bob.click('.back'); ok(pump(bob, lambda: 'Missed call' in bob.locator('.item').first.inner_text(), 5), 'the list says it too', bob.locator('.item').first.inner_text()); shot(bob, '2-list')
        ok(pump(bob, lambda: bob.locator('.item').count() == 1, 3), 'one chat'); bob.click('.item'); ring(bob, anna); anna.wait_for_timeout(1300); anna.click('#callno'); ok(pump(anna, lambda: 'called. You declined' in note(anna), 8), 'who has declined reads that', note(anna)); ok(pump(bob, lambda: 'You called. No answer' in note(bob), 8) and 'declin' not in note(bob), 'the one who called is not told that it was declined', note(bob)); idle(); shot(anna, '3-declined')
        anna.wait_for_timeout(3000); ring(anna, bob); bob.wait_for_timeout(1300); n0 = note(bob); bob.click('#callyes'); ok(pump(anna, lambda: 'In the call' in bar(anna), 12), 'a call that is taken'); anna.click('#callend'); idle(); ok(note(bob) == n0, 'leaves no line', (n0, note(bob)))
        anna.fill('#text', 'after it'); anna.click('#send'); bob.wait_for_selector('.m >> text=after it'); l = bob.evaluate("[...document.querySelectorAll('#msgs > *')].map((x) => x.innerText.replace(/[\u2066-\u2069]/g, '').slice(0, 14))"); ok([x for x in l if x.startswith(('hello', 'hi', 'Missed', 'You called', 'after'))] and l.index('Missed call fr') < next(i for i, x in enumerate(l) if 'after' in x), 'the lines stand where they belong', l); bob.reload(); pump(bob, lambda: note(bob), 8); (bob.click('.item') if not note(bob) else None); ok(pump(bob, lambda: 'Missed call from Anna (3 times)' in note(bob), 8), 'loaded anew: the same', note(bob)); anna.evaluate("() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); }; }"); pump(anna, lambda: can(anna), 12); dial(anna); ok(pump(anna, lambda: bar(anna), 5) and pump(anna, lambda: 'icrophone' in bar(anna) and 'Calling' not in bar(anna), 5), 'no microphone: she is told why', bar(anna)); why = bar(anna); anna.wait_for_timeout(9500); ok(why and bar(anna) == why, 'and it stands there still after nine seconds', bar(anna)); shot(anna, '5-why')
        (anna.click('#callseen') if anna.locator('#callseen').count() else None); ok(why and not bar(anna), 'until OK is pressed', bar(anna)); anna.evaluate('() => { navigator.mediaDevices.getUserMedia = window.gum; }'); idle(); ring(anna, bob); bob.click('#callyes') if bob.wait_for_timeout(1300) is None else None; pump(anna, lambda: 'In the call' in bar(anna), 12); bob.click('#callend'); ok(pump(anna, lambda: 'has ended' in bar(anna), 8) and anna.locator('#callseen').count() == 0 and pump(anna, lambda: not bar(anna), 10), 'that a call has ended goes away by itself', bar(anna))
        cy = new('cy@mail.example', 'Cy'); cy.click('#plus'); cy.fill('#who', 'bob@mail.example'); cy.click('#find'); cy.wait_for_selector('#text'); cy.fill('#text', 'it is Cy'); cy.click('#send')
        (bob.click('.back') if bob.locator('.back').is_visible() else None); bob.click('.item:has-text("Cy")'); bob.click('#yes'); bob.wait_for_selector('.m >> text=it is Cy'); bob.click('.back'); first = lambda: bob.locator('.item').first.inner_text(); ok(pump(bob, lambda: 'Cy' in first(), 8), 'the chat written in last stands first', first())
        pump(anna, lambda: can(anna), 12); dial(anna); ok(pump(bob, lambda: 'is calling' in bar(bob), 10), 'it rings in the list too', bar(bob)); anna.wait_for_timeout(1000); anna.context.close(); t = time.time(); ok(pump(bob, lambda: not bar(bob), 60) and time.time() - t > 20, 'the one who called is gone: it rings out by itself', (time.time() - t, bar(bob)))
        ok(pump(bob, lambda: 'Missed call' in first() and 'Anna' in first(), 5), 'and then the missed call stands first in the list', first()); shot(bob, '4-first'); ok(not errs, 'no errors in the pages', errs)
except Exception as e: ok(False, 'the walk stopped: ' + str(e)[:300])
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok ({eng})'); sys.exit(1 if bad else 0)
