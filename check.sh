#!/usr/bin/env bash
# The mod's one check: manifest, hooks and types (any warning fails), then the tests.
# Set CLAUDE to the claude binary where it isn't on PATH (the desktop app bundles its own).
set -euo pipefail
cd "$(dirname "$0")"
claude="${CLAUDE:-claude}"
"$claude" plugin validate --strict .
"$claude" plugin test .
