#!/usr/bin/env bash
# Build local integration images from tracked files at one immutable commit.
# Does not read .env, start services, commit, push, or include another agent's worktree edits.
set -euo pipefail
if [[ $# != 2 || $1 != local ]]; then
  echo 'Usage: deploy/build-frontends.sh local COMMIT' >&2
  echo 'Local images contain MOCK captcha configuration and must not be released.' >&2
  exit 2
fi
repo_dir="$(cd "$(dirname "$0")/.." && pwd)"
source_revision="$(git -C "$repo_dir" rev-parse --verify "${2}^{commit}")"
image_suffix="local-${source_revision:0:12}"
build_dir="$(mktemp -d "${TMPDIR:-/tmp}/xmarching-ui.XXXXXX")"
trap 'rm -rf "$build_dir"' EXIT
git -C "$repo_dir" archive "$source_revision" | tar -x -C "$build_dir"
echo "Building local UI from $source_revision (tracked snapshot; API on localhost:3000 required)."
docker build --file "$build_dir/deploy/frontend.Dockerfile" --target web \
  --add-host server:host-gateway \
  --build-arg "SOURCE_REVISION=$source_revision" \
  --build-arg API_ORIGIN=http://server:3000 \
  --build-arg SITE_ORIGIN=http://localhost:3001 \
  --build-arg SITE_NOINDEX=true \
  --build-arg NEXT_PUBLIC_CAPTCHA_PROVIDER=mock \
  --tag "xmarching-web:$image_suffix" "$build_dir"
docker build --file "$build_dir/deploy/frontend.Dockerfile" --target admin \
  --add-host server:host-gateway \
  --build-arg "SOURCE_REVISION=$source_revision" \
  --build-arg VITE_WEB_ORIGIN=http://localhost:3001 \
  --build-arg VITE_CAPTCHA_PROVIDER=mock \
  --tag "xmarching-admin:$image_suffix" "$build_dir"
docker build --file "$build_dir/deploy/frontend.Dockerfile" --target learn \
  --add-host server:host-gateway \
  --build-arg "SOURCE_REVISION=$source_revision" \
  --build-arg API_ORIGIN=http://server:3000 \
  --build-arg SITE_ORIGIN=http://localhost:3001 \
  --tag "xmarching-learn:$image_suffix" "$build_dir"
printf 'WEB_IMAGE=xmarching-web:%s\nADMIN_IMAGE=xmarching-admin:%s\nLEARN_IMAGE=xmarching-learn:%s\n' "$image_suffix" "$image_suffix" "$image_suffix"
