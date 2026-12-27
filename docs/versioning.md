# 版本管理

## 版本来源与递增

`pkg/version/VERSION` 是源码中的基础版本，编译时嵌入 Go 程序，当前为 `v3.0.0`（开发中），采用 `vMAJOR.MINOR.PATCH` 格式。发布新版本时按语义化版本规则递增：不兼容的公开接口变更递增主版本，向后兼容的功能递增次版本，向后兼容的问题修复递增修订版本。`0.x` 表示项目仍在初始开发阶段。

本地构建和普通分支构建使用以下规则。任何没有在当前提交上标记为稳定版本的构建都会使用候选版本号 `vX.Y.Z-rc.N`，不根据分支名改变后缀。首次候选版本从 `rc.1` 开始；工具读取本地 Git 标签，取同一基础版本已存在候选标签的最大序号再加一。标签只在本地存在时才会参与计算，因此构建前应获取远端标签。

若当前提交已经有匹配的 `vX.Y.Z-rc.N` 标签，构建会复用该候选版本号。若当前提交有精确匹配基础版本的稳定标签 `vX.Y.Z`，则使用无后缀的稳定版本号。稳定标签优先于同一提交上的候选标签。

## 构建与推进标签

先同步代码和标签，再构建候选镜像：

```bash
git fetch --tags origin
just build
```

`just build` 先通过 `just binary` 编译 `linux/amd64` 的 `bin/inkyla`（保留 `bin/knowledge-core`），再构建 Next.js Standalone、组装生产依赖及版本清单，最后构建本地 Docker 镜像，默认名称为 `knowledge-core:<版本号>`。该流程不会创建 Git 标签，也不会推送镜像。

## V3 发行边界

V3 尚未发布。构建记录区分 Free 与 Pro。V3 只使用独立的 V3 源码历史和发行来源。切换到同版 Pro 需要经授权取得安装包，并校验签名、来源版别、目标版别、版本号及两套数据库清单。仅完成构建不能启用在线换包。V2 的发行记录、模板和恢复操作保留在私有存档，禁止跨代自动升级。参阅[备份与迁移](backup-restore.md)。

## GitHub 发行（目标流程，尚未启用）

