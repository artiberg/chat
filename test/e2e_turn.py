"""Step 3 as on a phone: the identity is made in a tab, the app is opened from the home screen, the tab lives behind it.
A real Chromium window on a virtual screen, driven by bare CDP: Playwright calls every page visible, so 'hidden' would be pretended.
  xvfb-run -a python3 test/e2e_turn.py [ROOT]   (needs xvfb and python3-websockets)"""
import asyncio, atexit, json, os, re, shutil, signal, socket, subprocess, sys, tempfile, time, urllib.request, glob, websockets
root = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); tmp = tempfile.mkdtemp(); procs = []; bad = 0
def free():          # free ones: on a fixed port a browser left from a run that was broken off answered, and the test talked to that
    l = [socket.socket() for _ in range(4)]; [x.bind(('127.0.0.1', 0)) for x in l]; r = [x.getsockname()[1] for x in l]; [x.close() for x in l]; return r
PORT, *P = free(); signal.signal(signal.SIGTERM, lambda *_: sys.exit(1)); A, B, CD = (f'http://127.0.0.1:{x}' for x in P)
@atexit.register
def end():
    for x in procs: x.kill(); x.wait()
    shutil.rmtree(tmp, True)
def ok(v, w):
    global bad; bad += not v; print('ok  ' if v else 'FAIL', w, flush=True)
subprocess.run(['node', 'build.mjs', f'{A},{B}', CD, f'{tmp}/chat.html'], cwd=root, check=True, stdout=subprocess.DEVNULL)
def up(*a):
    x = subprocess.Popen(['node', '--no-warnings', *a], cwd=root, stdout=subprocess.PIPE, text=True, env={**os.environ, 'ARTICHAT_PAGE': f'{tmp}/chat.html'}); procs.append(x); assert 'server' in x.stdout.readline()
