#!/bin/bash
set -euo pipefail
umask 077
[[ $EUID == 0 ]] || {
  echo "Run in a root shell"
  exit 1
}
. /etc/os-release
case "$ID:$VERSION_ID" in ubuntu:22.04 | ubuntu:24.04 | debian:12) ;; *)
  echo "Unsupported OS"
  exit 1
  ;;
esac
arch=$(dpkg --print-architecture)
[[ $arch == amd64 || $arch == arm64 ]]
cfg=/etc/psiphon-manager
public_v4() {
  local a b c d
  [[ $1 =~ ^([1-9][0-9]{0,2}\.)((0|[1-9][0-9]{0,2})\.){2}(0|[1-9][0-9]{0,2})$ ]] || return 1
  IFS=. read -r a b c d <<<"$1"
  ((a < 224 && b < 256 && c < 256 && d < 256 && \
  a != 10 && a != 127 && !(a == 172 && b >= 16 && b <= 31) && !(\
  a == 192 && b == 168) && !(a == 169 && b == 254) && !(\
  a == 100 && b >= 64 && b < 128)))
}
detect_ip() {
  local candidate endpoint
  candidate=$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<NF;i++) if($i=="src") print $(i+1)}') || candidate=
  if public_v4 "$candidate"; then
    echo "$candidate"
    return
  fi
  for endpoint in https://api.ipify.org https://ipv4.icanhazip.com; do
    candidate=$(curl -q -4fs --max-time 4 --max-filesize 64 "$endpoint") || continue
    if public_v4 "$candidate"; then
      echo "$candidate"
      return
    fi
  done
  return 1
}
show_address() {
  local port=${LISTEN##*:} server
  if [[ -n ${TLS_CERT:-} ]]; then
    echo "Panel: https://$DOMAIN:$port"
    if [[ $TLS_CERT == "$cfg"/ip-*.crt ]]; then
      echo "Self-signed certificate. Verify this fingerprint before signing in:"
      openssl x509 -in "$TLS_CERT" -noout -fingerprint -sha256 -enddate
    fi
  else
    server=$(detect_ip) || server=YOUR_SERVER_IP
    if [[ ${ALLOW_PUBLIC_HTTP:-0} == 1 && $LISTEN == 0.0.0.0:* ]]; then
      echo "Panel: http://$server:$port (unencrypted)"
      return
    fi
    echo "Server IPv4: $server"
    echo "Panel (local only): http://$LISTEN"
    echo "SSH from your computer: ssh -N -L $port:$LISTEN root@$server"
    echo "Direct HTTPS: dvx-psiphon public-ip | Unencrypted HTTP: dvx-psiphon public-http"
  fi
}
restart_panel() {
  # An explicit transport change may follow several maintenance restarts.
  systemctl reset-failed psiphon-manager || return 1
  systemctl restart psiphon-manager
}
enable_ip() {
  local server port=${LISTEN##*:} answer work cert key
  if [[ -n ${TLS_CERT:-} && $TLS_CERT != "$cfg"/ip-*.crt ]]; then
    echo "Existing domain certificate preserved."
    show_address
    return 1
  fi
  server=$(detect_ip) || {
    echo "No public IPv4 detected. Existing settings preserved."
    return 1
  }
  echo "Detected https://$server:$port (check inbound NAT and firewall rules)."
  echo "This enables HTTPS on all IPv4 interfaces with a self-signed certificate."
  echo "Limit TCP $port to your administrator IP before continuing."
  read -rp "Type YES to enable public HTTPS: " answer
  [[ $answer == YES ]] || {
    echo "No changes made."
    return 0
  }
  work=$(mktemp -d "$cfg/.ip-XXXXXXXX")
  cert="$cfg/ip-${work##*-}.crt"
  key="${cert%.crt}.key"
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 365 \
    -subj "/CN=$server" -addext "subjectAltName=IP:$server" -keyout "$work/key" -out "$work/cert"
  install -m640 -g psimgr "$work/key" "$key"
  install -m640 -g psimgr "$work/cert" "$cert"
  cp -p "$cfg/env" "$work/previous"
  sed -E '/^(LISTEN|DOMAIN|TLS_CERT|TLS_KEY|ALLOW_PUBLIC_HTTP)=/d' "$cfg/env" >"$work/env"
  printf 'LISTEN=0.0.0.0:%s\nDOMAIN=%s\nTLS_CERT=%s\nTLS_KEY=%s\n' "$port" "$server" "$cert" "$key" >>"$work/env"
  mv "$work/env" "$cfg/env"
  if restart_panel && curl -q --noproxy '*' -fs --retry 5 --retry-connrefused --retry-delay 1 --max-time 5 \
    --cacert "$cert" --connect-to "$server:$port:127.0.0.1:$port" "https://$server:$port/" -o /dev/null; then
    if [[ ${TLS_CERT:-} == "$cfg"/ip-*.crt ]]; then rm -f -- "$TLS_CERT" "${TLS_CERT%.crt}.key"; fi
    rm -rf -- "$work"
    . "$cfg/env"
    show_address
  else
    mv "$work/previous" "$cfg/env"
    rm -rf -- "$work" "$cert" "$key"
    restart_panel
    echo "HTTPS check failed. Previous settings restored."
    return 1
  fi
}
enable_http() {
  local server port=${LISTEN##*:} answer work
  server=$(detect_ip) || {
    echo "No public IPv4 detected. Existing settings preserved."
    return 1
  }
  echo "WARNING: http://$server:$port exposes passwords, cookies and configuration in plain text."
  echo "Bind all IPv4 interfaces. Restrict TCP $port to trusted clients first."
  read -rp "Type HTTP to confirm unencrypted access: " answer
  [[ $answer == HTTP ]] || {
    echo "No changes made."
    return 0
  }
  work=$(mktemp -d "$cfg/.http-XXXXXXXX")
  cp -p "$cfg/env" "$work/previous"
  sed -E '/^(LISTEN|DOMAIN|TLS_CERT|TLS_KEY|ALLOW_PUBLIC_HTTP)=/d' "$cfg/env" >"$work/env"
  printf 'LISTEN=0.0.0.0:%s\nALLOW_PUBLIC_HTTP=1\n' "$port" >>"$work/env"
  mv "$work/env" "$cfg/env"
  if restart_panel && curl -q --noproxy '*' -fs --retry 5 --retry-connrefused --retry-delay 1 --max-time 5 \
    "http://127.0.0.1:$port/" -o /dev/null; then
    rm -rf -- "$work"
    echo "Panel: http://$server:$port (unencrypted)"
  else
    mv "$work/previous" "$cfg/env"
    rmdir "$work"
    restart_panel
    echo "HTTP check failed. Previous settings restored."
    return 1
  fi
}
if [[ ${1:-} == --public-ip || ${1:-} == --address || ${1:-} == --switch-http ]]; then
  . "$cfg/env"
  case $1 in
  --address) show_address ;;
  --switch-http) enable_http ;;
  --public-ip) enable_ip ;;
  esac
  exit
