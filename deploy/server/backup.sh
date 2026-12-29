#!/bin/sh
# backup.sh home|cards, run by artichat-backup@.service as the user that owns the data
set -eu; d="/var/lib/artichat-$1"; mkdir -p "$d/backup"; t="$d/backup/$(date +%F).db"; rm -f "$t"
if [ "$1" = home ]; then node --no-warnings copy.mjs "$d/data.db" "$t"; else node --no-warnings -e 'const { DatabaseSync } = require("node:sqlite"); new DatabaseSync(process.argv[1]).prepare("VACUUM INTO ?").run(process.argv[2])' "$d/data.db" "$t"; fi
ls "$d"/backup/*.db | sort | head -n -7 | xargs -r rm -f --
