#!/bin/bash
# Build the standalone, unmodified GPL client from a pinned, vendored source tree.
set -euo pipefail
rev=515c9365b86dda204e0759e870f2ba6690e043f4
repo=https://github.com/Psiphon-Labs/psiphon-tunnel-core
src=$(mktemp -d)
trap 'rm -rf -- "$src"' EXIT
out=$PWD
git -C "$src" init -q
git -C "$src" fetch --no-tags --depth=1 "$repo.git" "$rev"
git -C "$src" checkout --detach FETCH_HEAD
cd "$src"
[[ $(git rev-parse HEAD) == "$rev" ]]
git archive --prefix=psiphon-tunnel-core/ --format=tar.gz -o "$out/psiphon-core-source.tar.gz" "$rev"
cp LICENSE "$out/CORE-LICENSE"
info=github.com/Psiphon-Labs/psiphon-tunnel-core/psiphon/common/buildinfo
flags="-s -w -X $info.buildRev=$rev -X $info.buildRepo=$repo -X $info.goVersion=$(go env GOVERSION) -X $info.buildDate=$(git show -s --format=%cI HEAD)"
CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -mod=vendor -trimpath -ldflags="$flags" -o "$out/core-arm64" ./ConsoleClient
cd "$out"
sha256sum core-arm64 > core-arm64.sha256
