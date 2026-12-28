#!/bin/bash
set -euo pipefail
export CGO_ENABLED=0
bash deploy/build-arm-core.sh
for arch in amd64 arm64; do
  extras=()
  if [[ $arch == arm64 ]]; then extras=(core-arm64 core-arm64.sha256 CORE-LICENSE deploy/build-arm-core.sh); fi
  GOARCH=$arch go build -trimpath -ldflags="-s -w" -o manager .
  tar czf dvx-psiphon-linux-$arch.tar.gz manager install.sh uninstall.sh deploy/{setup.py,core.sh,control,*.service,psiphon-manager,dvx-psiphon} README.md LICENSE SECURITY.md openapi.json "${extras[@]}"
done
sha256sum dvx-psiphon-linux-*.tar.gz psiphon-core-source.tar.gz >SHA256SUMS
