#!/bin/bash
# Runs the live guide's AI tests. The key is typed here, hidden: it is not shown, saved or sent anywhere but to Google.
cd "$(dirname "$0")/../.." || exit 1
node --experimental-strip-types -e 0 2>/dev/null || PATH="$(ls -d "$HOME"/.local/node-*/bin 2>/dev/null | tail -1):$PATH"
[ -n "$GEMINI_API_KEY" ] || { read -rsp 'Paste your Gemini key and press Enter (it stays hidden): ' GEMINI_API_KEY; echo; }
export GEMINI_API_KEY
exec node --no-warnings --experimental-strip-types test/guide/run.mjs "$@"
