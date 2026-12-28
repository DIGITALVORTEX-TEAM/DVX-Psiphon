#!/bin/bash
set -euo pipefail
url=https://raw.githubusercontent.com/Psiphon-Labs/psiphon-tunnel-core-binaries/5ef8dc79dc7cb19b0db998bbe6c595e856f49439/linux/psiphon-tunnel-core-x86_64
sha=1bc1bffba94284562e3387e45be184ccfc9edbd753da6f9d058d4c9c167e3cfb
if [[ -n ${CORE_URL:-} || -n ${CORE_SHA256:-} ]]; then
 url=${CORE_URL:?Supply a compatible Core HTTPS URL}
 sha=${CORE_SHA256:?Supply its SHA256}
elif [[ $(uname -m) == aarch64 || $(uname -m) == arm64 ]]; then
 if [[ ! -s core-arm64 || ! -s core-arm64.sha256 ]]; then
   echo "Missing bundled ARM64 Core. Get the complete DVX ARM64 release (v2.0.1 or later)." >&2
   exit 1
 fi
 sha256sum --strict -c core-arm64.sha256
 install -m755 core-arm64 core
 ./core -version
 exit 0
elif [[ $(uname -m) != x86_64 ]]; then
 echo "Unsupported CPU: $(uname -m)" >&2
 exit 1
fi
[[ $sha =~ ^[a-fA-F0-9]{64}$ ]]
curl --proto '=https' -fsSL --retry 3 "$url" -o core
echo "$sha  core" | sha256sum -c -
chmod 755 core
./core -version