fi
export DEBIAN_FRONTEND=noninteractive
if ! dpkg-query -W -f='${Status}\n' ca-certificates curl sudo iproute2 tar openssl python3 | awk '/^install ok installed$/{n++} END{exit n!=7}'; then
  apt-get update -qq
  apt-get install -y ca-certificates curl sudo iproute2 tar openssl python3
fi
echo "[1/4] Checking DVX Psiphon release"
mkdir -p /opt
tmp=$(mktemp -d /opt/.dvx-install.XXXXXXXX)
trap 'rm -rf -- "$tmp"' EXIT
if [[ -n ${PM_LOCAL:-} ]]; then
  cp -a "$PM_LOCAL/." "$tmp/"
  cd "$tmp"
else
  cd "$tmp"
  base=https://github.com/DIGITALVORTEX-TEAM/DVX-Psiphon/releases/latest/download
  file=dvx-psiphon-linux-$arch.tar.gz
  for f in "$file" SHA256SUMS; do curl -q --proto '=https' -fsSL --retry 3 "$base/$f" -o "$f"; done
  awk -v file="$file" '$2==file {print}' SHA256SUMS | sha256sum -c -
  tar xzf "$file"
fi
for f in manager install.sh uninstall.sh deploy/{setup.py,core.sh,control,psiphon-manager,dvx-psiphon,psiphon-manager.service,psiphon-region@.service}; do
  [[ -s $f && ! -L $f ]] || {
    echo "Missing release file: $f"
    exit 1
  }
done
chmod 755 manager
if [[ $arch == arm64 && -x /opt/psiphon-manager/core && -z ${CORE_URL:-} ]]; then cp /opt/psiphon-manager/core core; else bash deploy/core.sh; fi
python3 -u deploy/setup.py install
. "$cfg/env"
show_address
