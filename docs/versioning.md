# 版本管理

## 版本来源与递增

`pkg/version/VERSION` 是源码中的基础版本，编译时嵌入 Go 程序，当前为 `v4.0.1`，采用 `vMAJOR.MINOR.PATCH` 格式。发布新版本时按语义化版本规则递增：不兼容的公开接口变更递增主版本，向后兼容的功能递增次版本，向后兼容的问题修复递增修订版本。`0.x` 表示项目仍在初始开发阶段。

本地构建和普通分支构建使用以下规则。任何没有在当前提交上标记为稳定版本的构建都会使用候选版本号 `vX.Y.Z-rc.N`，不根据分支名改变后缀。首次候选版本从 `rc.1` 开始；工具读取本地 Git 标签，取同一基础版本已存在候选标签的最大序号再加一。标签只在本地存在时才会参与计算，因此构建前应获取远端标签。

若当前提交已经有匹配的 `vX.Y.Z-rc.N` 标签，构建会复用该候选版本号。若当前提交有精确匹配基础版本的稳定标签 `vX.Y.Z`，则使用无后缀的稳定版本号。稳定标签优先于同一提交上的候选标签。

## V3 站点迁移

v3.2.0 的启动器固定在容器镜像内。先按 [过渡版说明](releases/v3.2.1.md) 完成停写、备份和副本恢复验证，再更换一次镜像。保留部署目录、项目名、版本卷、配置、数据库、媒体和密钥。生产 Compose 可在原项目的 `.env` 中设置 `KC_TAG=v3.2.1`，确认原模板使用 KC_TAG 后执行以下命令。若模板固定了镜像，请仅将应用镜像改为 `ghcr.io/happyladysaucem/inkyla:v3.2.1`。不要用新模板覆盖原部署。

```bash
docker compose -f docker-compose.production.yaml pull knowledge-core
docker compose -f docker-compose.production.yaml up -d --no-deps knowledge-core
```

确认后台版本为 v3.2.1、版别和授权无误，在「更新与授权」中检查更新，阅读 [v4.0.1 说明](releases/v4.0.1.md) 后确认安装。升级期间请勿重启。若仍显示 v3.2.0，先核对授权、更新开关、网络及启动日志。不要删除版本卷或绕过清单校验。成功后，原过渡镜像可继续从持久卷启动已安装的 V4。

## 相邻主版本升级

同主版本更新遵循签名清单中的 `min_version`。跨主版本还要求支持该流程的托管启动器和应用，目标清单必须用 `upgrade_from` 明确授权当前稳定版本。仅可进入下一主版本，不能同时切换版别。v4.0.0 可同代更新至 v4.0.1，仍使用 v4.0.0 镜像的站点需要在下次换代前更新启动器镜像。

## 本地构建

先同步代码和标签，再构建候选镜像：

```bash
git fetch --tags origin
just build
```

`just build` 先通过 `just binary` 编译 `linux/amd64` 的 `bin/inkyla`，再构建 Next.js Standalone、组装生产依赖及版本清单，最后构建本地 Docker 镜像，默认名称为 `inkyla:<版本号>`。该流程不会创建 Git 标签，也不会推送镜像。

## 本地构建不同架构

默认构建 amd64。在 ARM 主机上可以用 `just --set KC_TARGET_ARCH arm64 build` 构建原生 Linux 镜像。构建器必须能运行目标架构的程序，并支持 BuildKit 的 `COPY --exclude`。本地默认使用 Node 24 Alpine，运行镜像只保留服务所需的工具。

安装 Bash、Docker Buildx 并启用支持多平台加载的 containerd 镜像存储后，可执行 `just multi`。该命令只编译一次 Web，分别组装两种架构的 API、迁移器和 Sharp 依赖，在同一本地标签下加载两种镜像，不推送。执行 `docker image ls --tree` 可查看各平台大小。通过 `DOCKER_DEFAULT_PLATFORM=linux/arm64 bash scripts/build/smoke.sh <本地标签>` 验证 ARM64，替换为 `linux/amd64` 验证 AMD64。