for x in P[:2]: up('serve.mjs', str(x), f'{tmp}/{x}.db')
up('serve-cards.mjs', str(P[2]), f'{tmp}/c.db', '--demo')
CH = sorted(glob.glob(os.path.expanduser('~/.cache/ms-playwright/chromium-*/chrome-linux*/chrome')))[-1]
flags = [CH, f'--user-data-dir={tmp}/prof', '--no-first-run', '--no-default-browser-check', '--no-sandbox', '--disable-gpu', '--password-store=basic']
procs.append(subprocess.Popen(flags + [f'--remote-debugging-port={PORT}', A + '/chat.html'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
def http(path, m='GET'): return json.loads(urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{PORT}{path}', method=m), timeout=5).read() or 'null')
def pages(): return [t for t in http('/json') if t['type'] == 'page']
class Page:
    def __init__(self, t): self.id, self.url, self.n = t['id'], t['webSocketDebuggerUrl'], 0
    async def cdp(self, method, **p):
        async with websockets.connect(self.url, max_size=None) as ws:
            await ws.send(json.dumps({'id': 1, 'method': method, 'params': p}))
            while True:
                j = json.loads(await asyncio.wait_for(ws.recv(), 10))
                if j.get('id') == 1: return j.get('result', j)
    async def js(self, e):
        try: r = await self.cdp('Runtime.evaluate', expression=e, awaitPromise=True, returnByValue=True)
        except (asyncio.TimeoutError, websockets.WebSocketException): return None
        return r.get('result', {}).get('value')
    async def until(self, e, s=15):
        t = time.time()
        while time.time() - t < s:
            if await self.js(e): return time.time() - t
            await asyncio.sleep(.2)
        return None
    async def fill(self, sel, v): await self.js(f"(()=>{{const i=document.querySelector({sel!r});i.focus();i.value={v!r};i.dispatchEvent(new Event('input',{{bubbles:true}}))}})()")
    async def click(self, sel): assert await self.until(f"!!document.querySelector({sel!r})"), sel; await self.js(f"document.querySelector({sel!r}).click()")
    async def seen(self): return await self.js('document.visibilityState')
ME, OTHER = "!!document.querySelector('#me')", "document.body.innerText.includes('open in another tab')"
async def app():                                   # the icon on the home screen: a window of its own in the same profile
    old = {t['id'] for t in pages()}; subprocess.Popen(flags + ['--app=' + A + '/chat.html'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(50):
        new = [t for t in pages() if t['id'] not in old and 'chat.html' in t['url']]
        if new: return Page(new[0])
        await asyncio.sleep(.2)
    raise SystemExit('no app window')
async def main():
    for _ in range(80):
        try:
            if pages(): break
        except OSError: pass
        await asyncio.sleep(.2)
    tab = Page(next(t for t in pages() if 'chat.html' in t['url']))
    if await tab.until("!!document.querySelector('#here')", 3): await tab.click('#here')
    await tab.click('#new'); await tab.fill('#name', 'frans@mail.example'); await tab.fill('#display', 'Frans'); await tab.click('button[type=submit]')
    assert await tab.until("/code is \\d{8}/.test(document.body.innerText)"), await tab.js('document.body.innerText')
    code = re.search(r'code is (\d{8})', await tab.js('document.body.innerText')).group(1); await tab.fill('#mailcode', code); await tab.click('#mailok')
    ok(await tab.until(ME) is not None, 'the identity is made in the tab'); ok(await tab.seen() == 'visible', 'and the tab is seen')
    blank = http('/json/new?about:blank', 'PUT'); urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/activate/{blank['id']}").read()
    ok(await tab.until("document.visibilityState==='hidden'", 5) is not None, 'another tab in front: this one is hidden, really')
    a = await app(); t = await a.until(ME, 15); ok(t is not None, f'the app from the home screen opens' + (f' ({t:.1f} s)' if t is not None else ': ' + str(await a.js('document.body.innerText'))[:120]))
    ok(await a.seen() == 'visible', 'it is seen'); ok(await tab.until(OTHER, 8) is not None, 'the tab behind says where it is open')
    await asyncio.sleep(5); ok(await a.js(ME), 'and it stays in the app')
    urllib.request.urlopen(f'http://127.0.0.1:{PORT}/json/close/{a.id}').read(); urllib.request.urlopen(f'http://127.0.0.1:{PORT}/json/activate/{tab.id}').read()
    ok(await tab.until(ME, 15) is not None, 'the app closed, back to the tab: it opens there')
    front = lambda i: urllib.request.urlopen(f'http://127.0.0.1:{PORT}/json/activate/{i}').read()
    freeze = lambda s: tab.cdp('Page.setWebLifecycleState', state=s)
    # frozen, as Android does with a hidden page after a while; nobody took the turn: the page goes on where it was
    await tab.js("window.stays = 1"); front(blank['id']); await tab.until("document.visibilityState==='hidden'", 5); await asyncio.sleep(1); await freeze('frozen'); await asyncio.sleep(2); await freeze('active'); front(tab.id); await asyncio.sleep(1)
    ok(await tab.js('window.stays === 1') and await tab.js(ME), 'frozen and back, nobody took the turn: it goes on where it was')
    await tab.click('#me'); await tab.until("!!document.querySelector('#mydevch')"); await tab.click('#mydevch'); await tab.fill('#mydev', 'Thawed'); await tab.click('#mydevok'); await asyncio.sleep(1.5)
    v = await tab.js("""new Promise((ok)=>{const r=indexedDB.open('artichat-2');r.onsuccess=()=>{const q=r.result.transaction('kv').objectStore('kv').get('outer');q.onsuccess=()=>ok(JSON.stringify(q.result))}})"""); ok('Thawed' in (v or ''), 'and it stores again: a new name for the device is on the disk')
    r = await tab.js("(async()=>{const l=await navigator.locks.query();return l.held.map(x=>x.name).join()})()"); ok(r == 'artichat', f'and it has the turn again ({r})')
    front(blank['id']); await tab.until("document.visibilityState==='hidden'", 5); await asyncio.sleep(1); await freeze('frozen')
    a = await app(); t = await a.until(ME, 20); ok(t is not None, 'the tab is FROZEN: the app opens' + (f' ({t:.1f} s)' if t is not None else ': NO; it says: ' + str(await a.js('document.body.innerText'))[:160]))
    await freeze('active'); ok(await tab.until(OTHER, 10) is not None and await tab.js('window.stays === undefined'), 'the tab wakes: it loads again, and says where it is open'); ok(await a.js(ME), 'and the app keeps its turn')
    urllib.request.urlopen(f'http://127.0.0.1:{PORT}/json/close/{a.id}').read(); front(tab.id); ok(await tab.until(ME, 15) is not None, 'the app closed: the tab opens again')
    # another page had the turn while this one was frozen, and is closed again when it wakes: what this one remembers is old
    await tab.js("window.stays = 1"); front(blank['id']); await tab.until("document.visibilityState==='hidden'", 5); await asyncio.sleep(1); await freeze('frozen')
    a = await app(); assert await a.until(ME, 20); urllib.request.urlopen(f'http://127.0.0.1:{PORT}/json/close/{a.id}').read(); await asyncio.sleep(1); await freeze('active'); front(tab.id)
    ok(await tab.until("window.stays === undefined && " + ME, 15) is not None, 'another had the turn meanwhile and is gone: the tab loads again before it goes on')
    # the tab stands in line, is frozen, and the app is closed: the turn must not go to a page that stands still. Another page in front first: closing the app would else bring the tab to the front, and wake it
    front(blank['id']); await tab.until("document.visibilityState==='hidden'", 5); a = await app(); assert await a.until(ME, 15); assert await tab.until(OTHER, 10); await tab.js("window.ticks=0;setInterval(()=>ticks++,100)"); await asyncio.sleep(1); await freeze('frozen'); n = await tab.js('window.ticks'); await asyncio.sleep(1.5); still = await tab.js('window.ticks') == n
    urllib.request.urlopen(f'http://127.0.0.1:{PORT}/json/close/{a.id}').read(); await asyncio.sleep(1); a = await app(); t = await a.until(ME, 12); ok(still and t is not None, 'the tab in line is FROZEN, the app is closed and opened again: it opens' + (f' ({t:.1f} s)' if t is not None else ': NO; it says: ' + str(await a.js('document.body.innerText'))[:120]))
    urllib.request.urlopen(f'http://127.0.0.1:{PORT}/json/close/{a.id}').read(); await freeze('active'); front(tab.id); ok(await tab.until(ME, 15) is not None, 'the app closed, the tab wakes: it opens')
    # the network is dead when it wakes without its turn: the old page stays on the screen for seconds, and nobody must be able to write in it
    net = lambda on: [x.send_signal(signal.SIGCONT if on else signal.SIGSTOP) for x in procs[:2]]; hide = lambda: front(blank['id'])
    await tab.js("window.stays = 1; localStorage.diary = ''; document.addEventListener('resume', () => setInterval(() => { localStorage.diary += document.querySelector('#me, #text, .item') ? 'u' : 'c'; }, 100))"); hide(); await tab.until("document.visibilityState==='hidden'", 5); await asyncio.sleep(1); await freeze('frozen'); a = await app(); assert await a.until(ME, 20); front(blank['id']); net(False); urllib.request.urlopen(f'http://127.0.0.1:{PORT}/json/close/{a.id}').read(); await freeze('active'); front(tab.id); await asyncio.sleep(3); net(True); assert await tab.until('window.stays === undefined', 20); see = await tab.js("localStorage.diary || ''"); n = {k: see.count(k) for k in 'uc'}
    ok(n['u'] < 3 and n['c'] > 10, f"it wakes without its turn and without a network: nobody can write in the old page while it waits (each tenth of a second: could {n['u']}, could not {n['c']})"); ok(await tab.until(ME, 40) is not None, 'the network is back: it opens')
    # a page that is only opening, without a network, lets go as well
    net(False); await tab.js('location.reload()'); await asyncio.sleep(1); assert await tab.until("!!document.querySelector('#opening')", 25); hide(); await tab.until("document.visibilityState==='hidden'", 5); a = await app(); await a.until("!!document.querySelector('#opening, .empty')", 25); t = await a.until("!!document.querySelector('#opening')", 12); ok(t is not None, 'a hidden page that is only opening lets go: the app has the turn'); net(True); ok(await a.until(ME, 40) is not None, 'and opens when the network is back')
    urllib.request.urlopen(f'http://127.0.0.1:{PORT}/json/close/{a.id}').read(); front(tab.id); assert await tab.until(ME, 40)
    # frozen in the middle of a save: an open transaction would keep the store shut, and the app would stay an empty page. The page's own save of 'outer' is held open here by more to write in the same transaction
    await tab.js("(()=>{const o=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(v,k){const r=o.call(this,v,k);if(k==='outer'){const s=this,e=performance.now()+window.slow,more=()=>{if(performance.now()<e)o.call(s,1,'zz').onsuccess=more};window.began=1;more()}return r}})(); window.stays = 1")
    async def rename(n, ms): await tab.js(f"window.slow={ms};window.began=0"); await tab.click('#me'); await tab.until("!!document.querySelector('#mydevch')"); await tab.click('#mydevch'); await tab.fill('#mydev', n); await tab.click('#mydevok')
    front(blank['id']); await tab.until("document.visibilityState==='hidden'", 5); await rename('Halfway', 2500); began = await tab.js('window.began'); await freeze('frozen'); await asyncio.sleep(3); await freeze('active'); front(tab.id); await asyncio.sleep(4)
    v = await tab.js("""new Promise((ok)=>{const r=indexedDB.open('artichat-2');r.onsuccess=()=>{const q=r.result.transaction('kv').objectStore('kv').get('outer');q.onsuccess=()=>ok(JSON.stringify(q.result))}})"""); ok(began and 'Halfway' in (v or '') and await tab.js('window.stays === 1') and 'could not be' not in await tab.js('document.body.innerText'), 'frozen in the middle of a save, nobody came: it is stored after all, and no alarm')
    front(blank['id']); await tab.until("document.visibilityState==='hidden'", 5); await rename('Lost', 9000); began = await tab.js('window.began'); await freeze('frozen'); a = await app(); t = await a.until(ME, 10); ok(began and t is not None, 'frozen in the middle of a save: the app opens' + (f' ({t:.1f} s)' if t is not None else ': NO; it says: ' + repr(await a.js('document.body.innerText'))))
asyncio.run(main()); print('faults:', bad); sys.exit(bool(bad))
