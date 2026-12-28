#!/bin/bash
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true ]]
docker build -t dvx-bookworm - <<'BUILD'
FROM debian:12
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y systemd systemd-sysv sudo python3 ca-certificates curl iproute2 openssl
ENV container=docker
CMD ["/sbin/init"]
BUILD
id=$(docker run --privileged --cgroupns=private --tmpfs /run --tmpfs /run/lock --tmpfs /tmp -d dvx-bookworm)
trap 'docker rm -f "$id"' EXIT
docker exec "$id" mkdir -p /test
docker cp deploy "$id":/test/
docker cp install.sh "$id":/test/
docker cp uninstall.sh "$id":/test/
docker cp dvx-psiphon-linux-amd64.tar.gz "$id":/test/
docker exec -e GITHUB_ACTIONS=true -w /test "$id" bash deploy/smoke.sh
