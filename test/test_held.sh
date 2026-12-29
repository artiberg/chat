#!/bin/bash
# The command and a text that is held: the net is gone, Anna writes and then says no, and the net comes back. The text stays, and no later command waits for it (pushed() in artichat.mjs; before: 20, 4 and 11 seconds). test_held.sh [PORT]
cd "$(dirname "$0")/.." || exit 1; b=${1:-$((25000 + RANDOM % 5000))}; T=$(mktemp -d); trap 'kill $(jobs -p) 2>/dev/null; rm -rf "$T"' EXIT; bad=0
up() { node --no-warnings serve.mjs $((b+1)) "$T/a.db" >/dev/null & S1=$!; node --no-warnings serve.mjs $((b+2)) "$T/b.db" >/dev/null & S2=$!; }; up; node --no-warnings serve-cards.mjs $((b+4)) "$T/c.db" --demo >/dev/null & sleep 1
x() { local w=$1; shift; ARTICHAT_HOME=$T/$w timeout 50 ./artichat.mjs "$@" 2>&1; }
t() { local s=$SECONDS n; x anna "$@" > "$T/out" || { echo "FAIL artichat $*: $(tail -1 "$T/out")"; bad=1; }; n=$((SECONDS - s)); if [ $n -le 3 ]; then echo "ok   artichat $1 takes $n s"; else echo "FAIL artichat $1 takes $n s"; bad=1; fi; }
for p in anna mal bo; do mkdir "$T/$p"; echo '{"servers":["http://127.0.0.1:'$((b+1))'","http://127.0.0.1:'$((b+2))'"],"cards":"http://127.0.0.1:'$((b+4))'"}' > "$T/$p/config.json"; o=$(x $p new $p@mail.example); x $p code "$(grep -oE '[0-9]{8}$' <<<"$o")" >/dev/null; done
x mal send anna@mail.example hello >/dev/null; x anna check >/dev/null; x anna accept 1 >/dev/null; ARTICHAT_HOME=$T/anna ./artichat.mjs serve >/dev/null 2>&1 & A=$!; sleep 2; x anna send 1 first >/dev/null
kill $S1 $S2; wait $S1 $S2 2>/dev/null; sleep 1; x anna send 1 waits >/dev/null; x anna decline 1 >/dev/null; up; sleep 9          # (a server that did not answer is asked again within some seconds)
t add bo@mail.example; t send bo@mail.example hello; kill $A; wait $A 2>/dev/null; t list
m=$(x mal check); if grep -q '| first' <<<"$m" && ! grep -q '| waits' <<<"$m"; then echo 'ok   and Mal has the first text, not the one that waited'; else echo "FAIL Mal reads: $m"; bad=1; fi
exit $bad
