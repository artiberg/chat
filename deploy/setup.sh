#!/bin/bash
# sudo deploy/setup.sh: makes this machine what /etc/artichat/site.conf says: a home server, the place of the page, the card directory, or several of them. For an empty Ubuntu 24.04 or 26.04.
# Run from the folder of the version that shall run (a clone, or an unpacked release). After a change in site.conf: artichat-setup, which is this script of the version in use. For a new version: artichat-update. Run again it does no harm, and the data stays.
# If the new version does not answer, the one before is put back.
this=${1:-}; set -euo pipefail; cd "$(dirname "$(readlink -f "$0")")/.."; export DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1 LC_ALL=C
say() { echo "== $*"; }; die() { echo "!! $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || die 'run it with sudo'; E=/etc/artichat; O=/opt/artichat; mkdir -p -m 755 $E $O
[ -f $E/site.conf ] || { cp deploy/server/site.conf.example $E/site.conf; say "Now write into $E/site.conf what this machine is, and run this again. (Nothing is installed yet.)"; exit 0; }
# first a look at the settings: a mistake is said here, before anything is changed
! grep -q $'\r' $E/site.conf || die "$E/site.conf has the line ends of Windows. Take them away: sudo sed -i 's/\\r\$//' $E/site.conf"
bad=$(grep -nvE "^[[:space:]]*(#.*)?$|^[A-Z_]+=(\"[^\"\$\`]*\"|'[^']*'|[^][:space:]\"'\$\`;&|<>()[]*)[[:space:]]*(#.*)?$" $E/site.conf | head -n 1 || true); [ -z "$bad" ] || die "$E/site.conf, line ${bad%%:*}: it should be NAME=VALUE, and with quotes when there is a space in it: NAME=\"ONE TWO\"." 
HOME_NAME= PAGE_NAME= CARDS_NAME= HOMES= CARDS= WHO= SMTP_HOST= SMTP_PORT=587 SMTP_USER= MAIL_FROM= RESTART_AT=04:30 PAGE_MOVED_TO= CERT= CALLS=; . $E/site.conf
[[ $RESTART_AT =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]] || die "RESTART_AT=$RESTART_AT: an hour like 04:30"; for u in ${HOMES//,/ } $CARDS; do [[ $u =~ ^https://[a-z0-9.-]+$ ]] || die "in HOMES and CARDS: https:// and the name, in small letters, and nothing after it: $u"; done; [ -z "$CERT" ] || [ "$CERT" = self ] || die 'CERT is empty, or self'
name() { [[ $1 =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])$ ]] || die "not a name for a machine: $1"; }; for n in $HOME_NAME $PAGE_NAME $CARDS_NAME; do name "$n"; done
[ -z "$PAGE_MOVED_TO" ] || { [[ $PAGE_MOVED_TO =~ ^https://[a-z0-9.-]+$ ]] || die "PAGE_MOVED_TO=$PAGE_MOVED_TO: https:// and the name, and nothing after it"; [ -n "$HOME_NAME" ] && [ "$HOME_NAME" != "$PAGE_NAME" ] && [ "$PAGE_MOVED_TO" != "https://$HOME_NAME" ] || die 'PAGE_MOVED_TO is for a home server that handed out the page before, and does not now'; }
[ -n "$HOME_NAME$PAGE_NAME$CARDS_NAME" ] || die 'site.conf says nothing of what this machine is'; [ -n "$HOMES" ] && [ -n "$CARDS" ] || die 'HOMES and CARDS are needed: they are written into the page'; [ -n "$WHO" ] || die "WHO is empty: who may join? '*' is anybody"
[ -z "$CARDS_NAME" ] || { [ "$CARDS_NAME" != "$HOME_NAME" ] && [ "$CARDS_NAME" != "$PAGE_NAME" ] || die 'the directory needs a name of its own'; [ -n "$SMTP_HOST" ] && [ -n "$MAIL_FROM" ] && [ -s $E/mail-password ] || die "the directory sends codes by mail: SMTP_HOST, SMTP_USER, MAIL_FROM, and the password in $E/mail-password"; }
[ -z "$HOME_NAME" ] || case ",$HOMES," in *",https://$HOME_NAME,"*) ;; *) die "https://$HOME_NAME is not among HOMES";; esac
for r in "home $HOME_NAME" "cards $CARDS_NAME"; do set -- $r; [ -z "${2:-}" ] || [ ! -f "$E/$1.moved" ] || die "'$1' was $(cat "$E/$1.moved") from this machine. Take its name out of $E/site.conf, or, if it shall run here again: sudo rm $E/$1.moved"; [ -z "${2:-}" ] || [ ! -f "$E/$1.putting" ] || die "an 'artichat-data in $1' was cut off here, and until it is done the program does not start. The same command once more; it first puts back what was here."; done
[ -z "$CARDS_NAME" ] || [ "$CARDS" = "https://$CARDS_NAME" ] || die "CARDS is not https://$CARDS_NAME"

case $CALLS in ''|no) CALLS=;; yes) [ -n "$HOME_NAME" ] || die 'CALLS=yes is for a home server'; IP=$(ip -4 route get 192.0.2.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p'); getent ahostsv4 "$HOME_NAME" | grep -q "^$IP " || die "calls need a machine that has its public address itself: $HOME_NAME is not ${IP:-an address} of this machine (look at the DNS, and at /etc/hosts here)";; *) die 'CALLS is yes, or empty';; esac

V=$(node_v=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' package.json); echo "$node_v-$(find . \( -name .git -o -name node_modules -o -path ./build -o -path ./built \) -prune -o -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum | cut -c1-12)"); T=$O/v-$V; was=$(readlink $O/now 2>/dev/null || true)          # named after its content: a changed file is another version, also without git
[ -z "$was" ] || [ "$was" = "$T" ] || [ "$this" = --this ] || die "this folder holds version $V, and ${was#$O/v-} runs here. Only the settings have changed? sudo artichat-setup. Shall this folder's version run? sudo deploy/setup.sh --this"

say 'programs, and updates that come by themselves'
apt-get() { command apt-get -o DPkg::Lock::Timeout=600 "$@"; }          # a new machine often updates itself in its first minutes
apt-get update -q >/dev/null; apt-get install -y -q ca-certificates curl gpg nginx certbot msmtp unattended-upgrades ufw >/dev/null
if [ ! -f /etc/apt/sources.list.d/nodesource.sources ]; then
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/nodesource.gpg
  printf 'Types: deb\nURIs: https://deb.nodesource.com/node_24.x\nSuites: nodistro\nComponents: main\nSigned-By: /usr/share/keyrings/nodesource.gpg\n' > /etc/apt/sources.list.d/nodesource.sources
  printf 'Package: nodejs\nPin: origin deb.nodesource.com\nPin-Priority: 700\n' > /etc/apt/preferences.d/nodesource; apt-get update -q >/dev/null
fi
apt-get install -y -q nodejs >/dev/null; say "Node $(node --version)"
rm -f /etc/apt/apt.conf.d/52artichat; cat > /etc/apt/apt.conf.d/99artichat <<X
// security updates each night, Node too; a restart when one is needed, at an hour of its own
APT::Periodic::Update-Package-Lists "1"; APT::Periodic::Unattended-Upgrade "1";
Unattended-Upgrade::Origins-Pattern { "site=deb.nodesource.com"; };
Unattended-Upgrade::Automatic-Reboot "true"; Unattended-Upgrade::Automatic-Reboot-WithUsers "true"; Unattended-Upgrade::Automatic-Reboot-Time "$RESTART_AT";
X
# the updates come a little more than an hour before that hour, not at any time in the morning
before() { date -d "1970-01-02 $RESTART_AT UTC - $1 minutes" -u +%H:%M; }; for x in "apt-daily 130" "apt-daily-upgrade 80"; do set -- $x; mkdir -p /etc/systemd/system/$1.timer.d; printf '[Timer]\nOnCalendar=\nOnCalendar=*-*-* %s\nRandomizedDelaySec=20m\n' "$(before "$2")" > /etc/systemd/system/$1.timer.d/artichat.conf; done

say "version $V"
if [ ! -f "$T/built" ] || ! cmp -s <(echo "$HOMES $CARDS") "$T/built"; then
  # fetched and built by a user of its own, who owns nothing else; then the files belong to root, and no program here can change them
  id artichat-build >/dev/null 2>&1 || useradd --system --home-dir /var/lib/artichat-build --create-home --shell /usr/sbin/nologin artichat-build; rm -rf /var/lib/artichat-build/w.*; W=$(mktemp -d /var/lib/artichat-build/w.XXXXXX); trap 'rm -rf "$W"' EXIT
  tar -c --exclude=.git --exclude=node_modules --exclude=./build . | tar -x -C "$W"; chown -R artichat-build: "$W"
  (cd "$W"; runuser -u artichat-build -- env HOME=/var/lib/artichat-build npm ci --ignore-scripts --no-audit --no-fund --silent; runuser -u artichat-build -- node --no-warnings build.mjs "$HOMES" "$CARDS" build/chat.html --site build/site) || die 'the page could not be built'
  echo "$HOMES $CARDS" > "$W/built"; rm -rf "$T.new"; cp -r --no-preserve=ownership "$W" "$T.new"; chown -R root:root "$T.new"; chmod -R u=rwX,go=rX "$T.new"; rm -rf "$T"; mv "$T.new" "$T"; rm -rf "$W"
fi; cd /          # the folder it was run from may have been the one that was made anew

say 'the programs that run'
only=; [ "$WHO" = '*' ] || only=$WHO
R1=/etc/turnserver.conf R2=/etc/systemd/system/coturn.service.d/artichat.conf R3=$E/relay.nft relay=
# the relay for voice calls (coturn): it knows one word together with the home server, and passes sound only between its own places, never to another machine. Installed before home.env is written: if that fails, all is as it was. (masked: the package would start it with settings of its own, which let anybody through to any address)
if [ -n "$CALLS" ]; then
  { command -v turnserver && command -v nft; } >/dev/null || { systemctl mask -q coturn; apt-get install -y -q coturn nftables >/dev/null || { systemctl unmask -q coturn; die 'coturn, the relay for calls, could not be installed. Nothing is changed'; }; }
  systemctl stop coturn; [ -z "$(ss -Hlun 'sport = :3478'; ss -Hltn 'sport = :3478')" ] || die 'something else has port 3478 on this machine: ss -lunp shows what'
  [ -s $E/relay-word ] || (umask 077; head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > $E/relay-word); relay="ARTICHAT_RELAY=$(cat $E/relay-word)"
fi
([ -z "$relay" ] || umask 077; printf 'ARGS=serve.mjs 8110 /var/lib/artichat-home/data.db https://%s\nARTICHAT_PROXIED=1\nARTICHAT_PAGE=none\nARTICHAT_ONLY=%s\n%s' "$HOME_NAME" "$only" "${relay:+$relay$'\n'}" > $E/home.env.new); mv $E/home.env.new $E/home.env
if [ -n "$CALLS" ]; then
  # simple-log and log-file come first: what stands before them is told to a log of its own in /var/tmp
  (umask 077; { printf '# made by deploy/setup.sh for Arti Berg Chat (CALLS=yes in /etc/artichat/site.conf)\nsimple-log\nlog-file=/dev/null\nlistening-ip=%s\nrelay-ip=%s\nallowed-peer-ip=%s\nrealm=%s\nstatic-auth-secret=%s\n' "$IP" "$IP" "$IP" "$HOME_NAME" "$(cat $E/relay-word)"
    printf '%s\n' listening-port=3478 min-port=49200 max-port=49999 use-auth-secret fingerprint stale-nonce=600 secure-stun no-tls no-dtls no-cli no-tcp-relay no-multicast-peers denied-peer-ip=0.0.0.0-255.255.255.255 denied-peer-ip=::-ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff user-quota=12 total-quota=700 max-bps=16000 no-software-attribute no-stdout-log; } > $R1.new)
  chown root:turnserver $R1.new; chmod 640 $R1.new; mv $R1.new $R1
  # what it may take from the home server beside it: little memory, one core and that one last; and it can write nothing on the disk, so that no version of it can fill it with a log
  # coturn 4.6.1 keeps some 15 kB for a minute for each address that sends it one packet: 20,000 packets from a stranger would take all its memory, and with it the calls that are on. So only so many new lines in a second; what is on goes by untouched. And no more than 200 lines at once from one address and 3000 in all, by UDP and by TCP each: who sends again on each line keeps it. 14,000 lines are all of the relay's memory, and the kernel's list of connections, which SSH and nginx need too, is short on a small machine
  # And the sound between two places at the relay is not put in that list (notrack): from each place one can write to each of the others, so 700 places would be 244,000 lines there
  { printf 'table inet artichat_relay\ndelete table inet artichat_relay\ntable inet artichat_relay {\n  set udp_from { type ipv4_addr; size 65535; flags dynamic; }\n  set tcp_from { type ipv4_addr; size 65535; flags dynamic; }\n  chain in {\n    type filter hook input priority -5; policy accept;\n'
    for x in 'udp 100 200' 'tcp 20 100'; do set -- $x; printf '    %s dport 3478 ct state new limit rate over %s/second burst %s packets drop\n    %s dport 3478 ct state new add @%s_from { ip saddr ct count over 200 } drop\n    %s dport 3478 ct state new ct count over 3000 drop\n' $1 $2 $3 $1 $1 $1; done; printf '  }\n  chain out {\n    type filter hook output priority -300; policy accept;\n    ip daddr %s udp sport 49200-49999 udp dport 49200-49999 notrack\n  }\n}\n' "$IP"; } > $R3
  mkdir -p ${R2%/*}; { printf '# made by deploy/setup.sh for Arti Berg Chat\n[Unit]\nStartLimitIntervalSec=0\n[Service]\n'; printf '%s\n' Restart=always RestartSec=5 MemoryMax=256M MemorySwapMax=0 CPUQuota=100% CPUWeight=20 LimitNOFILE=8192 ProtectSystem=strict PrivateTmp=no NoNewPrivileges=yes StandardOutput=null "ExecStartPre=+/usr/sbin/nft -f $R3" 'ExecStopPost=+-/usr/sbin/nft delete table inet artichat_relay' 'IPAddressDeny=localhost link-local multicast'; case $IP in 10.*|192.168.*|172.1[6-9].*|172.2?.*|172.3[01].*) ;; *) echo 'IPAddressDeny=10.0.0.0/8 172.16.0.0/12 192.168.0.0/16';; esac; } > $R2
  systemctl daemon-reload; systemctl unmask -q coturn; systemctl enable -q coturn; systemctl restart coturn          # not before its settings are ours
elif grep -qs '^# made by deploy/setup.sh for Arti Berg Chat' $R1; then systemctl disable -q --now coturn || true; rm -f $R1 $R2 $R3 $E/relay-word; rmdir ${R2%/*} 2>/dev/null || true; systemctl daemon-reload; ufw delete allow 3478 >/dev/null 2>&1 || true; fi
printf 'ARGS=serve-cards.mjs 8111 /var/lib/artichat-cards/data.db --url https://%s\nARTICHAT_PROXIED=1\nARTICHAT_ONLY=%s\nARTICHAT_MAIL=/opt/artichat/now/deploy/server/mail-code\nMAIL_FROM=%s\n' "$CARDS_NAME" "$only" "$MAIL_FROM" > $E/cards.env
printf 'defaults\ntls on\nauth on\nsyslog off\naccount default\nhost %s\nport %s\nuser %s\nfrom %s\n' "$SMTP_HOST" "$SMTP_PORT" "$SMTP_USER" "$MAIL_FROM" > $E/msmtprc; [ "$SMTP_PORT" = 465 ] && echo 'tls_starttls off' >> $E/msmtprc; [ ! -f $E/mail-password ] || chmod 600 $E/mail-password
# does the mailbox let us in? Asked now, and not when the first person waits for a code. No mail is sent; the password goes to curl in no argument that others could see.
if [ -n "$CARDS_NAME" ]; then u="smtp://$SMTP_HOST:$SMTP_PORT"; [ "$SMTP_PORT" != 465 ] || u="smtps://$SMTP_HOST"; q() { printf '%s' "$1" | sed 's/[\\"]/\\&/g'; }; x=0; printf 'user = "%s:%s"\n' "$(q "$SMTP_USER")" "$(q "$(head -n 1 $E/mail-password | tr -d '\r')")" | curl -sS -m 25 --ssl-reqd -X NOOP -K - "$u" >/dev/null 2>/tmp/artichat-mail.$$ || x=$?; why=$(tail -n 1 /tmp/artichat-mail.$$); rm -f /tmp/artichat-mail.$$
  case $x in 0) say 'the mailbox lets us in';; 67) die "the mailbox $SMTP_USER at $SMTP_HOST does not take the password in $E/mail-password";; *) echo "!! the mailbox could not be tried ($why): codes may not come. Going on." >&2;; esac; fi
L=/etc/systemd/system/artichat@.service.d; mkdir -p $L; if [ "$(awk '/^MemTotal/ { print int($2 / 1024) }' /proc/meminfo)" -lt 1500 ]; then printf '[Service]\nMemoryMax=65%%\n' > $L/small.conf; else rm -f $L/small.conf; fi          # a small machine keeps something for itself
mkdir -p /etc/systemd/system/artichat@cards.service.d /etc/systemd/system/nginx.service.d; printf '[Service]\nLoadCredential=mail-password:/etc/artichat/mail-password\n' > /etc/systemd/system/artichat@cards.service.d/mail.conf; printf '[Service]\nRestart=on-failure\nRestartSec=5\n' > /etc/systemd/system/nginx.service.d/restart.conf
printf '[Unit]\nDescription=Arti Berg Chat: after the updates of the night\n[Service]\nType=oneshot\nExecStart=/bin/sh /opt/artichat/now/deploy/server/night.sh\n' > /etc/systemd/system/artichat-night.service; printf '[Unit]\nDescription=Arti Berg Chat: after the updates of the night\n[Timer]\nOnCalendar=*-*-* %s\nPersistent=true\n[Install]\nWantedBy=timers.target\n' "$RESTART_AT" > /etc/systemd/system/artichat-night.timer
R=(); [ -z "$HOME_NAME" ] || R+=(home:8110); [ -z "$CARDS_NAME" ] || R+=(cards:8111)
# the units and artichat-update come with the version they belong to, also when the one before is put back
up() { ln -sfn "$1" $O/now; cp "$1"/deploy/server/artichat@.service "$1"/deploy/server/artichat-backup@.service "$1"/deploy/server/artichat-backup@.timer /etc/systemd/system/; for c in artichat-update artichat-data artichat-remove; do [ ! -f "$1/deploy/server/$c" ] || install -m 755 "$1/deploy/server/$c" /usr/local/sbin/$c; done; printf '#!/bin/sh\n# after a change in /etc/artichat/site.conf: the set-up once more, of the version in use\nexec /opt/artichat/now/deploy/setup.sh\n' > /usr/local/sbin/artichat-setup; chmod 755 /usr/local/sbin/artichat-setup; systemctl daemon-reload; local r i ok=0; for r in "${R[@]}"; do systemctl enable -q "artichat@${r%:*}" "artichat-backup@${r%:*}.timer"; systemctl restart "artichat@${r%:*}"; systemctl start "artichat-backup@${r%:*}.timer"; for i in $(seq 40); do curl -sf --noproxy '*' -m 3 --data-raw '@A' "http://127.0.0.1:${r#*:}/v2/info" >/dev/null && break; sleep 0.5; [ "$i" -lt 40 ] || ok=1; done; done; return $ok; }
up "$T" || { [ -n "$was" ] && [ "$was" != "$T" ] && up "$was" && rm -rf "$T" && die "version $V does not answer: the one before is back. Look: journalctl -u 'artichat@*'"; die "it does not answer. Look: journalctl -u 'artichat@*'"; }
for r in home cards; do case " ${R[*]:-} " in *" $r:"*) ;; *) systemctl disable -q --now "artichat@$r" "artichat-backup@$r.timer" 2>/dev/null || true;; esac; done; systemctl enable -q --now artichat-night.timer

say 'the certificate, and nginx in front'
mapfile -t NAMES < <(printf '%s\n' $HOME_NAME $PAGE_NAME $CARDS_NAME | sort -u); C=/etc/letsencrypt/live/artichat; ACME=/var/www/acme; mkdir -p $ACME
mkdir -p -m 755 /run/sshd; for p in 22 $(sshd -T 2>/dev/null | awk '$1 == "port" { print $2 }'); do ufw allow "$p/tcp" >/dev/null; done; ufw allow 80,443/tcp >/dev/null; [ -z "$CALLS" ] || ufw allow 3478 >/dev/null; ufw --force enable >/dev/null          # SSH where it listens, not only on 22: or the owner is shut out
N=/etc/nginx/sites-available/artichat; H2='listen 443 ssl; listen [::]:443 ssl; http2 on;' H1=; dpkg --compare-versions "$(nginx -v 2>&1 | grep -o '[0-9][0-9.]*' | head -n 1)" ge 1.25.1 || { H2='listen 443 ssl http2; listen [::]:443 ssl http2;' H1=' http2'; }          # Ubuntu 24.04 has 1.24
# tried before it is trusted: if nginx does not take it, what was there before is put back, or nginx would not start again after the next restart
put() { [ ! -f $N ] || cp $N $N.old; mv $N.new $N; ln -sfn ../sites-available/artichat /etc/nginx/sites-enabled/artichat; rm -f /etc/nginx/sites-enabled/default; nginx -t -q || { mv $N $N.bad; if [ -f $N.old ]; then mv $N.old $N; else rm -f /etc/nginx/sites-enabled/artichat; fi; die "nginx does not take its settings ($N.bad)"; }; rm -f $N.old $N.bad; systemctl enable -q nginx; systemctl reload-or-restart nginx; }
plain() { printf 'server { listen 80 default_server; listen [::]:80 default_server; server_tokens off; access_log off; error_log /var/log/nginx/error.log emerg;\n  location /.well-known/acme-challenge/ { root %s; }\n' $ACME; printf '  location / { return 444; }\n}\n'; for n in "${NAMES[@]}"; do printf 'server { listen 80; listen [::]:80; server_name %s; server_tokens off; access_log off; error_log /var/log/nginx/error.log emerg;\n  location /.well-known/acme-challenge/ { root %s; }\n  location / { return 301 https://%s$request_uri; }\n}\n' "$n" $ACME "$n"; done; }
if [ "$CERT" = self ]; then C=$E/self; mkdir -p $C; ( [ -f $C/fullchain.pem ] && for n in "${NAMES[@]}"; do openssl x509 -in $C/fullchain.pem -noout -checkhost "$n" | grep -q 'does match' || exit 1; done ) || openssl req -x509 -newkey rsa:2048 -nodes -days 90 -keyout $C/privkey.pem -out $C/fullchain.pem -subj "/CN=${NAMES[0]}" -addext "subjectAltName=$(printf 'DNS:%s,' "${NAMES[@]}" | sed 's/,$//')" 2>/dev/null          # only for a trial
else
  have=$(openssl x509 -in $C/fullchain.pem -noout -ext subjectAltName 2>/dev/null || true); need=; for n in "${NAMES[@]}"; do [[ $have == *"DNS:$n"* ]] || need=1; done
  if [ -n "$need" ]; then plain > $N.new; put; certbot certonly -n -q --agree-tos --register-unsafely-without-email --webroot -w $ACME --cert-name artichat --renew-with-new-domains $(printf -- '-d %s ' "${NAMES[@]}") || die "no certificate. Do the names ${NAMES[*]} point to this machine, and are ports 80 and 443 open?"; fi
  mkdir -p /etc/letsencrypt/renewal-hooks/deploy; printf '#!/bin/sh\nsystemctl reload nginx\n' > /etc/letsencrypt/renewal-hooks/deploy/artichat; chmod +x /etc/letsencrypt/renewal-hooks/deploy/artichat
fi
M=/var/www/artichat-moved; rm -rf $M; [ -z "$PAGE_MOVED_TO" ] || { mkdir -p $M; node --no-warnings $O/now/deploy/moved.mjs "$PAGE_MOVED_TO" > $M/chat.html; }
{ printf '# made by deploy/setup.sh from /etc/artichat/site.conf. No access log: it would hold who talks when.\n# One address cannot take all the connections (a request that waits holds one for 25 seconds), nor ask without end. A household or an office shares an address, so there is room.\nlimit_conn_zone $binary_remote_addr zone=chatconn:10m; limit_req_zone $binary_remote_addr zone=chatreq:10m rate=40r/s; limit_conn_status 429; limit_req_status 429;\n'; plain
  printf 'server { listen 443 ssl%s default_server; listen [::]:443 ssl%s default_server; ssl_certificate %s/fullchain.pem; ssl_certificate_key %s/privkey.pem; server_tokens off; access_log off; return 444; }\n' "$H1" "$H1" $C $C
  for n in "${NAMES[@]}"; do
    printf 'server {\n  %s server_name %s; server_tokens off; access_log off; error_log /var/log/nginx/error.log emerg;\n  ssl_certificate %s/fullchain.pem; ssl_certificate_key %s/privkey.pem; ssl_protocols TLSv1.2 TLSv1.3;\n  add_header Strict-Transport-Security "max-age=31536000" always; gzip on; limit_conn chatconn 80; limit_req zone=chatreq burst=400 nodelay;\n' "$H2" "$n" $C $C
    printf '  client_max_body_size 1600k; proxy_http_version 1.1; proxy_set_header Connection ""; proxy_set_header X-Forwarded-For $remote_addr; proxy_read_timeout 75s;\n'
    [ "$n" != "$HOME_NAME" ] || printf '  location ~ "^/v[0-9]+/[a-z]+$" { proxy_pass http://127.0.0.1:8110; }\n'; [ "$n" != "$CARDS_NAME" ] || printf '  location ~ "^/v[0-9]+/[a-z]+$" { proxy_pass http://127.0.0.1:8111; }\n'
    [ "$n" != "$PAGE_NAME" ] || printf '  root %s/now/build/site; include %s/now/build/site.conf;\n  location = / { return 302 https://%s/chat.html; }\n' $O $O "$n"
    [ -z "$PAGE_MOVED_TO" ] || [ "$n" != "$HOME_NAME" ] || printf '  root %s;\n  location = /chat.html { default_type "text/html; charset=utf-8"; types { } add_header cache-control "no-cache"; add_header x-content-type-options "nosniff"; add_header x-frame-options "DENY"; }\n  location = / { return 302 https://%s/chat.html; }\n' $M "$n"
    printf '  location / { return 404; }\n}\n'
  done; } > $N.new; put

ls -dt $O/v-* | tail -n +4 | while read -r d; do [ "$d" = "$(readlink $O/now)" ] || rm -rf "$d"; done          # this one and two before it stay
bad=0; ask() { local k=() c; [ "$CERT" != self ] || k=(-k); c=$(curl -s -m 10 --noproxy '*' "${k[@]}" --resolve "$1:443:127.0.0.1" -o /dev/null -w '%{http_code}' "${@:3}" "https://$1/$2" || true); say "https://$1/$2 answers $c"; [ "$c" = 200 ] || bad=1; }
sleep 1; [ -z "$HOME_NAME" ] || ask "$HOME_NAME" v2/info --data-raw '@A'; [ -z "$CARDS_NAME" ] || ask "$CARDS_NAME" v2/info --data-raw '@A'; [ -z "$PAGE_NAME" ] || { ask "$PAGE_NAME" chat.html; ask "$PAGE_NAME" sw.js; }; [ -z "$PAGE_MOVED_TO" ] || ask "$HOME_NAME" chat.html
[ -z "$CALLS" ] || { if systemctl is-active -q coturn && (exec 3<>"/dev/tcp/$IP/3478") 2>/dev/null; then say 'the relay for calls answers'; else say 'the relay for calls does not answer: journalctl -u coturn, and nft -c -f /etc/artichat/relay.nft'; bad=1; fi; }
[ $bad = 0 ] || die 'not all of it answers. Look: nginx -t, systemctl status nginx, journalctl -u nginx'
[ -z "$PAGE_NAME" ] || say "the page: sha256 $(sha256sum $O/now/build/site/chat.html | cut -c1-64)"; say 'done'
