"""A person calls a program: the button in the page, and a program behind `artichat serve` that answers by the local API with a browser of its own, and gives the voice back a second later. python e2e_callap.py [chromium|firefox] (the person's browser). TURN and port 3478 as in e2e_call.py."""
import atexit, fcntl, json, os, re, shutil, signal, socket, subprocess, sys, tempfile, threading, time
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
def turn(*more):
    lib = os.path.join(os.path.dirname(os.path.dirname(TURN)), 'lib/x86_64-linux-gnu'); x = subprocess.Popen([TURN, '-c', f'{tmp}/turn.conf', *more], stdout=subprocess.DEVNULL, stderr=open(f'{tmp}/turn.err', 'w'), env=dict(os.environ, **({'LD_LIBRARY_PATH': lib} if TURN[:5] != '/usr/' else {})))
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
JS = """async ({ relay, sdp }) => {
  const pc = window.pc = new RTCPeerConnection({ iceServers: [{ urls: relay.urls, username: relay.user, credential: relay.word }], iceTransportPolicy: 'relay' }), x = new AudioContext(), out = x.createMediaStreamDestination(), late = x.createDelay(2); late.delayTime.value = 1; late.connect(out);
  pc.ontrack = (e) => { const s = new MediaStream([e.track]), a = new Audio(); a.srcObject = s; a.muted = true; a.play(); x.createMediaStreamSource(s).connect(late); };
  await pc.setRemoteDescription({ type: 'offer', sdp }); pc.addTrack(out.stream.getAudioTracks()[0], out.stream); await pc.setLocalDescription(await pc.createAnswer()); await new Promise((r) => { setTimeout(r, 4000); const f = () => pc.iceGatheringState === 'complete' && r(); pc.onicegatheringstatechange = f; pc.onicecandidate = (e) => { if (e.candidate?.candidate) setTimeout(r, 500); }; f(); }); return pc.localDescription.sdp; }"""
