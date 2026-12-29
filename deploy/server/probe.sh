#!/bin/sh
# sudo deploy/server/probe.sh, on a machine that setup.sh has set up: can a program that is shut in as ours get out?
set -eu; cp "$(dirname "$0")/probe.mjs" /opt/artichat/probe.mjs; echo ARGS=/opt/artichat/probe.mjs > /etc/artichat/probe.env; d=/etc/systemd/system/artichat@probe.service.d; mkdir -p $d; printf '[Service]\nRestart=no\n' > $d/once.conf; systemctl daemon-reload
t=$(date '+%F %T'); systemctl start artichat@probe; while systemctl is-active -q artichat@probe; do sleep 1; done; journalctl -u artichat@probe --since "$t" --no-pager -o cat; echo "ended by: $(systemctl show -P Result artichat@probe) (oom-kill is right)"
systemctl reset-failed artichat@probe 2>/dev/null || true; rm -rf $d /etc/artichat/probe.env /opt/artichat/probe.mjs /var/lib/private/artichat-probe /var/lib/artichat-probe; systemctl daemon-reload
