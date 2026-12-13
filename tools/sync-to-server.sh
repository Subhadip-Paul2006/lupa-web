#!/usr/bin/env bash
# Copies the web files into a lupa-server checkout (the server serves them from its jar).
set -euo pipefail
SERVER="${1:?usage: sync-to-server.sh path/to/lupa-server}"
cp "$(dirname "$0")"/../src/* "$SERVER/src/main/resources/dev/lupa/server/web/"
echo "copied to $SERVER"
