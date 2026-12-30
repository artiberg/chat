#!/bin/sh
# backup.sh home|cards, run by artichat-backup@.service as the user that owns the data
set -eu; d="/var/lib/artichat-$1"; mkdir -p "$d/backup"; t="$d/backup/$(date +%F).db"; n="$d/backup/.new"; rm -f "$n"          # beside the one of today, which stays until the new one is whole
if [ "$1" = home ]; then node --no-warnings copy.mjs "$d/data.db" "$n"; else node --no-warnings -e 'const { DatabaseSync } = require("node:sqlite"); new DatabaseSync(process.argv[1]).prepare("VACUUM INTO ?").run(process.argv[2])' "$d/data.db" "$n"; fi
mv -f "$n" "$t"
ls "$d"/backup/*.db | sort | head -n -7 | xargs -r rm -f --
