#!/usr/bin/env bash
# Puts a version's installers on Cloudflare (R2 bucket lemai-downloads), served at https://lemai-app.pages.dev/releases/
# by functions/releases, and makes it the latest: releases/latest.json, in the shape of a GitHub release, is what the
# app checks for updates (src/main.ts). Usage: publish-downloads.sh v1.2.3 <folder with the installers>.
# Needs CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID and wrangler (npm ci --prefix .github/wrangler).
# shortcut: old versions are never deleted (about 0.7 GB each, 10 GB free); delete old releases/v* folders in R2 when near.
set -euo pipefail
TAG="$1"; DIR="$2"
case "$TAG" in v[0-9]*.[0-9]*.[0-9]*) ;; *) echo "::error::Bad tag: $TAG"; exit 1 ;; esac
base="https://lemai-app.pages.dev/releases/$TAG"
put() { "$(dirname "$0")/wrangler/node_modules/.bin/wrangler" r2 object put "lemai-downloads/$1" --file "$2" --remote ${3:+--content-type "$3"}; }
assets='[]'
for f in "$DIR"/*; do
  n=$(basename "$f" | tr ' ' '.') # GitHub's names: "MouseGuide Setup 1.2.3.exe" is MouseGuide.Setup.1.2.3.exe
  case "$n" in MouseGuide-Windows.exe|MouseGuide-Mac.dmg) continue ;; esac # the fixed names point at the latest (latest.json)
  put "releases/$TAG/$n" "$f"
  assets=$(jq -c --arg n "$n" --arg u "$base/$n" --arg d "sha256:$(sha256sum "$f" | cut -d' ' -f1)" '. + [{name: $n, browser_download_url: $u, digest: $d}]' <<<"$assets")
done
win=$(jq -r '[.[].name | select(test("^MouseGuide\\.Setup\\.[0-9.]+\\.exe$"))][0] // empty' <<<"$assets")
mac=$(jq -r '[.[].name | select(test("-universal\\.dmg$"))][0] // empty' <<<"$assets")
[ -n "$win" ] && [ -n "$mac" ] || { echo "::error::Missing the Windows or Mac installer"; exit 1; }
jq -n --arg t "$TAG" --argjson a "$assets" --arg w "$win" --arg m "$mac" \
  '{tag_name: $t, html_url: "https://lemai-app.pages.dev/download/", assets: $a, latest: {"MouseGuide-Windows.exe": $w, "MouseGuide-Mac.dmg": $m}}' > "$RUNNER_TEMP/latest.json"
put releases/latest.json "$RUNNER_TEMP/latest.json" application/json
echo "Published $TAG: https://lemai-app.pages.dev/releases/latest.json"
