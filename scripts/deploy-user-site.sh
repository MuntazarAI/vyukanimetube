#!/usr/bin/env bash
# Build the static site and publish it to the short-link repo:
# https://muntazarai.github.io/  (repo: MuntazarAI/MuntazarAI.github.io)
# Run this after any frontend/data change you want live on the short link.
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$(pwd)"

backend/.venv/bin/python pipeline/export/static_site.py
VITE_STATIC_DATA=1 VITE_API_BASE_URL=/ npm --prefix frontend run build -- --base=/

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
REPO_URL="https://github.com/MuntazarAI/MuntazarAI.github.io.git"

# Clone the existing short-link repo so pushes are fast-forward updates.
if git clone -q "$REPO_URL" "$TMP/site" 2>/dev/null; then
  cd "$TMP/site"
else
  mkdir -p "$TMP/site"
  cd "$TMP/site"
  git init -q -b main
  git remote add origin "$REPO_URL"
fi

# Replace the published files with the fresh build (keep .git).
find . -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -r "$ROOT/frontend/dist/." .
git add -A
git -c user.name='MuntazarAI' -c user.email='MuntazarAI@users.noreply.github.com' commit -qm 'Update VyukAnimeTube site' --allow-empty
git push origin main

# The static build above overwrites frontend/dist, which the laptop preview
# service also serves. Restart it so the preview rebuilds with login enabled.
systemctl --user restart vyuk-frontend >/dev/null 2>&1 || true

echo "Live: https://muntazarai.github.io/"
