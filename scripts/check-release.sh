#!/usr/bin/env bash
# Validate committed code, without reading the developer's .env or live volume.
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
repo=${1:-$(git rev-parse --show-toplevel)}
ref=${2:-HEAD}
tmp=$(mktemp -d)
name=pingit-check-$(basename "$tmp" | tr '[:upper:]' '[:lower:]')
image=""
cleanup() {
  if [[ -n "$image" ]]; then docker image rm "$image" >/dev/null || true; fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT

git init -q "$tmp/src"
cd "$tmp/src"
git remote add origin "$repo"
git fetch -q --depth=1 origin "$ref"
git checkout -q --detach FETCH_HEAD
revision=$(git rev-parse HEAD)
git submodule update --init --recursive
pins=$(git submodule status --recursive)
printf '%s\n' "$pins"
if grep -q '^[^ ]' <<<"$pins" || [[ -n "$(git status --porcelain)" ]]; then
  echo "Dirty checkout or unexpected submodule revision" >&2
  exit 1
fi
# Earlier releases kept the shared pinmon code in Pingit itself.
modules="pingo-tamagotchi pingo-skyrunner"
if [[ -d pinmon-core ]]; then modules="$modules pinmon-core"; fi
for game in $modules; do
  [[ "$(git ls-tree HEAD "$game" | cut -d' ' -f1)" == 160000 ]]
  [[ "$(git rev-parse "HEAD:$game")" == "$(git -C "$game" rev-parse HEAD)" ]]
done
echo "Checking $revision on Node 24"
docker run --rm --network none -v "$PWD:/src:ro" -w /src node:24-alpine sh -ec '
  node --test *.test.mjs $(ls *.test.cjs 2>/dev/null) evolution/*.test.mjs
  if [ -d pinmon-core ]; then node --test pinmon-core/*.test.mjs; fi
  node pingo-tamagotchi/test.js
  node pingo-skyrunner/test.js'

docker build --quiet --tag "$name" .
image=$name
bash "$scripts/check-image.sh" "$image"
echo "Release checks passed for $revision"
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  echo "revision=$revision" >> "$GITHUB_OUTPUT"
fi
