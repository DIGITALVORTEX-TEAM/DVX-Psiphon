#!/bin/bash
set -euo pipefail
export CGO_ENABLED=0
for arch in amd64 arm64; do
  GOARCH=$arch go build -trimpath -ldflags="-s -w" -o manager .
  tar czf dvx-psiphon-linux-$arch.tar.gz manager install.sh uninstall.sh deploy/{setup.py,core.sh,control,*.service,psiphon-manager,dvx-psiphon} README.md LICENSE SECURITY.md openapi.json
done
sha256sum dvx-psiphon-linux-*.tar.gz >SHA256SUMS
