#!/bin/bash
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ! -e /opt/psiphon-manager ]] || exit 1
tmp=$(mktemp -d)
tar xzf dvx-psiphon-linux-amd64.tar.gz -C "$tmp"
sudo env PM_DEFAULTS=1 PM_LOCAL="$tmp" bash install.sh > "$tmp/setup.log"
curl -fsS http://127.0.0.1:8443/ | grep -q 'Psiphon Manager'
sudo dvx-psiphon list-regions
sudo dvx-psiphon doctor
sudo dvx-psiphon help
printf '1\n\n0\n' | sudo dvx-psiphon
sudo dvx-psiphon logs --once
sudo dvx-psiphon port 18443
curl -fsS http://127.0.0.1:18443/ -o /dev/null
sudo dvx-psiphon port 8443
sudo dvx-psiphon export
sudo dvx-psiphon berlin status
echo YES | sudo dvx-psiphon repair
sudo install -m755 deploy/fixture.py /opt/psiphon-manager/core
python3 deploy/lifecycle.py "$tmp/setup.log"
sudo -u psimgr sudo -n /opt/psiphon-manager/control stop NL
if sudo -u psimgr sudo -n /opt/psiphon-manager/control stop invalid; then exit 1;fi
(cd "$tmp" && sudo psiphon-manager backup)
echo RESTORE | sudo psiphon-manager restore "$tmp"/psiphon-manager-20*.tar.gz
sudo psiphon-manager restart
sudo psiphon-manager address | grep 'local only'
# A deterministic route response keeps the test independent of external IP services.
mkdir "$tmp/route"
printf '%s\n' '#!/bin/sh' 'echo "1.1.1.1 dev eth0 src 203.0.113.9"' > "$tmp/route/ip"
chmod 755 "$tmp/route/ip"
echo YES | sudo env PATH="$tmp/route:$PATH" psiphon-manager public-ip > "$tmp/address"
grep 'https://203.0.113.9:8443' "$tmp/address"
sudo psiphon-manager address | grep -i fingerprint
sudo bash -c '. /etc/psiphon-manager/env; curl -fsS --noproxy "*" --cacert "$TLS_CERT" --connect-to "$DOMAIN:8443:127.0.0.1:8443" "https://$DOMAIN:8443/" -o /dev/null'
echo NO | sudo env PATH="$tmp/route:$PATH" psiphon-manager public-http
sudo psiphon-manager address | grep 'https://'
echo HTTP | sudo env PATH="$tmp/route:$PATH" psiphon-manager public-http
sudo env PATH="$tmp/route:$PATH" psiphon-manager address | grep 'http://203.0.113.9:8443'
sudo grep -qx 'LISTEN=0.0.0.0:8443' /etc/psiphon-manager/env
curl -fsS http://127.0.0.1:8443/ | grep -q 'Psiphon Manager'
echo YES | sudo env PATH="$tmp/route:$PATH" psiphon-manager public-ip
if sudo grep -q ALLOW_PUBLIC_HTTP /etc/psiphon-manager/env; then exit 1; fi
sudo dvx-psiphon local
sudo dvx-psiphon stop
sudo dvx-psiphon start
sudo dvx-psiphon restart
sudo env PM_LOCAL="$tmp" bash install.sh
sudo dvx-psiphon regions | grep NL
sudo dvx-psiphon doctor
echo UNINSTALL | sudo dvx-psiphon uninstall
sudo bash uninstall.sh
for p in /etc/psiphon-manager /opt/psiphon-manager /var/lib/psiphon-manager /usr/local/bin/dvx-psiphon /etc/sudoers.d/psiphon-manager; do sudo test ! -e "$p";done
rm -f "$tmp/setup.log"



