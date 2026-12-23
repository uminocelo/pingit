#!/usr/bin/env bash
# Validate each platform manifest before assigning the release tag.
set -euo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
candidate=${1:?Candidate digest reference required}
target=${2:?Release tag required}
repository=${candidate%@*}
digest=${candidate##*@}
[[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]]
manifest=$(docker buildx imagetools inspect --raw "$candidate")
for platform in linux/amd64 linux/arm64; do
  child=$(jq -er --arg architecture "${platform#*/}" '
    [.manifests[] | select(.platform.os == "linux" and .platform.architecture == $architecture)]
    | if length == 1 then .[0].digest else error("Expected exactly one platform manifest") end
  ' <<<"$manifest")
  [[ "$child" =~ ^sha256:[0-9a-f]{64}$ ]]
  image="$repository@$child"
  docker pull --platform "$platform" "$image"
  bash "$scripts/check-image.sh" "$image" "$platform"
done
# A single source index is copied without rebuilding its images.
docker buildx imagetools create --tag "$target" "$candidate"
actual=$(docker buildx imagetools inspect --format '{{.Manifest.Digest}}' "$target")
[[ "$actual" == "$digest" ]]
docker buildx imagetools inspect "$target"
