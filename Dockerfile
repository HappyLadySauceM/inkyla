ARG BASE_IMAGE=zot.infra-registry.svc.cluster.local:5000/infrastructure/node:24-alpine
# Keep libpq and its client libraries isolated from the Node runtime.
# 独立存放 PostgreSQL 客户端与依赖，不替换 Node 的系统库。
FROM postgres:16-alpine@sha256:e7642ac3e515e24afb33f63eb6a21f3326e4c0ae6110129f5ef206ee48502c93 AS pg16
# PostgreSQL 16 cannot restore the transaction_timeout setting emitted by 17+.
# PostgreSQL 16 无法恢复 17 及以上客户端生成的 transaction_timeout 设置。
RUN <<'BUILD'
set -eu
cat >/collect.sh <<'SCRIPT'
set -eu
root=/opt/pg$1
mkdir -p "/tools$root/lib" "/tools$root/bin"
for tool in pg_dump pg_restore; do
  cp "/usr/local/bin/$tool" "/tools$root/"
  ldd "/usr/local/bin/$tool" | awk '/=> \// {print $3}' | while read -r lib; do
    case "$lib" in */ld-musl-*) continue ;; esac
    cp -L "$lib" "/tools$root/lib/"
  done
  printf '#!/bin/sh\nLD_LIBRARY_PATH=%s/lib exec %s/%s "$@"\n' "$root" "$root" "$tool" > "/tools$root/bin/$tool"
  chmod 0755 "/tools$root/bin/$tool"
done
SCRIPT
sh /collect.sh 16
BUILD
FROM postgres:18-alpine@sha256:8b91ad9fee480dd9c050dd82285299bd6922db2a7cf19afb00fdb936ec561ce5 AS pg18
COPY --from=pg16 /collect.sh /
RUN sh /collect.sh 18
FROM ${BASE_IMAGE} AS node
# Keep the same Alpine runtime without package managers and development files.
# 沿用原 Alpine 运行环境，剔除包管理器和开发文件。
FROM scratch
COPY --from=node --exclude=usr/local/lib/node_modules --exclude=usr/local/include \
    --exclude=usr/local/share/man --exclude=usr/local/share/doc --exclude=opt/yarn-* \
    --exclude=usr/local/bin/npm --exclude=usr/local/bin/npx --exclude=usr/local/bin/yarn* \
    --exclude=usr/local/bin/corepack / /
COPY --from=pg16 /tools/ /
COPY --from=pg18 /tools/ /
RUN for v in 16 18; do /opt/pg$v/bin/pg_dump --version && /opt/pg$v/bin/pg_restore --version || exit 1; done
WORKDIR /var/lib/knowledge-core
ARG TARGETARCH
# Set permissions and link both names in the same layer to avoid copying up the binary.
# 在同一层设置权限并创建兼容硬链接，避免在上层重复写入二进制文件。
RUN --mount=type=bind,source=bin/.seed,target=/seed \
    set -eu; src=/seed; if [ -d "/seed/$TARGETARCH" ]; then src="/seed/$TARGETARCH"; fi; \
    node -e 'if ((require(process.argv[1]).arch || "amd64") !== process.argv[2]) process.exit(1)' "$src/manifest.json" "$TARGETARCH" \
    && mkdir -p /opt/knowledge-core \
    && cp -a "$src" /opt/knowledge-core/seed \
    && chmod -R a+rX /opt/knowledge-core/seed/web \
    && chmod 0755 /opt/knowledge-core/seed/api/inkyla \
    && ln -f /opt/knowledge-core/seed/api/inkyla /opt/knowledge-core/seed/api/knowledge-core \
    && addgroup -S -g 10001 knowledge-core \
    && adduser -S -D -H -u 10001 -G knowledge-core knowledge-core \
    && ln -s /opt/knowledge-core/seed/api/inkyla /usr/local/bin/inkyla \
    && ln -s /opt/knowledge-core/seed/api/inkyla /usr/local/bin/knowledge-core \
    && ln -s /opt/knowledge-core/seed/api/inkyla /opt/knowledge-core/launcher \
    && mkdir -p data backups cache /etc/knowledge-core \
    && ln -s /var/lib/knowledge-core/cache /opt/knowledge-core/seed/web/.next/cache \
    && chown 10001:10001 data backups cache
USER 10001:10001
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=6s --start-period=30s --retries=6 \
    CMD wget -q -O /dev/null http://127.0.0.1:3000/readyz || exit 1
ENTRYPOINT ["/opt/knowledge-core/launcher"]
CMD ["launcher"]
