#!/usr/bin/env bash
set -euo pipefail
version=${1:?version}
image=${2:?image}
base=${3:?base}
mkdir -p bin
stage=$(mktemp -d bin/.multi.XXXXXXXX)
trap 'rm -r "$stage"' EXIT
for arch in amd64 arm64; do
  export KC_TARGET_ARCH=$arch
  bash scripts/build/build-binary.sh "$version"
  node scripts/build/assemble.mjs "$version" --standalone
  cp scripts/build/release.pub bin/.seed/
  mv bin/.seed "$stage/$arch"
done
mkdir -p "$stage/bin/.seed"
mv "$stage/amd64" "$stage/arm64" "$stage/bin/.seed/"
cp Dockerfile .dockerignore "$stage/"
docker buildx build --platform linux/amd64,linux/arm64 --load --provenance=false \
  --build-arg BASE_IMAGE="$base" -t "$image:$version" "$stage"
