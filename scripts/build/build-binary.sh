#!/usr/bin/env bash
# Build the Linux API executable for the Docker image.
# 为 Docker 镜像构建 Linux API 二进制文件。
set -euo pipefail

VERSION="${1:-}"
if [[ ! "${VERSION}" =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-rc\.[1-9][0-9]*)?$ ]]; then
  echo "invalid image version: ${VERSION}" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
cd "${REPO_ROOT}"

EDITION="$(node scripts/build/edition.mjs)"
LICENSE_FLAGS="$(node scripts/build/license-flags.mjs)"
mkdir -p bin
COMMIT="$(git rev-parse HEAD)"
COMMIT="${COMMIT:0:7}"
BUILD_DATE="$(git log -1 --format=%cI)"
arch="${KC_TARGET_ARCH:-amd64}"
case "$arch" in
  amd64|arm64) ;;
  *) echo "Unsupported target architecture: $arch" >&2; exit 1 ;;
esac
CGO_ENABLED=0 GOOS=linux GOARCH="$arch" go build -trimpath -buildvcs=false \
  -ldflags="-s -w -X github.com/HappyLadySauceM/inkyla/pkg/version.Edition=${EDITION} -X github.com/HappyLadySauceM/inkyla/pkg/version.Version=${VERSION} -X github.com/HappyLadySauceM/inkyla/pkg/version.Commit=${COMMIT} -X github.com/HappyLadySauceM/inkyla/pkg/version.BuildDate=${BUILD_DATE} ${LICENSE_FLAGS}" \
  -o bin/inkyla ./cmd
cp bin/inkyla bin/knowledge-core