- 官方正式版由维护者手动发行。公开仓库负责源码验证和 [Releases 分发](https://github.com/HappyLadySauceM/inkyla-v3/releases)。
- 有效的应用、依赖或打包变更验证通过后，官方开发镜像更新 `edge`。仅修改文档不会发布。
- 每天北京时间 08:15 检查候选版。自上次候选版或新正式版以来有有效变化时，发布固定版本的 RC 镜像和 GitHub 预发布。RC 提供 Linux amd64 归档、1Panel 模板、清单、签名和公钥，不推进 `latest`。调度可能延迟。
- `edge` 和 RC 仅供隔离测试。正式站点的更新提醒只跟踪稳定版。
- 标签、升级清单和镜像版本信息对应同一公开提交。官方编译版包含可选闭源功能，从公开源码独立构建可获得免费版。
- 发行失败时先核对已有标签、签名、镜像摘要和草稿附件。禁止覆盖正式标签。仅当固定镜像已经验签且属于最新正式版时，才可用同一摘要恢复 `latest`。

## Docker Compose

默认生产部署见 [README](../README.md)。本地使用 PostgreSQL 与 Redis 时，先确保宿主机配置指向本地数据库和端口，并使用与 Compose 一致的凭据。构建需要 Go、Node.js 24、pnpm 和 Docker。

```bash
git fetch --tags origin
just build
docker compose up -d postgres redis
KNOWLEDGE_CORE_DATABASE_DRIVER=postgres bash sql/migrate.sh --config configs/config-example.yaml
docker compose --profile app up --build -d
```

先等待 PostgreSQL 就绪再执行迁移。开发 Compose 的应用以命名卷保存媒体，数据库和 Redis 沿用原挂载。旧版 Compose 的 api 服务需要先停机，避免和新服务同时写入。直接执行 Docker 构建前必须先准备好 `bin/.seed`，修改源码后重新执行 `just build`。

## 镜像发布

- 官方镜像为 `ghcr.io/happyladysaucem/inkyla`，容器端口为 3000。旧版 Zot 用户请切换到此地址。
- 生产环境可固定完整版本号。发布时先按摘要签署镜像，用 [发行公钥](../scripts/build/release.pub) 验签并核对匿名读取结果，再设置正式标签。确认 GitHub 正式版及附件可下载后才推进 `latest`。

## 发行包与版本检查

后台直接查询 [GitHub Releases](https://github.com/HappyLadySauceM/inkyla-v3/releases) 的 `/repos/HappyLadySauceM/inkyla-v3/releases/latest` 接口，再按返回的正式标签下载对应的清单和签名。只接受稳定版标签、有效签名、来源为 `main` 且版本完全匹配的清单。未发布正式版、缺少清单和网络失败分别显示。客户端不读取源码分支或镜像标签，推送 main 不会产生正式版提醒。

自 v1.1.0 起，发行包还提供独立的 [1Panel 本地应用包](../deploy/1panel/README.md)，应用目录取去掉 v 的版本号，镜像使用同一版本标签。

发行构建通过镜像校验后，CI 将同一提交的 Go 程序、Next.js Standalone、迁移器和两套 SQL 打包为 `knowledge-core-vX.Y.Z-linux-amd64.tar.gz`。GitHub Release 先创建草稿，归档、1Panel 模板、`manifest.json`、`manifest.sig` 和 `release.pub` 上传完成并核对归档摘要后才公开。只有最高稳定版推进 latest。若上传中断，先核对草稿、已发布的镜像摘要及日志，避免覆盖已有稳定版。

清单记录版本、提交、发行说明、归档大小与 SHA-256、运行环境、最低版本、迁移校验和及回退兼容声明。Cosign 使用原有 ECDSA 密钥对清单签名。正式镜像和 edge 镜像在构建时写入公钥。自行部署时须独立核对公钥来源，不能将从待验证更新源临时下载的公钥用作信任根。轮换密钥前先分发带新公钥的基础镜像。

站主可在「系统设置 → 系统更新」或 `/admin/updates` 查看版本。读取 `GET /api/v1/admin/updates` 只查看缓存。手动执行 `POST /api/v1/admin/updates/check` 需要站主会话和 CSRF 令牌，每分钟最多联网一次。检查仅读取正式版元数据、清单和签名，不会安装、重启或执行迁移。

| 部署环境变量 | 用途 |
| --- | --- |
| `KNOWLEDGE_CORE_UPDATE_CHECK` | 设为 `false` 完全关闭检查联网。 |
| `KNOWLEDGE_CORE_UPDATE_PUBLIC_KEY` | 可信 PEM 公钥路径。默认读取镜像内 `/opt/knowledge-core/seed/release.pub`。本地构建和独立运行需自行提供可信公钥。 |

启用检查且有有效公钥时，启动后五分钟内进行首次检查，此后约每 24 小时检查一次，网络失败按 1 至 24 小时退避。检查结果保存在进程内存中，重启后重新检查。清单不存在、联网失败和签名错误均单独显示，失败时保留上次验签成功的版本。更改部署配置后重启应用。

## 后台一键更新

首次启用需要同时部署含 `launcher --managed` 的新镜像和新版 [生产 Compose](../docker-compose.production.yaml)。已发布的 v1.0.0 只支持检查，必须先用部署工具更换镜像。切换前先停旧实例，完成[离线备份](backup-restore.md)，另行保管密钥。不要对同一数据目录运行多个实例。

仅 Linux amd64 单实例、SQLite 和本地媒体支持安装。数据库和媒体路径都要位于容器的 `/var/lib/knowledge-core/data/` 下。生产 Compose 用独立的 `app-releases` 卷保存程序和任务，初次使用从镜像复制程序。容器内启动器以受限能力的 root 运行，API 和备份使用 UID 10001，Web 使用 UID 10002。确保 UID 10001 可以读取配置、写入 data 和 backups。不可向业务进程开放版本卷写权限。普通非托管容器、PostgreSQL 和外部媒体仍使用部署工具升级。

在「系统设置 → 系统更新」检查版本，阅读发行说明后点击「一键更新」并确认停机。只安装支持候选验证的签名包（`min_launcher: 2`）。启动器重新查询正式版、验签并比对清单摘要，下载和解包期间站点继续服务。预留升级包、解包后程序和完整数据备份的空间。下载准备限时 20 分钟，离线备份与归档校验限时 30 分钟。维护时入口返回 503，`/livez` 仍可访问。关闭浏览器不影响任务。

`POST /api/v1/admin/updates/install` 只接受检查结果中的 `version` 和 `manifest_sha256`，需要站主会话和 CSRF。返回 202 和任务 ID。同一目标的进行中任务共用 ID。站主可通过 `GET /api/v1/admin/updates/jobs/{id}` 查看任务，后台保留最近 10 条记录。安装只更新应用，基础镜像、Node 和启动器仍由部署工具维护。普通 Compose 重建时复用原版本卷，即使更换镜像也不会覆盖当前应用。带有 `KNOWLEDGE_CORE_PANEL_IMAGE` 的新版 1Panel 模板会让配套启动器在镜像版本更高时，先校验迁移历史并备份，再验证和切换镜像内的程序。相同版本沿用当前程序，旧镜像不会自动降级程序。详见 [1Panel 升级指南](../deploy/1panel/README.md)。需要改用另一套初始程序时，先确认数据兼容并备份，在停机后挂载全新版本卷，保留原卷以便恢复。

### 维护期间排查

```bash
docker compose -f docker-compose.production.yaml exec knowledge-core inkyla launcher --status
docker compose -f docker-compose.production.yaml logs --tail=100 knowledge-core
```

- 旧镜像使用 `knowledge-core launcher --status`。Compose 服务名仍为 `knowledge-core`。
- `current.json` 原子记录当前程序目录、上一版和任务。备份位于宿主机 `backups/upgrade-<任务 ID>/`，独立保留。手工维护时使用状态中 `current` 对应的 `/var/lib/knowledge-core/updates/<current>/api/inkyla`（旧版本使用同目录的 `knowledge-core`），容器 PATH 中的命令始终来自初始镜像。
- 下载、备份或 Web 试启失败时保留旧版。验证中断后，重启会先检查归档并在维护状态下验证候选程序。只有签名明确声明可回退且 SQLite 迁移记录与原版完全一致时才尝试切回。当前 CI 默认不声明可回退。
- `recovery` 表示需要人工处理。保留原卷、数据库、媒体、配置和备份，核对日志及实际迁移记录。解决环境故障后可临时在 Compose 的 launcher 命令中追加 `--retry`，重建单个实例重新验证同一目标，完成后移除该参数。不要手改版本指针或直接启动旧版访问已迁移的数据库。
- 若需还原，停止全部写入，在独立的空数据卷和空媒体目录中，使用升级前程序及原配置执行 [restore 流程](backup-restore.md)。先在隔离环境核对账号、内容、附件及密钥，再切换流量。禁止覆盖在线数据。
