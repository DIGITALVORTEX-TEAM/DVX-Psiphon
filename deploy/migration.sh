#!/bin/bash
# Only run in an ephemeral CI guest with no existing deployment.
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ! -e /opt/psiphon-manager ]]
tmp=$(mktemp -d)
mkdir "$tmp/old" "$tmp/dvx" "$tmp/bad"
curl -q -fsSL --retry 3 https://github.com/DIGITALVORTEX-TEAM/psiphon-manager/releases/download/v1.0.3/psiphon-manager-linux-amd64.tar.gz -o "$tmp/old.tar.gz"
echo "024f757a2d8565492c991704b6c172172b0fdb2b3b43ee0cc50fdef2883a4203  $tmp/old.tar.gz" | sha256sum -c -
tar xzf "$tmp/old.tar.gz" -C "$tmp/old"
tar xzf dvx-psiphon-linux-amd64.tar.gz -C "$tmp/dvx"
sudo env TMPDIR=/var/tmp PM_DEFAULTS=1 PM_LOCAL="$tmp/old" bash "$tmp/old/install.sh" >"$tmp/setup.log"
sudo install -m755 deploy/fixture.py /opt/psiphon-manager/core
python3 deploy/lifecycle.py "$tmp/setup.log"
sudo sed -i 's/:8443$/:18443/' /etc/psiphon-manager/env
sudo systemctl reset-failed psiphon-manager
sudo systemctl restart psiphon-manager
verify() {
  python3 - "$tmp/setup.log" <<'PY'
import json,pathlib,sys,time,http.cookiejar,urllib.request
p=next(l.split()[1] for l in pathlib.Path(sys.argv[1]).read_text().splitlines() if l.startswith('Password:'))
op=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
url='http://127.0.0.1:18443/api/'
for _ in range(25):
 try:
  op.open(urllib.request.Request(url+'login',json.dumps({'name':'admin','password':p}).encode(),{'Content-Type':'application/json'}))
  break
 except urllib.error.URLError:time.sleep(.4)
assert any(r['Code']=='NL' and r['Port']==21888 for r in json.load(op.open(url+'regions')))
PY
}
verify
cp -a "$tmp/dvx/." "$tmp/bad/"
sed -i 's|^ExecStart=.*|ExecStart=/bin/false|' "$tmp/bad/deploy/psiphon-manager.service"
if sudo env PM_LOCAL="$tmp/bad" bash install.sh; then
  echo "Missing rollback"
  exit 1
fi
verify
sudo test ! -f /usr/local/bin/dvx-psiphon
sudo env PM_LOCAL="$tmp/dvx" bash install.sh
verify
sudo dvx-psiphon doctor
sudo dvx-psiphon reset-password >"$tmp/reset.log"
grep -q '^Password:' "$tmp/reset.log"
echo UNINSTALL | sudo dvx-psiphon uninstall
sudo test ! -e /var/lib/psiphon-manager
echo "Migration and failed startup recovery passed"
