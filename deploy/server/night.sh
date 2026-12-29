#!/bin/sh
# Each night after the updates: a program that still runs an older Node than the one on the disk is started again. (A whole restart, when one is needed, is unattended-upgrades' work.)
for u in home cards; do p=$(systemctl show -P MainPID "artichat@$u" 2>/dev/null); [ "${p:-0}" -gt 0 ] || continue; case "$(readlink "/proc/$p/exe")" in *'(deleted)') systemctl restart "artichat@$u";; esac; done
