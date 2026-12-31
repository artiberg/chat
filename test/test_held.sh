#!/bin/bash
# The command and a text that is held: the net is gone, Anna writes and then says no, and the net comes back. The text stays, and no later command waits for it (pushed() in artichat.mjs; before: 20, 4 and 11 seconds). test_held.sh [PORT]
cd "$(dirname "$0")/.." || exit 1; b=${1:-0}; while [ "$b" = 0 ] || [ "$(ss -Hltn 2>/dev/null | grep -cE ":($((b+1))|$((b+2))|$((b+4))|$((b+5))) ")" != 0 ]; do b=$((25000 + RANDOM % 5000)); done;          # (a port that something else has: then its servers would answer for ours)
 T=$(mktemp -d); trap 'kill $(jobs -p) 2>/dev/null; rm -rf "$T"' EXIT; bad=0
up() { node --no-warnings serve.mjs $((b+1)) "$T/a.db" >/dev/null & S1=$!; node --no-warnings serve.mjs $((b+2)) "$T/b.db" >/dev/null & S2=$!; }; up; node --no-warnings serve-cards.mjs $((b+4)) "$T/c.db" --demo >/dev/null & sleep 1
x() { local w=$1; shift; ARTICHAT_HOME=$T/$w timeout 50 ./artichat.mjs "$@" 2>&1; }
t() { local s=$SECONDS n; x anna "$@" > "$T/out" || { echo "FAIL artichat $*: $(tail -1 "$T/out")"; bad=1; }; n=$((SECONDS - s)); if [ $n -le 3 ]; then echo "ok   artichat $1 takes $n s"; else echo "FAIL artichat $1 takes $n s"; bad=1; fi; }
for p in anna mal bo; do mkdir "$T/$p"; echo '{"servers":["http://127.0.0.1:'$((b+1))'","http://127.0.0.1:'$((b+2))'"],"cards":"http://127.0.0.1:'$((b+4))'"}' > "$T/$p/config.json"; o=$(x $p new $p@mail.example); x $p code "$(grep -oE '[0-9]{8}$' <<<"$o")" >/dev/null; done
x mal send anna@mail.example hello >/dev/null; x anna check >/dev/null; x anna accept 1 >/dev/null; ARTICHAT_HOME=$T/anna ./artichat.mjs serve >/dev/null 2>&1 & A=$!; sleep 2; x anna send 1 first >/dev/null
kill $S1 $S2; wait $S1 $S2 2>/dev/null; sleep 1; x anna send 1 waits >/dev/null; x anna decline 1 >/dev/null; up; sleep 9          # (a server that did not answer is asked again within some seconds)
t add bo@mail.example; t send bo@mail.example hello; kill $A; wait $A 2>/dev/null; t list
m=$(x mal check); if grep -q '| first' <<<"$m" && ! grep -q '| waits' <<<"$m"; then echo 'ok   and Mal has the first text, not the one that waited'; else echo "FAIL Mal reads: $m"; bad=1; fi
# accept waits for a directory that takes twelve seconds; a decline is said meanwhile: the later word holds
cat > "$T/slow.mjs" <<'E'
import http from 'node:http'; import { existsSync } from 'node:fs'; const [, , from, to, flag] = process.argv;
http.createServer((q, r) => { const l = []; q.on('data', (x) => l.push(x)); q.on('end', () => setTimeout(() => { const p = http.request({ host: '127.0.0.1', port: to, path: q.url, method: q.method, headers: q.headers }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); }); p.on('error', () => r.destroy()); p.end(Buffer.concat(l)); }, existsSync(flag) && q.url.endsWith('/card') ? 12000 : 0)); }).listen(Number(from), '127.0.0.1');
E
node "$T/slow.mjs" $((b+5)) $((b+4)) "$T/slow" & sleep 1
mkdir "$T/eva"; echo '{"servers":["http://127.0.0.1:'$((b+1))'"],"cards":"http://127.0.0.1:'$((b+5))'"}' > "$T/eva/config.json"; o=$(x eva new eva@mail.example); x eva code "$(grep -oE '[0-9]{8}$' <<<"$o")" >/dev/null
x mal send eva@mail.example hello >/dev/null; touch "$T/slow"; ARTICHAT_HOME=$T/eva ./artichat.mjs serve >/dev/null 2>&1 & sleep 3; was=$(x eva list)
# (first: the directory's answer was known already, and accept was done before the no)
x eva accept 1 > "$T/acc" & a=$!; sleep 1; first=$(cat "$T/acc"); d=$(x eva decline 1); wait $a; sleep 1; l=$(x eva list); s=$(tail -1 "$T/acc")
if [ -n "$was" ] && [ "$d" = declined ] && [ -n "$s" ] && [ -z "$l" ] && { [ -n "$first" ] || ! grep -q '^accepted' <<<"$s"; }; then echo "ok   accept with a slow directory, then decline: it is declined (accept says${first:+, before the no}: $s)"; else echo "FAIL accept, then decline: before '$was', decline '$d', accept '$s', after '$l'"; bad=1; fi
# the same when the chat is open already: the yes is said once more, and then the no
rm -f "$T/slow"; mkdir "$T/ivo"; cp "$T/eva/config.json" "$T/ivo/"; o=$(x ivo new ivo@mail.example); x ivo code "$(grep -oE '[0-9]{8}$' <<<"$o")" >/dev/null; x mal send ivo@mail.example hello >/dev/null; x ivo check >/dev/null; o1=$(x ivo accept 1 | tail -1); touch "$T/slow"
ARTICHAT_HOME=$T/ivo ./artichat.mjs serve >/dev/null 2>&1 & sleep 3; was=$(x ivo list); x ivo accept 1 > "$T/acc" & a=$!; sleep 2; first=$(cat "$T/acc"); d=$(x ivo decline 1); wait $a; sleep 1; l=$(x ivo list); s=$(tail -1 "$T/acc")
if [ -n "$was" ] && ! grep -q WANTS <<<"$was" && [ "$d" = declined ] && [ -n "$s" ] && [ -z "$first" ] && [ -z "$l" ]; then echo "ok   the same for a chat that is open already (accept says: $s)"; else echo "FAIL accept of an open chat, then decline: '$o1' before '$was', at once '$first', decline '$d', accept '$s', after '$l'"; bad=1; fi
# a yes counts for those whom the question named: Max asked as one person, takes Bo in, and then one more after the question was printed
rm -f "$T/slow"; for p in ada cy; do mkdir "$T/$p"; cp "$T/bo/config.json" "$T/$p/"; o=$(x $p new $p@mail.example); x $p code "$(grep -oE '[0-9]{8}$' <<<"$o")" >/dev/null; done
cat > "$T/grow.mjs" <<'E'
const [, , b0, T, repo] = process.argv, at = (f) => import(repo + '/src/' + f + '.mjs'), { Client } = await at('client'), { edge } = await at('edge'), { ask, limits } = await at('wire'), { existsSync, writeFileSync } = await import('node:fs');
const b = Number(b0), S = [1, 2].map((i) => 'http://127.0.0.1:' + (b + i)), cards = 'http://127.0.0.1:' + (b + 4), net = edge(ask, cards), m = new Map(), sl = (n) => new Promise((r) => setTimeout(r, n));
const c = new Client({ net: (u, op, body, { signal } = {}) => net(u, op, body, { signal, limits: limits(op, body) }), store: { get: async (k) => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); }, many: async (l) => { for (const [k, v] of l) m.set(k, v); }, keys: async (p) => [...m.keys()].filter((k) => k.startsWith(p)), clear: async () => m.clear() }, cards, scryptN: 1024 });
await c.create({ name: 'max@mail.example', display: 'Max', servers: S, label: 'x' }); const r = await c.claim(); await c.confirm(r.demo); const id = async (n) => c.addContact((await c.lookup(n + '@mail.example')).card, 'lookup'), [a, bo, cy] = [await id('ada'), await id('bo'), await id('cy')];
const cid = c.newConv([a]); c.send(cid, 'text', 'hello'); await sl(2000); writeFileSync(T + '/did0', ''); let i = 0; for (const who of [bo, cy]) { i++; while (!existsSync(T + '/go' + i)) await sl(100); await c.setMembers(cid, [...c.current(c.S.convs[cid]).head.members, who]); await sl(2500); writeFileSync(T + '/did' + i, ''); } await sl(60000);
E
node --no-warnings "$T/grow.mjs" $b "$T" "$PWD" & w() { local i; for i in $(seq 300); do [ -e "$T/$1" ] && return; sleep 0.1; done; echo "FAIL waited for $1"; bad=1; }
w did0; x ada check >/dev/null; x ada accept 1 >/dev/null; touch "$T/go1"; w did1; x ada list >/dev/null; q=$(x ada accept 1); touch "$T/go2"; w did2; y=$(x ada accept 1); j=$(x ada check --json); l=$(x ada list); z=$(x ada accept 1)
if grep -q '^not open yet.*bo@' <<<"$q" && ! grep -q 'cy@' <<<"$q" && ! grep -q '^accepted' <<<"$y" && grep -qi 'cy' <<<"$y" && grep -q 'cy@.*WANTS' <<<"$l" && grep -q '^accepted.*cy@' <<<"$z"; then echo "ok   a yes counts for those whom the question named (it says: $y)"; else echo "FAIL the question '$q', the yes '$y', the list '$l', the next yes '$z'"; bad=1; fi
if grep -q '"others":\[[^]]*cy@' <<<"$j"; then echo 'ok   and check --json names them'; else echo "FAIL check --json: $j"; bad=1; fi
exit $bad
