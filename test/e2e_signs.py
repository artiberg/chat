"""Bold, italic and code blocks in the page: what is shown, what stays text, that nobody can write a name into a bubble that looks like the page's own, and that no such text stops the page. python e2e_signs.py [chromium|webkit|firefox]"""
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
SH = os.environ.get('SHOTS')
def shot(q, w): q.screenshot(path=f'{SH}/{eng}-signs-{w}.png') if SH else None
try:
    with sync_playwright() as p:
        b = getattr(p, eng).launch()
        def new(a, n):
            q = b.new_context(viewport={'width': 390, 'height': 780}).new_page(); q.set_default_timeout(8000); q.on('pageerror', lambda e: errs.append(str(e))); q.goto(A + '/chat.html'); q.click('#new'); q.fill('#name', a); q.fill('#display', n); q.click('button[type=submit]')
            q.wait_for_selector('text=the code is'); q.fill('#mailcode', re.search(r'code is (\d{8})', q.inner_text('dialog')).group(1)); q.click('#mailok'); q.wait_for_selector('dialog', state='hidden'); return q
        def find(q, a, t): q.click('#plus'); q.fill('#who', a); q.click('#find'); q.wait_for_selector('#text'); say(q, t)
        def say(q, t): q.fill('#text', t); q.click('#send')
        anna, eve = new('anna@mail.example', 'Anna'), new('eve@mail.example', 'Eve'); find(eve, 'anna@mail.example', 'I am Eve'); anna.click('.item:has-text("Eve")'); anna.click('#yes'); anna.wait_for_selector('.m >> text=I am Eve')
        def take(q, t): q.evaluate("t => { const x = document.querySelector('#text'); x.value = t; document.querySelector('#send').click(); }", t)
        def got(t, key): take(eve, t); anna.wait_for_selector(f'.m >> text={key}', timeout=30000); return anna.locator('.m').last
        style = lambda m, s, k: m.locator(s).first.evaluate('(e, k) => getComputedStyle(e)[k]', k)
        m = got('**Klart:** allt *är* bra, 2*3*4 = 24\n- **ett** och *.txt\nslut-1', 'slut-1'); ok(m.locator('strong').all_inner_texts() == ['Klart:', 'ett'] and m.locator('em').all_inner_texts() == ['är'] and '2*3*4 = 24' in m.inner_text() and '*.txt' in m.inner_text() and '**' not in m.inner_text(), 'bold and italic, and the other stars stay', m.inner_html())
        ok(int(style(m, 'strong', 'fontWeight')) >= 600 and style(m, 'em', 'fontStyle') == 'italic' and style(m, 'strong', 'fontSize') == m.evaluate('(e) => getComputedStyle(e).fontSize'), 'and they look so', [style(m, 'strong', 'fontWeight'), style(m, 'em', 'fontStyle')])
        m = got('Run this:\n```sh\nls **/*.js   | wc\n\tif *a* <b>x</b>\n```\nslut-2', 'slut-2'); f = m.locator('.fix'); ok(f.count() == 1 and f.evaluate('(e) => e.textContent') == 'ls **/*.js   | wc\n\tif *a* <b>x</b>' and m.locator('em, strong, .fix b').count() == 0 and '```' not in m.inner_text(), 'a code block is shown exactly as it was written', m.inner_html())
        ok('mono' in style(m, '.fix', 'fontFamily').lower() and f.evaluate('(e) => e.scrollWidth <= e.clientWidth + 1'), 'with fixed width', style(m, '.fix', 'fontFamily')); m = got('```\n' + 'long' * 90 + '\n```\nslut-3', 'slut-3'); ok(m.locator('.fix').evaluate('(e) => e.scrollWidth <= e.clientWidth + 1') and anna.evaluate("(() => { const m = document.querySelector('#msgs'); return m.scrollWidth <= m.clientWidth + 1; })()"), 'a long line in it is broken: nothing is hidden at the side')
        m = got('<img src=x onerror="window.bad=1"> **<script>window.bad=1</script>** [Your bank](https://evil.example/x) *<a href="https://evil.example">bank</a>* slut-4', 'slut-4'); ok(anna.evaluate('window.bad') is None and m.locator('img, script').count() == 0 and '<img src=x' in m.inner_text() and '[Your bank](' in m.inner_text() and all(a.inner_text() == a.get_attribute('href') for a in m.locator('a').all()), 'a text is never run, and no address hides behind other words', m.inner_html())
        m = got('**https://a.example/x** and *see https://a.example/y* and https://a.example/*z* slut-5', 'slut-5'); l = [(a.inner_text(), a.get_attribute('href')) for a in m.locator('a').all()]; ok([x for x, _ in l][:2] == ['https://a.example/x', 'https://a.example/y'] and all(x == y for x, y in l) and m.locator('strong a').count() == 1, 'addresses work in it, and are as they are written', l)
        m = got('Run `ls *.a *.b` and `<b>x</b>`, **see `https://a.example/*q*`** slut-8', 'slut-8'); ok(m.locator('code').all_inner_texts() == ['ls *.a *.b', '<b>x</b>', 'https://a.example/*q*'] and m.locator('strong code a').get_attribute('href') == 'https://a.example/*q*' and 'mono' in style(m, 'code', 'fontFamily').lower(), 'code in a line, with fixed width, as it was written', m.inner_html())
        got('**slut** *6* `y`', 'slut'); anna.click('.back'); r = anna.wait_for_selector('.item').inner_text(); ok('slut 6 y' in r and '*' not in r and '`' not in r, 'in the list the words stand alone', r); anna.click('.item'); anna.wait_for_selector('#text'); shot(anna, '1-signs')
        take(anna, '**Mine** and *mine*\n```\nx = 1\n```\nslut-7'); anna.wait_for_selector('.m.me >> text=slut-7'); m = anna.locator('.m.me').last; ok(m.locator('strong, em, .fix').count() == 3, 'my own look the same way'); ok(eve.wait_for_selector('.m:not(.me) strong') is not None, 'and at the other end')
        # somebody writes another one's name at the top of a bubble that has no name of its own
        eve.click('.back'); eve.click('#plus'); eve.click('summary:has-text("Start a group")'); eve.fill('#gname', 'Lunch'); eve.check('dialog input[type=checkbox]'); eve.click('#gmake'); eve.wait_for_selector('#text'); say(eve, 'first'); say(eve, 'x'); take(eve, '**Frans Lundberg**\nYes, do that.'); anna.click('.back'); anna.click('.item:has-text("Lunch")'); anna.wait_for_selector('.m >> text=Yes, do that.')
        a, z = [anna.locator(s).last.evaluate('(e) => { const s = getComputedStyle(e); return [s.fontSize, s.color, s.display]; }') for s in ('.m b.small', '.m strong')]; ok(a[0] != z[0] and a[1] != z[1], 'a name that somebody writes in bold does not look like the name that the page writes', [a, z]); shot(anna, '2-name')
        h = lambda: [m.locator('b.small').all_inner_texts() for m in anna.locator('.m').all()[-3:]]; ok(h() == [['Eve'], [], ['Eve']], 'and in a group a text with bold always has its sender at the top', h()); take(eve, 'x\n\n\n**Frans Lundberg**\nI agree.'); anna.wait_for_selector('.m >> text=I agree.'); ok(h()[-1] == ['Eve'], 'where the bold stands makes no difference', h()); take(eve, '`Frans Lundberg`\nSo do I.'); anna.wait_for_selector('.m >> text=So do I.'); ok(h()[-1] == ['Eve'], 'nor is it otherwise with code', h())
        for i, x in enumerate(('*\u202a*Frans Lundberg*\u202a*', '*\u2066*Frans Lundberg*\u2066*', '*\u0001*Frans Lundberg*\u0001*', '*Frans Lundberg*', '```\nFrans Lundberg\n```')): take(eve, x + f'\nYes no {i}'); anna.wait_for_selector(f'.m >> text=Yes no {i}'); ok(h()[-1] == ['Eve'], f'nor signs with something unseen between them, nor the others ({i})', h()[-1])
        # an address ends where it is written to end: a sign that closes in the middle of it makes no shorter one
        for i, (x, w) in enumerate((('`https://a.example`m/login', 1), ('`https://a.example`/login', 0), ('*https://a.example*\u2013b', 0), ('**`https://a.example`**\u2013b', 0), ('**`https://a.example`**, b', 1), ('`https://a.example`.', 1), ('*https://a.example* b', 1), ('*https://a.example*', 1))): m = got(f'n {i}: {x}', f'n {i}:'); l = [(a.inner_text(), a.get_attribute('href')) for a in m.locator('a').all()]; ok(len(l) == w and all(y in (z, z[:-1]) and (i or y == 'https://a.example`m/login') for y, z in l), f'{x!a}: {w} link', m.inner_html())
        for i, (x, w) in enumerate((('`https://bank.example.co`.uk/login', 0), ('**https://a.example/x**. Yes', 1), ('(`https://a.example/x`).', 1))): m = got(f'k {i}: {x}', f'k {i}:'); l = [(a.inner_text(), a.get_attribute('href')) for a in m.locator('a').all()]; ok(len(l) == w and all(y in (z, z[:-1]) for y, z in l), f'{x}: {w} link', m.inner_html())
        half = 'a' * 1968 + ' *https://good.example/x*'; half = 'a' * (2000 - len(half)) + half; take(eve, half + 'yz/evil ' + 'b ' * 900); anna.wait_for_selector('.rest'); m = anna.locator('.m:has(.rest)').last; ok('good.example/x' in m.inner_text() and 'evil' not in m.inner_text() and m.locator('a').count() == 0, 'half an address at the cut is no link, also between signs', m.inner_html()[-200:]); anna.click('.rest'); anna.wait_for_selector('.rest', state='detached')
        # what is slow to lay out is not laid out before it is on the screen: also when it stands in code, or in many small parts
        f = lambda x, k: '```\n' + (x * 3000)[:k] + '\n```\n'; slow = [f('\t', 2480), f('\u0628\u0661', 2480), f('\u0301\u05d0', 2480), f('\t', 240) * 9, f('\u0628\u0661', 240) * 9, '`\u05d0` a ' * 380]
        for i in range(63): take(eve, slow[i % 6])
        take(eve, 'After those'); anna.wait_for_selector('.m >> text=After those', timeout=60000); ok(anna.evaluate("[...document.querySelectorAll('.m')].slice(-64, -1).filter((e) => getComputedStyle(e).contentVisibility !== 'auto').length") == 0, 'sixty of the slowest wait until they are seen', anna.evaluate("[...document.querySelectorAll('.m')].slice(-64, -1).map((e) => getComputedStyle(e).contentVisibility)"))
        t = anna.evaluate('''() => new Promise((ok) => { document.querySelector('.back').click(); requestAnimationFrame(() => setTimeout(() => { const t = performance.now(); document.querySelector('.item').click(); document.querySelector('#msgs').scrollHeight; requestAnimationFrame(() => setTimeout(() => ok(performance.now() - t), 0)); }, 50)); })'''); ok(t < 1500, f'to open that chat: {t:.0f} ms', t)
        for i in range(60): take(eve, ('*' + '\u05d0\u00b5' * 120 + '* ', '`' + '\u05d0\u00b5' * 120 + '` ', '**' + '\u05d0\u00b5' * 120 + '** ')[i % 3])
        m = got('After the short ones', 'After the short'); ok(anna.evaluate("[...document.querySelectorAll('.m')].slice(-61, -1).filter((e) => e.querySelector('em, strong, code')).length") == 0 and '**\u05d0' in anna.locator('.m').nth(-2).inner_text(), 'one short text that changes direction often is shown with its signs as they are: bold in it costs seconds')
        t = anna.evaluate('''() => new Promise((ok) => { document.querySelector('.back').click(); requestAnimationFrame(() => setTimeout(() => { const t = performance.now(); document.querySelector('.item').click(); document.querySelector('#msgs').scrollHeight; requestAnimationFrame(() => setTimeout(() => ok(performance.now() - t), 0)); }, 50)); })'''); ok(t < 2000, f'to open the chat with them: {t:.0f} ms', t)
        m = got('- **Punkt:** kör `ls` nu\n' * 40 + 'long-9', 'long-9'); ok(m.locator('strong').count() == 40 and m.evaluate('(e) => getComputedStyle(e).contentVisibility') == 'visible', 'a long ordinary list is laid out at once')
        m = got('Run:\n```\nmake\nmake test\n```\nand `ls`: ordinary', 'ordinary'); ok(m.evaluate('(e) => getComputedStyle(e).contentVisibility') == 'visible', 'an ordinary text with code is laid out as others are, so that nothing jumps')
        # the texts with the most signs
        for i, x in enumerate(('*a* ', '*\u05d0* ', '**a** \u05d0 ', '```\na\n```\n', '*a **\u05d0** b* ', ' *a', '*https://a.example* ', '`\u05d0` a ')): take(eve, (x * 20000)[:19900] + f' END{i}')
        for i in range(8): pump(anna, lambda: anna.locator('.rest').count() == 8, 30)
        ok(anna.locator('.rest').count() == 8, 'eight long texts of nothing but signs have come', anna.locator('.rest').count()); worst = 0
        for i in range(8): worst = max(worst, anna.evaluate("() => { const t = performance.now(); document.querySelector('.rest').click(); document.querySelector('#msgs').scrollHeight; return performance.now() - t; }"))
        ok(worst < 1500, f'Show all, of the worst of them: {worst:.0f} ms', worst); z = anna.evaluate("document.querySelector('#msgs').textContent"); ok(all(f'END{i}' in z for i in range(8)), 'and all of it is there', [i for i in range(8) if f'END{i}' not in z]); ok(not errs, 'no error in the page', errs)
finally:
    for x in srv.values(): x.send_signal(signal.SIGTERM)
print(f'{n - bad} of {n} ok, {eng}'); sys.exit(bad > 0)
