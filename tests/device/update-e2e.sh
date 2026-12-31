#!/usr/bin/env bash
# See local-emulator.md. RESULT gets the cases as JSON.
set -euo pipefail
cd "$(dirname "$0")/../.."
exec node tests/device/update-e2e.mjs
