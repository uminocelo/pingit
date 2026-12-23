#!/usr/bin/env bash
# Check an already built image using only synthetic data.
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
image=${1:?Image reference required}
platform=${2:-}
set --
if [[ -n "$platform" ]]; then
  set -- --platform "$platform"
  actual=$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$image")
  [[ "$actual" == "$platform" ]]
fi
volume=""
container=""
cleanup() {
  if [[ -n "$container" ]]; then docker rm -f "$container" >/dev/null || true; fi
  if [[ -n "$volume" ]]; then docker volume rm "$volume" >/dev/null || true; fi
}
trap cleanup EXIT

volume=$(docker volume create)
docker run --rm -i --pull never "$@" --network none -v "$volume:/data" "$image" \
  node --input-type=module - < "$scripts/restore-check.mjs"
container=$(docker run -d --pull never "$@" --network none -v "$volume:/data" "$image")
docker exec -i "$container" node --input-type=module - < "$scripts/image-check.mjs" || {
  docker logs --tail 30 "$container" >&2 || true
  exit 1
}
echo "Packaged image checks passed: $image"
