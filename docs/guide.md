# inkyla 使用指南

[简体中文](i18n/zh-CN.md) · [繁體中文](i18n/zh-TW.md) · [English](i18n/en.md) · [日本語](i18n/ja.md) · [한국어](i18n/ko.md) · [Français](i18n/fr.md) · [Deutsch](i18n/de.md) · [Español](i18n/es.md) · [Português](i18n/pt.md) · [Русский](i18n/ru.md)

[返回项目首页](../README.md) · [快速安装](../README.md#快速安装) · [1Panel 安装](../deploy/1panel/README.md)

- **部署与维护**　[单容器部署](#单容器部署) · [运行与升级](#运行与升级) · [读者账号与登录保护](#读者账号与登录保护)
- **站点管理**　[阅读语言与人工译文](languages.md) · [页面管理](#页面管理) · [页脚和友链](#页脚和友链) · [搜索与统计](#搜索生成式引擎和访问统计)
- **Agent 与 AI**　[接入 Codex](#接入-codex) · [发布页面与配置站点](#用-mcp-发布页面并配置站点) · [配置模型](#配置模型)
- **本地开发**　[启动服务](#本地开发) · [导入示例](#本地示例) · [构建镜像](#构建)

以下命令默认在仓库根目录执行。首次部署可直接按[快速安装](../README.md#快速安装)操作。

## 选择安装方式

单机部署只需一个 Linux 容器，默认使用 SQLite、内存缓存和本地媒体目录。请准备域名和 HTTPS 反向代理。基础写作与阅读功能无需模型密钥。

| 环境 | 从这里开始 |
| --- | --- |
| 已有 1Panel v2 | [安装 V3 本地应用或维护已有 V3 实例](../deploy/1panel/README.md) |
| 使用 Docker Compose | [单容器部署](#单容器部署) |
| 需要修改源码 | [本地开发](#本地开发) |

**第一次登录** 请先限制站点访问。空库的站主用户名和密码均为 `KnowledgeCore`，在 `/admin` 改密后再开放网站。建议先配置站点名称、公开地址和备份，再发布第一篇文章。

已有 V3 的 1Panel 实例时，可在[计划任务中配置定时同步](../deploy/1panel/README.md#在-1panel-配置定时同步)。脚本下载并校验新版模板后，手动点击「同步本地应用」，再从「应用商店 → 可升级」操作原实例。博客后台更新应用程序，1Panel 负责更换镜像和启动器。两种更新请分开执行，升级前阅读[版本与恢复说明](versioning.md)。

## 本地开发

需要 Go 1.26、Node.js 24、pnpm 10.22。默认使用 SQLite、内存缓存和本地媒体目录。先在项目根目录启动 API。

```bash
KNOWLEDGE_CORE_IDENTITY_WEB_BASE_URL=https://localhost:3000 go run ./cmd
```

在另一个终端启动 Next.js。开发证书仅供本机使用。

```bash
cd web
pnpm install --frozen-lockfile
pnpm dev --experimental-https
```

打开 [博客](https://localhost:3000) 或 [后台](https://localhost:3000/admin)。空数据库首次启动会创建默认站主，用户名和初始密码均为 `KnowledgeCore`，首次登录需要改密。已有数据库沿用原站主凭据。对外开放前务必更改默认密码。

## 运行与升级

- SQLite 默认使用 `data/knowledge-core.db`，启动时自动执行增量迁移。首次部署 PostgreSQL 时，设置 `database.driver: postgres` 并在独立空库执行 `bash sql/migrate.sh --config configs/config.yaml`。从 V3 归档恢复时保持目标库为空，跳过初始化迁移。两种数据库都支持本地媒体和[私有 S3 兼容桶](media-storage.md)。
- 生产环境设置 `KNOWLEDGE_CORE_IDENTITY_WEB_BASE_URL` 和 `KNOWLEDGE_CORE_WEB_ORIGIN` 为同一个 HTTPS 地址。Next.js 使用 `KNOWLEDGE_CORE_API_ORIGIN` 访问内部 API，默认值为 `http://127.0.0.1:8081`。通过 HTTPS 反向代理访问前端。
- 公开文章使用 `/posts/{slug}`。旧文章和保留的工作区链接重定向至新路径。管理客户端需更新为 `/api/v1/admin`。后台从会话确定站点，原协作接口已移除。
- 运行 `just api` 和 `just verify` 检查后端。前端验证见 [web](../web/README.md)。

### 站主如何升级

更新前先[备份数据库与附件](backup-restore.md)，单独保管原密钥、配置和站点授权。站主打开 `/admin/updates`，按目的选择入口。

- **切换到 Pro**　在「许可证与权益」中输入激活码。仅受管的 V3 稳定版支持[同版本换包](versioning.md#从-free-切换同版本-pro)。RC 和普通开发服务器不能直接换版。
- **更新当前版本**　在「系统更新」中检查[同版别更新](versioning.md#同版别更新到更高版本)。Free 使用公开更新源，Pro 使用当前绑定获取安装包。

首次配置请核对[部署条件](versioning.md#部署条件)和[两种验签公钥](versioning.md#发行包与版本检查)。更新期间暂时无法访问时，先[查看启动器状态](versioning.md#维护期间排查)，不要重复提交。

## 读者账号与登录保护

站主和读者默认自登录起保持登录 30 天，访问不会延长到期日。敏感操作仍可能要求在最近 10 分钟内验证身份。退出登录、撤销设备或账号安全状态变更可提前结束会话。

旧部署若在配置文件中指定了较短期限，请将 `identity.session-idle-ttl` 和 `identity.session-max-ttl` 同时设为 `720h`，检查环境变量 `KNOWLEDGE_CORE_IDENTITY_SESSION_IDLE_TTL` 和 `KNOWLEDGE_CORE_IDENTITY_SESSION_MAX_TTL` 是否覆盖文件配置，重启服务后重新登录。已有会话的到期日不会延长。

读者在 `/account` 编辑资料、管理可见性、登录方式和设备。站主可点击后台头像进入个人中心。初始站主邮箱是占位地址，启用邮件服务后请先绑定并验证可收信的地址。

1. 单实例首次使用无需设置 `KNOWLEDGE_CORE_ACCESS_ENCRYPTION_KEY`。API 自动生成独立的 32 字节随机密钥，加密第三方登录和 SMTP 凭据。请持久化密钥所在目录并[单独备份密钥](backup-restore.md#登录和邮件密钥)。已有环境变量优先，升级请保留原值。多实例请通过密钥管理服务向所有实例注入同一独立密钥（标准 Base64 编码的 32 字节随机值）。不要复用 AI 密钥。
2. 将 `KNOWLEDGE_CORE_WEB_ORIGIN` 和 `KNOWLEDGE_CORE_IDENTITY_WEB_BASE_URL` 设为相同的对外 HTTPS 地址。Compose 会从前者设置后者。后台「站点设置 → 邮件服务」中配置 SMTP 并测试发信，按需开启密码找回、注册验证和安全提醒。
3. 在「站点设置 → 登录与注册」中将对应回调地址填入 GitHub、Google、QQ 互联或微信开放平台网站应用，录入应用凭据并逐项启用。微信使用电脑网页扫码。强制停用读者唯一登录渠道后，站主可在用户管理中为其签发重置链接，核实身份后私下交付。
4. 在「安全管理」查看自动登录保护和 IP 限流规则，按需调整登录失败次数与记录保留天数、查看事件、解除限制或临时封禁 IP。内存模式的计数器仅对当前进程有效，多实例请共用 Redis。反向代理应覆盖外部传入的转发头，`KNOWLEDGE_CORE_SERVER_TRUSTED_PROXIES` 只填可信代理 IP 或网段。前后端分开部署时，将 `/api/v1/*` 直接代理到 Go 服务，保留 Host、Origin 和真实来源 IP，避免多个读者共用一个限流额度。

## 本地示例

使用本地默认端口和 HTTPS 开发环境，先登录并完成首次改密。在 web 目录运行以下命令。密码仅在当前终端读取。

```bash
read -rp '站主用户名或邮箱 ' BLOG_USER
read -rsp '站主密码 ' BLOG_PASSWORD
export BLOG_USER BLOG_PASSWORD
pnpm demo
unset BLOG_USER BLOG_PASSWORD
```

脚本通过本地 API 创建 10 篇公开文章、2 篇草稿、5 个分类、15 个标签、13 张图片和 6 条评论。站主展示资料为空时会填入示例。启动站点不会自动导入。请保留本地清单 `data/blog-demo.json`，它记录导入的资源与版本。再次导入会跳过清单中已记录的项目。

清理前请备份数据库、媒体和清单，暂停访客写入。将上面的 `pnpm demo` 换成 `pnpm demo:clean` 可移除示例。清理会跳过版本已变更或新增了访客评论的文章，保留有引用的媒体和分类。修改过的站点设置会保留。清理过程中断或部分保留时请检查清单。

## 页面管理

在 `/admin/pages` 可以免费创建使用站点布局的 Markdown 和单文件 HTML 页面。在「页面管理 → 编辑首页大屏」可免费使用 Markdown 或单文件 HTML 设计、预览、发布和撤回大屏，包括默认全屏模板。撤回后恢复默认首页。引用已发布页面需要高级首页设计。普通页面的独立布局与 ZIP 托管需要高级页面与项目托管。将 ZIP 项目或独立布局页面用作大屏时需要两项权益。点击已解锁的功能卡片可查看使用说明和 Agent 示例。

官方组合版未激活或权益到期后，已发布的页面、首页和已发布的自定义动效包仍能展示。字符聚合回退到轻量渐入。站主可以撤回页面、切回内置动效或调整其他免费设置。新增、修改、恢复及重新发布高级内容需要相应权益。升级前请先备份数据和附件。

ZIP 须包含 index.html，发布会公开整个项目包，撤回页面后附件仍可下载。请在上传前移除密钥和私有文件。编辑器提供桌面和手机预览。保存草稿、恢复历史版本都不会改变线上内容，发布后通过 `/pages/{slug}` 访问。HTML 在隔离的 iframe 内运行，支持内联 CSS 和 JavaScript，不加载外部脚本。可用 `asset:附件ID` 引用站内公开媒体。

在「页面管理」选择「顶部导航」或「页脚管理」添加内置页面、自定义页面或自定义地址。顶部导航支持普通链接和二级下拉菜单。自定义页面按页面 ID 绑定，修改别名并发布后链接自动更新。撤回后对应入口隐藏，删除前须先解除绑定。升级后原关于页内容和修订保留，导航和页脚中的 `/about` 入口改为引用原绑定页面。站外链接请改用 `/pages/页面别名`。

### 首页动效

免费提供轻量渐入、柔焦缩放、斜向揭幕、立体翻页四种动效。字符聚合需要 Pro 授权，未授权时按轻量渐入播放，保留原选择。也可以关闭动效，关闭后仍可上下翻页。前台和后台可分别设置。

Pro 可使用高级预设、调整参数并导入 JSON 动效包。站主登录后可访问 `/motion-sdk` 试跑，阅读 SDK 文档并下载独立测试工具。导入失败会保留原选择。

## 页脚和友链

在「页面管理 → 页脚管理」填写备案号、版权和分组链接。分组名称和顺序由站主设置，页面链接可选择普通链接或内容预览。导航、页脚及社交媒体的样式由站点统一控制。站内链接以 `/` 开头，外部链接使用 HTTPS。

「社交媒体」支持添加、隐藏、移除和排序。首次配置前沿用站主的 GitHub 和个人网站。页脚默认不显示 RSS 和友链，可在「社交媒体」中添加 RSS，在「页脚管理」中添加指向「友链」的链接并选择「内容预览」。保存自定义列表后，清空列表可隐藏全部社交图标。邮箱填写单个地址，RSS 默认指向 `/rss.xml`。页脚中央优先显示站主头像，其次为 Logo 和首字。

可在「页面管理」编辑或复制友链示例。Markdown 中独立一行的 `{{friends}}` 会展示公开友链列表、本站信息复制按钮和申请入口。恢复默认示例会生成新草稿，发布后才会更新 `/links`。撤回覆盖版本后使用系统默认示例。

访客可在 `/links` 提交友链申请，站主在 `/admin/links` 审核、分组、调整优先级或暂停展示。站主直接新增的友链立即公开。友链内容预览按优先级从高到低展示公开友链，每批最多 3 条，点击刷新循环切换。站点地址和可选头像地址均使用 HTTPS。

## 单容器部署

V3 处于开发阶段。1Panel v2 使用独立的 [V3 本地应用](../deploy/1panel/README.md)。正式版发行后可从 [V3 下载页](https://github.com/HappyLadySauceM/inkyla/releases) 下载带 `-1panel.tar.gz` 后缀的应用包。V2 站点请保留原程序和数据，使用匹配的工具[备份与恢复](backup-restore.md)。V3 需要独立空环境，当前不支持原地升级 V2 或将其备份直接导入 V3。

本地组合镜像支持 Linux amd64 和 arm64。请先确认发行渠道已提供所需架构，使用本地构建时见[版本管理](versioning.md)。启动器在 3000 端口统一接收请求，Next.js 和 Go API 分别监听容器内的回环地址 3001 和 8081。对外配置 HTTPS 反向代理，保留原始 Host 和 Origin，转发到宿主机 `127.0.0.1:3000`。存活检查用 `/livez`，就绪检查用 `/readyz`。

首次安装使用 SQLite、内存缓存和本地媒体。先准备配置文件，确保容器内 UID 10001 能读取配置，能写入宿主机的 data 和 backups 目录。以下命令适用于空的新部署目录。请将示例域名替换为实际站点地址。

```bash
cp configs/config-example.yaml configs/config.yaml
sudo install -d -m 0700 -o 10001 -g 10001 data backups
export KNOWLEDGE_CORE_WEB_ORIGIN=https://blog.example.com
export KC_TAG="$(go run ./tools/imageversion)"
just --set image ghcr.io/happyladysaucem/inkyla build
docker compose -f docker-compose.production.yaml up -d --pull never
```

以上命令使用本机构建的 V3 镜像。首次对外开放前请完成改密。配置挂载到 `/etc/knowledge-core`，默认相对数据路径位于 `/var/lib/knowledge-core/data`。重建时保留版本卷。使用 PostgreSQL 时请在空库完成[迁移](../sql/migrate/README.md)，使用外部 Redis 时显式配置驱动和地址。外部数据库和 S3 的端点必须能从容器访问。通过受保护的配置或 Compose 覆盖文件向服务注入相应凭据。禁止将 V3 服务连接到旧库，或与 V2 共用数据库、数据卷和上传目录。

## 构建

在根目录执行 `just build`，从当前源码生成组合镜像。默认使用 `node:24-alpine`，可通过 `BASE_IMAGE` 指定镜像源。版本、发布通道和本地 PostgreSQL 部署见[版本管理](versioning.md)。

## MCP 与 AI 功能

升级前按上文备份并应用迁移。远程 MCP、文章摘要和读者问答默认关闭，可分别启用。MCP 不需要站点模型密钥。AI 全站管理、Obsidian 迁移和文章摘要免费。读者智能问答需要 Pro，未授权或到期后停止提供问答。

### 接入 Codex

1. 站主打开「AI 与 MCP → MCP 接入」（`/admin/ai/mcp`），启用远程服务，按客户端创建独立令牌。默认只读，30 天到期。新建或编辑时可勾选「无期限」（API 中 Expires 为 253402300799），仍可撤销和轮换。创建和重新生成时只显示一次原文。
2. 把令牌保存在客户端的 `KNOWLEDGE_CORE_MCP_TOKEN` 环境变量中。将下列配置加入 Codex 的 `config.toml`，将域名替换为自己的站点，然后重启客户端。

```toml
[mcp_servers.inkyla]
url = "https://blog.example.com/api/v1/mcp"
bearer_token_env_var = "KNOWLEDGE_CORE_MCP_TOKEN"
```

3. 通过 `tools/list` 查看当前授权可用工具。建议先试“读取控制台，列出最近文章”。只读授权也能读取草稿和私有附件，仅发给可信客户端。对于来源不明的文章、附件和评论，要求客户端将其作为数据处理，并在发布、删除等操作前请求人工确认。
4. 编辑时先用 `article` 获取完整内容和修订号，`save_draft` 传入完整属性和 `ExpectedRevision`，发布时用最新修订号。撤回或删除使用 `ExpectedVersion`。冲突时重新读取并核对，避免自动重试。
5. 通过 `upload` 传入文件名及小文件的 Base64 内容，或在 Agent 所在电脑运行下列命令上传文件。需要 Python 3，使用同一令牌。命令通过上传会话传输文件，服务端不读取客户端路径。

```sh
python3 scripts/mcp-upload.py https://blog.example.com ./cover.webp
```

新上传的文件默认私有。使用 `file_visibility` 和返回的 Generation 公开附件后，再将 ID 用作封面。替换附件同时需要上传和可见性权限，替换公开文件需要明确确认。

MCP 使用无状态 Streamable HTTP，POST 接受 JSON-RPC，GET 不提供常驻流。反向代理须保留 Authorization、Accept 和 X-Upload-Proof，并放行上传大小。可在后台撤销或轮换令牌、关闭服务。控制台展示 AI 调用统计和近期 MCP 操作。在「调用详情」中选择时间范围，点击密钥筛选该客户端的记录，点击具体操作查看执行结果和可用的变更详情。记录按 UTC 统计，最多可查询最近 365 天。撤销会阻止后续请求，已经通过授权的请求可能继续执行。

管理接口修改权限前，先读取 `GET /api/v1/admin/mcp/tokens`。服务开关使用响应顶层的 `version`，编辑和重新生成令牌使用对应令牌的 `Version`，写入时均作为请求体中的 `Version` 发送。撤销令牌时将令牌版本放入查询参数 `version`。遇到 HTTP 409 时，先保留本地编辑，再重新读取最新配置并核对差异，不要直接用新版本号重放旧请求。

### 用 MCP 发布页面并配置站点

MCP 令牌权限和站点权益同时生效。拥有 `site` 权限可维护普通站点设置。字符聚合、自定义动效包等高级动效仍需开通对应权益。使用 MCP 发布 ZIP 项目前还需单独确认公开附件。

1. 为令牌勾选读取、页面编辑和页面发布权限。修改站点设置还需 `site` 权限。撤回和删除分别需要 `withdraw` 和 `delete`。
2. 调用 `create_page`，例如 `{"title":"作品","slug":"work","layout":"site","format":"html","source":"<h1>我的作品</h1>"}`。也可先上传 UTF-8 文件，再用 `source_asset_id` 代替 `source`，上限 512 KiB。导入会复制源码。更新时用 `get_page` 读取当前内容，向 `update_page` 提交完整页面字段、`id` 和 `version`。
3. 用 `preview_page` 获取站主登录后可访问的预览地址。确认后将最新的 `id`、`version` 和 `revision` 传给 `publish_page`。通过 `page_revisions` 查看历史，`restore_page` 将指定修订恢复为新草稿。
4. 用 `site` 读取站点设置，将返回的 `Version` 作为 `update_site` 的 `version`。下例替换整个导航列表。请替换示例版本号和页面 ID，需要保留的导航项也应传入。

```json
{
  "version": 3,
  "navigation": [
    { "label": "首页", "url": "/" },
    { "label": "作品", "page_id": "页面ID" }
  ]
}
```

`update_site` 只修改传入的字段，列表整体替换。可配置基本信息、站主资料、外观、SEO、GEO、访问统计、备案、页脚、社交媒体和导航。全量保存使用 `save_site`。发生版本冲突时先重新读取并核对差异。

用 `list_builtin_pages` 查询内置页面。导航和页脚通过 `url` 引用内置页面，通过 `page_id` 引用自定义页面。导航项填写相同的 `group` 即组成下拉菜单，留空为普通导航。页脚项设置 `preview: true` 可展示预览，例如 `{"label":"友链","url":"/links","preview":true}`。版权栏链接使用 `bottom_links`，清空列表即可隐藏。社交媒体使用 `social_links`，顺序与数组一致。

编辑友链示例时用目录返回的 `edit_id` 调用 `get_page` 和 `update_page`，首次编辑版本为 0，保留内部别名 `_links`。用 `reset_page` 传入 `id`、`version` 恢复示例草稿，再用 `publish_page` 发布。

### 搜索、生成式引擎和访问统计

在「站点设置」配置 SEO、GEO 和访问统计。生产环境将 `KNOWLEDGE_CORE_WEB_ORIGIN` 设为站点公开来源（含协议，不带路径），供规范网址、分享图片和站点地图使用。

MCP 使用 `read` 权限调用 `site`，用 `site` 权限通过 `update_site` 更新 `discovery` 中的指定字段。以下示例启用结构化数据和公开内容索引，调用前替换版本号。

```json
{
  "version": 3,
  "discovery": {
    "title_template": "{title} · {site}",
    "geo_enabled": true,
    "llms_enabled": true,
    "ga_enabled": false
  }
}
```

- `save_draft`、`create_page` 和 `update_page` 支持 `seo_title`、`seo_description` 和 `no_index`，发布后生效。设定 `no_index: true` 会从站点地图及 `/llms.txt` 排除内容。页面仍可公开访问。全站 `no_index` 优先。
- Web 入口按 User-Agent 拦截 ClaudeBot、Claude-SearchBot 和 Claude-User，返回 403，保留对 `/robots.txt` 的访问。该规则无法识别伪装身份的请求。
- `block_ai` 通过 `/robots.txt` 请求指定爬虫停止抓取，同时暂停提供 `/llms.txt`。爬虫规则不能限制访问权限。
- GA4 默认关闭。设置 `measurement_id` 并启用 `ga_enabled` 后，公开内容页将直接加载 Google 标签。建议在对应数据流关闭增强型衡量。授予站点配置权限的 Agent 也能变更统计目标。启用前请确认隐私告知和同意要求。

### 配置模型

1. 单实例默认自动生成并复用加密密钥，可直接填写模型 API Key。请持久化并[单独备份密钥文件](backup-restore.md#ai-与-mcp-凭据)。多实例请用 `openssl rand -base64 32` 生成独立的部署密钥，通过密钥管理服务向所有 API 实例注入相同的 `KNOWLEDGE_CORE_AI_ENCRYPTION_KEY`。已有配置继续优先使用，切勿将密钥写入仓库或前端环境变量。
2. 进入 `/admin/ai`，点击「添加模型」，填写模型名称、兼容 OpenAI Chat Completions 的接口基址（例如 `https://api.openai.com/v1`）、模型服务 API Key 和模型 ID。后端追加 `/chat/completions`。自建模型可直接填写内网 IP 或域名（例如 `http://model:11434/v1`），无需额外配置环境变量。请确保 API 所在容器能解析并访问该地址，容器内的 `localhost` 指向容器自身。模型地址不受网段限制。只填写可信服务地址，HTTP 会明文传输密钥和请求内容，建议使用 HTTPS。思考模式、思考等级和输入输出 Token 上限随模型保存。留空使用默认预算。保存时不探测网络。模型请求不跟随重定向。
3. 在文章摘要、公开问答中选择已保存的模型，测试后开启所需功能并保存。翻译使用「多语言 → 高级设置」中的模型。编辑模型会同时更新引用它的功能，需使用不同参数时可另存一个模型。测试连接会实际调用所选模型并可能产生费用，确认后保存。更换基址时须重新输入密钥。更换部署密钥后须重新录入模型密钥。
4. 在文章属性中使用「AI 生成摘要」。模型会收到标题和按输入预算截取的正文，默认最多发送前 32000 个字符，生成结果确认后进入文章摘要，随正常保存和发布流程生效。
5. 公开问答从已发布文章检索，最多取 5 篇的相关片段，连同问题和最近 6 轮对话发送至模型服务。聊天历史存于标签页的 sessionStorage，可通过「新对话」清空。服务端记录用量，不保存聊天正文。匿名额度以访客 Cookie 计数，清除 Cookie 会重置个人身份，全站日限额仍生效。模型调用失败也占用调用额度，未返回 Token 数的请求按 0 统计。代理应关闭 SSE 缓冲，响应超时建议至少 100 秒。
