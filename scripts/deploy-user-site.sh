#!/usr/bin/env bash
# Build the static site and publish it to the short-link repo:
# https://muntazarai.github.io/  (repo: MuntazarAI/MuntazarAI.github.io)
# Run this after any frontend/data change you want live on the short link.
set -euo pipefail

cd "$(dirname "$0")/.."

backend/.venv/bin/python pipeline/export/static_site.py
VITE_STATIC_DATA=1 VITE_API_BASE_URL=/ npm --prefix frontend run build -- --base=/

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cp -r frontend/dist/. "$TMP/"

cd "$TMP"
git init -q -b main
git add -A
git -c user.name='MuntazarAI' -c user.email='MuntazarAI@users.noreply.github.com' commit -qm 'Update VyukAnimeTube site'
git remote add origin https://github.com/MuntazarAI/MuntazarAI.github.io.git
git push origin main

echo "Live: https://muntazarai.github.io/"