HEARD = "async () => { for (const s of (await window.pcs.at(-1).getStats()).values()) if (s.type === 'inbound-rtp') return [s.totalAudioEnergy, s.packetsReceived, s.packetsLost]; return [0, 0, 0]; }"; SPY = "(() => { const R = window.RTCPeerConnection; window.pcs = []; window.RTCPeerConnection = class extends R { constructor(...a) { super(...a); this.made = Date.now(); window.pcs.push(this); } }; })()"
home = f'{tmp}/ap'; os.mkdir(home); open(f'{home}/config.json', 'w').write(json.dumps({'servers': [A, B], 'cards': CD})); env = dict(os.environ, ARTICHAT_HOME=home); ac = lambda *a: subprocess.run([f'{root}/artichat.mjs', *a], env=env, capture_output=True, text=True, timeout=60)
do = lambda **o: json.loads(ac('do', json.dumps(o)).stdout or '{}'); told = []; lock = threading.Lock()
try:
    o = ac('new', 'ap@mail.example', '--display', 'AP'); ac('code', re.search(r'(\d{8})$', o.stdout + o.stderr, re.M).group(1)); srv['serve'] = subprocess.Popen([f'{root}/artichat.mjs', 'serve', '--accept'], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); ok(until(lambda: os.path.exists(f'{home}/sock'), 10), 'the program is up')
    srv['events'] = ev = subprocess.Popen([f'{root}/artichat.mjs', 'events', 'voice'], env=env, stdout=subprocess.PIPE, text=True); threading.Thread(target=lambda: [told.append(json.loads(l)) for l in ev.stdout], daemon=True).start(); find = lambda k: next((x for x in told if x['kind'] == k), None)
    with sync_playwright() as p:
        fake = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required']; b = p.chromium.launch(args=fake); person = b if eng == 'chromium' else p.firefox.launch(firefox_user_prefs={'media.navigator.streams.fake': True, 'media.navigator.permission.disabled': True, 'media.peerconnection.ice.loopback': True, 'media.autoplay.default': 0})
        ap = b.new_context().new_page(); ap.goto(A + '/chat.html'); q = person.new_context(viewport={'width': 390, 'height': 780}).new_page(); q.set_default_timeout(8000); q.add_init_script(SPY); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.click('#new'); q.fill('#name', 'anna@mail.example'); q.fill('#display', 'Anna'); q.click('button[type=submit]'); q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden')
        q.click('#plus'); q.fill('#who', 'ap@mail.example'); q.click('#find'); q.wait_for_selector('#text'); q.fill('#text', 'hello'); q.click('#send'); ok(pump(q, lambda: find('request'), 15), 'the program hears of the request', told); conv = find('request')['conv']; do(op='accept', conv=conv); do(op='send', conv=conv, text='hi, call me')
        q.wait_for_selector('.m >> text=hi, call me'); q.wait_for_selector('#about[title="About, or call"]'); bar = lambda: q.evaluate("document.querySelector('.bar.call')?.innerText || ''"); t0 = time.time(); dial(q); ok(pump(q, lambda: find('call'), 8), 'and that Anna calls', (told, bar())); e = find('call'); ok(e['from']['address'] == 'anna@mail.example' and e['from']['known'] == 'directory', 'with who she is', e.get('from'))
        sdp = ap.evaluate(JS, {'relay': e['relay'], 'sdp': e['sdp']}); r = do(op='callanswer', conv=conv, call=e['call'], sdp=sdp); ok('error' not in r, 'it answers', r); ok(pump(q, lambda: 'In the call' in bar(), 12), 'they are in the call', bar()); print(f'     {time.time() - t0:.1f} s from the press on Call'); q.wait_for_timeout(5000); x = q.evaluate(HEARD); ok(x[0] > 0.01 and x[1] > 200 and x[2] <= 3, 'she hears her own voice come back', x)
        # The line goes: the relay is dead for some seconds, and knows nothing of the old places afterwards (as when a phone goes from Wi-Fi to the mobile network). The page calls again by itself, and the program answers as ever.
        def later():
            y = next((z for z in told if z['kind'] == 'call' and z['call'] not in had), None)
            if y: had.add(y['call']); do(op='callanswer', conv=conv, call=y['call'], sdp=ap.evaluate(JS, {'relay': y['relay'], 'sdp': y['sdp']}))
        had = {e['call']}; srv['t'].kill(); srv['t'].wait(); t1 = time.time(); ok(pump(q, lambda: 'In the call' not in bar(), 20), 'the line is gone, and the page says so', bar()); print(f'     after {time.time() - t1:.1f} s:', bar().replace('\n', ' ')); srv['t'] = turn(); t1 = time.time()
        ok(pump(q, lambda: later() or 'In the call' in bar(), 45), 'they are in the call again, by itself', (bar(), len(had))); print(f'     {time.time() - t1:.1f} s after the relay came back'); q.wait_for_timeout(4000); x = q.evaluate(HEARD); ok(x[0] > 0.01 and x[1] > 150, 'and she hears the voice again', x); ok(any(z['kind'] == 'callend' and z['call'] == e['call'] for z in told), 'the old call was ended')
        q.click('#callend'); last = sorted(had)[0]; ok(pump(q, lambda: len([z for z in told if z['kind'] == 'callend']) == len(had), 8), 'the end is told to the program'); q.wait_for_timeout(7000); ok('all' not in bar(), 'and after an end by hand it does not call again', bar());
        # Muted: it stays so when the line is made anew. Then the other one hangs up while the line is down, and that word comes when it is being called again: it stops.
        def call(): dial(q); return pump(q, lambda: later() or 'In the call' in bar(), 15)
        ok(call(), 'a new call', bar()); q.click('#callmute'); n0 = len(had); srv['t'].kill(); srv['t'].wait(); pump(q, lambda: 'lost' in bar(), 20); srv['t'] = turn(); ok(pump(q, lambda: later() or 'Muted, ' in bar(), 45), 'muted before the line broke: muted after it', bar()); ok(len(had) == n0 + 1 and q.evaluate("window.pcs.at(-1).getSenders()[0].track.enabled") is False, 'and the microphone is silent')
        y = [z for z in told if z['kind'] == 'call'][-1]; srv['t'].kill(); srv['t'].wait(); ok(pump(q, lambda: 'lost' in bar(), 20), 'lost once more', bar()); do(op='callend', conv=conv, call=y['call']); ok(pump(q, lambda: 'has ended' in bar(), 5), 'they hang up meanwhile: the call has ended', bar()); srv['t'] = turn(); q.wait_for_timeout(9000); ok([z for z in told if z['kind'] == 'call'][-1]['call'] == y['call'] and 'all' not in bar().replace('The call has ended', ''), 'and nobody is called again', bar())
        # A network that lets no UDP through, and says nothing: a socket that swallows all sits at the relay's port. A browser looks for that way for 40 s; the call must not wait for it, on either side.
        srv['t'].kill(); srv['t'].wait(); shut = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); shut.bind(('127.0.0.1', 3478)); srv['t'] = turn('--no-udp'); n0 = len(had); t0 = time.time(); up = call(); ok(up, 'without UDP: they are in the call', bar()); print(f'     {time.time() - t0:.1f} s from the press'); y = [z for z in told if z['kind'] == 'call'][-1]
        s = (y['till'] - 45_000 - q.evaluate('window.pcs.at(-1).made')) / 1000; ok(len(had) == n0 + 1 and 0 < s < 3, 'and the page did not wait for the way that is shut', s); q.wait_for_timeout(3000); x = q.evaluate(HEARD); ok(x[1] > 100, 'and she hears the voice', x); q.click('#callend'); shut.close(); q.wait_for_timeout(1000)
        ok(q.evaluate("window.pcs.every((p) => p.connectionState === 'closed')"), 'all lines are closed'); ap.evaluate("() => { window.pc.close(); }"); ok(not errs, 'no errors in the page', errs)
except Exception as e: ok(False, 'the walk stopped: ' + str(e)[:400])
finally:
    for x in srv.values(): x.kill()
print(f'{n - bad} of {n} ok ({eng})'); sys.exit(1 if bad else 0)