版本卷只供同一架构使用。切换架构前请备份并在独立环境验证数据恢复，切勿直接复用另一架构的程序卷。

本地构建不代表相应平台已正式发行。ARM64 在线升级需要同版本的 `manifest-arm64.json`、`manifest-arm64.sig` 和 `knowledge-core-vX.Y.Z-linux-arm64.tar.gz`，签名、迁移清单和归档校验规则与 AMD64 一致。AMD64 沿用原有附件名。

## 发行边界

构建记录区分 Free 与 Pro。切换到同版本 Pro 时，系统会校验授权、签名、来源和目标版别、版本号及两套数据库迁移清单。仅完成构建不能启用在线换包。

## GitHub 发行

- 官方正式版由维护者手动发行。公开仓库负责源码验证和 [Releases 分发](https://github.com/HappyLadySauceM/inkyla/releases)。
- 有效的应用、依赖或打包变更验证通过后，官方开发镜像更新 `edge`。仅修改文档不会发布。
- 每天北京时间 08:15 检查候选版。自上次候选版或新正式版以来有有效变化时，发布固定版本的 RC 镜像和 GitHub 预发布。RC 提供 Linux amd64 归档、1Panel 模板、清单、签名和公钥，不推进 `latest`。调度可能延迟。
- `edge` 和 RC 仅供隔离测试。正式站点的更新提醒只跟踪稳定版。
- 标签、升级清单和镜像版本信息对应同一公开提交。公开源码和公开更新包对应 Free，Pro 需要单独授权后下载。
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

先等待 PostgreSQL 就绪再执行迁移。开发 Compose 的应用以命名卷保存媒体，数据库和 Redis 沿用原挂载。直接执行 Docker 构建前必须先准备好 `bin/.seed`，修改源码后重新执行 `just build`。

## 镜像发布

- 生产 Compose 使用 `ghcr.io/happyladysaucem/inkyla`，容器端口为 3000。可用 `KC_TAG=v4.0.1` 固定版本。
- 生产环境可固定完整版本号。发布时先按摘要签署镜像，用 [发行公钥](../scripts/build/release.pub) 验签并核对匿名读取结果，再设置正式标签。确认 GitHub 正式版及附件可下载后才推进 `latest`。

## 发行包与版本检查

Free 后台查询 [GitHub Releases](https://github.com/HappyLadySauceM/inkyla/releases) 的 `/repos/HappyLadySauceM/inkyla/releases/latest` 接口，再按返回的正式标签下载对应的清单和签名。只接受稳定版标签、有效签名、来源为 `main` 且版本完全匹配的清单。未发布正式版、缺少清单和网络失败分别显示。客户端不读取源码分支或镜像标签，推送 main 不会产生正式版提醒。

发行包提供独立的 [1Panel 本地应用包](../deploy/1panel/README.md)，应用目录取去掉 v 的版本号，镜像使用同一版本标签。

发行构建通过镜像校验后，CI 将同一提交的 Go 程序、Next.js Standalone、迁移器和两套 SQL 打包为 `knowledge-core-vX.Y.Z-linux-amd64.tar.gz`。GitHub Release 先创建草稿，归档、1Panel 模板、`manifest.json`、`manifest.sig` 和 `release.pub` 上传完成并核对归档摘要后才公开。只有最高稳定版推进 latest。若上传中断，先核对草稿、已发布的镜像摘要及日志，避免覆盖已有稳定版。

清单记录版本、提交、发行说明、归档大小与 SHA-256、运行环境、最低版本、迁移校验和及回退兼容声明。Cosign 使用原有 ECDSA 密钥对清单签名。正式镜像和 edge 镜像在构建时写入公钥。自行部署时须独立核对公钥来源，不能将从待验证更新源临时下载的公钥用作信任根。轮换密钥前先分发带新公钥的基础镜像。

Pro 使用授权服务检查后续更新。下载清单与归档时会分别认证当前站点绑定。取不到授权包时保留当前版，不自动改装 Free。授权凭据不会发给 GitHub。

站主可在「更新与授权 → 系统更新」或 `/admin/updates` 查看版本。读取 `GET /api/v1/admin/updates` 会返回缓存的版本信息和启动器的近期任务。手动执行 `POST /api/v1/admin/updates/check` 需要站主会话和 CSRF 令牌，每分钟最多联网一次。检查仅读取正式版元数据、清单和签名，不会安装、重启或执行迁移。

| 部署环境变量 | 用途 |
| --- | --- |
| `KNOWLEDGE_CORE_UPDATE_CHECK` | 设为 `false` 关闭联网检查和一键换版。 |
| `KNOWLEDGE_CORE_UPDATE_PUBLIC_KEY` | 可信 PEM 公钥路径。默认读取镜像内 `/opt/knowledge-core/seed/release.pub`。本地构建和独立运行需自行提供可信公钥。 |
| `KNOWLEDGE_CORE_LICENSE_URL` | 可信授权服务的 HTTPS 基础地址，不附加激活路径、账号密码、查询串或片段。仅本机回环 IP 可在隔离测试中使用 HTTP。 |
| `KNOWLEDGE_CORE_LICENSE_PUBLIC_KEY` | 授权签名公钥。填写 32 字节 Ed25519 公钥的无填充 Base64URL 文本。 |

发行清单使用 ECDSA，授权凭证使用 Ed25519。两把公钥用途不同，须分别核对可信来源。若构建已内置授权地址和公钥，运行时变量不会覆盖它们。未内置时，这两个授权变量需成对传入容器。单独使用 Free 不需要授权配置。[生产 Compose](../docker-compose.production.yaml) 已透传上述变量。若保留了旧部署模板，请核对服务的 `environment` 字段。自备发行公钥可只读挂载到 `/etc/knowledge-core/release.pub`，并把容器内路径填入 `KNOWLEDGE_CORE_UPDATE_PUBLIC_KEY`。修改后重建服务并保留原有挂载，单改宿主机环境或直接重启旧容器不会更新其环境变量。

启用检查且有有效公钥时，启动后五分钟内进行首次检查，此后约每 24 小时检查一次，网络失败按 1 至 24 小时退避。检查结果保存在进程内存中，重启后重新检查。清单不存在、联网失败和签名错误均单独显示，失败时保留上次验签成功的版本。更改部署配置后重启应用。

## 后台一键更新

### 部署条件

后台安装要求有对应架构的发行包、Linux amd64 或 arm64、Node 24 musl、单实例组合部署、`launcher --managed`、可信发行公钥和启用的更新检查。目标清单必须声明 `min_launcher: 3`。非托管部署请使用部署工具更新。**普通本地构建通常带有 RC 后缀，无法直接激活换版。**

[生产 Compose](../docker-compose.production.yaml) 的 `app-releases` 卷保存已安装程序和任务记录。启动器以受限能力的 root 运行，API 和备份进程使用 UID 10001，Web 使用 UID 10002。确保 UID 10001 可以读取配置并写入 `data` 和 `backups`，保留版本卷、加密密钥及站点授权文件。不要让业务进程写入版本卷。

| 存储选择 | 托管更新的前提 |
| --- | --- |
| SQLite | 数据库文件位于 `/var/lib/knowledge-core/data/` 下，使用受支持的本地文件系统。 |
| PostgreSQL | 专用数据库，业务表和迁移记录使用 `public`。数据库角色具备备份、加锁及所需迁移权限。组合镜像对 PostgreSQL 16 及以下使用 16 客户端，对 17 和 18 使用 18 客户端。更新前核对[备份工具和恢复条件](backup-restore.md#创建完整归档)。 |
| 本地媒体 | 媒体根目录位于 `/var/lib/knowledge-core/data/` 下。 |
| S3 兼容存储 | 使用[独立私有桶](media-storage.md)，确保维护期间能读取附件并暂停外部写入与生命周期清理。 |

可任选一种数据库与一种媒体后端。操作前完成[离线备份和空环境恢复演练](backup-restore.md)。空间预检只统计本地路径。请另外预留 PostgreSQL 导出、S3 附件实际字节、下载归档和解包程序的空间。远端数据也要完整写入本地备份目录。不要让其他实例并发写入同一数据库或桶。

### 从 Free 切换同版本 Pro

1. 确认当前为稳定版，已配置可信授权服务，且有与当前版本、完整核心提交、两套 SQL 迁移清单一致的已签名 Pro 包。即使只用 SQLite，也要核对 PostgreSQL 迁移清单。换版包必须声明允许回退。
2. 站主打开 `/admin/updates`，选择「更新与授权 → 许可证与权益」，输入站点激活码，点击「激活并升级 Pro」，核对版本和备份后点击「确认升级」。
3. 服务以当前实例完成绑定，校验目标清单后提交安装任务。若绑定已经保存但安装未完成，先检查任务状态。没有进行中的任务时，可点击「继续升级 Pro」复用绑定。不要在其他站点重放激活码。
4. 在「系统更新」查看下载进度、解压、停写、离线备份、试启动和服务验证。百分比仅代表已下载的字节比例。短暂断线时，界面会保留最近的进度并重连，请勿重复提交。
5. 后台确认成功后页面会自动刷新。核对版本号未变、授权状态为「已激活」，并逐项检查已授权的功能。若长时间未能确认结果，请按下方的[维护期间排查](#维护期间排查)查看启动器状态。

### 同版别更新到更高版本

在「更新与授权 → 系统更新」检查版本，阅读发行说明后点击「一键更新」并确认停机。站主请求 `POST /api/v1/admin/updates/install` 只提交已核验的 `version` 和 `manifest_sha256`。换版使用 `POST /api/v1/admin/updates/pro`。这两个入口都需要站主会话和 CSRF 校验。受理后返回 202 和任务 ID，可通过 `GET /api/v1/admin/updates/jobs/{id}` 查询。后台保留最近 10 条记录。

启动器会根据实际安装的版别重新验签，核对清单摘要、安装包长度与 SHA-256。下载准备限时 20 分钟，期间站点继续服务。进入维护后入口返回 503，`/livez` 仍可访问。当前程序先创建并校验完整归档，限时 30 分钟。随后核对原库迁移记录、试启动 Web，再验证候选程序。跨版本更新需要新增迁移时，PostgreSQL 使用候选包内的迁移器，SQLite 在候选 API 启动时迁移。关闭浏览器不影响任务。

后台只更新应用程序。基础镜像、Node 和启动器由部署工具维护。普通 Compose 重建复用版本卷，不会用镜像中的初始程序覆盖当前应用。1Panel 配套启动器仅在目标镜像版本更高且版别匹配时尝试更新。请勿同时执行后台和 [1Panel 更新](../deploy/1panel/README.md)。

### 维护期间排查

```bash
docker compose -f docker-compose.production.yaml exec knowledge-core inkyla launcher --status
docker compose -f docker-compose.production.yaml logs --tail=100 knowledge-core
```

- `current.json` 原子记录当前程序目录、上一版和任务。备份位于宿主机 `backups/upgrade-<任务 ID>/`，独立保留。手工维护时使用状态中 `current` 对应的 `/var/lib/knowledge-core/updates/<current>/api/inkyla`，容器 PATH 中的命令始终来自初始镜像。
- 下载、备份或 Web 试启失败时保留旧版。验证中断后，重启会先检查归档并在维护状态下验证候选程序。在线更新只有在允许回退、当前数据库的迁移记录仍与原程序完全一致时才尝试切回原程序。启动器不会自动恢复数据库和媒体。
- `recovery` 表示需要人工处理。保留原卷、数据库、媒体、配置和备份，核对日志及实际迁移记录。解决环境故障后可临时在 Compose 的 launcher 命令中追加 `--retry`，重建单个实例重新验证同一目标，完成后移除该参数。不要手改版本指针或直接启动旧版访问已迁移的数据库。
- 若需还原，停止全部写入，在独立空数据库或新 SQLite 路径及空媒体目录或私有桶中，使用升级前程序及原配置执行 [restore 流程](backup-restore.md)。先在隔离环境核对账号、内容、附件及密钥，再切换流量。禁止覆盖在线数据。
