#!/bin/bash
set -eu
if [[ ! -e /opt/psiphon-manager/setup.py ]]; then
  echo "DVX Psiphon is not installed."
  exit 0
fi
exec python3 /opt/psiphon-manager/setup.py uninstall
