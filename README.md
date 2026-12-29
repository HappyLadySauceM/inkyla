<div align="center">

# inkyla

> V3 首次安装请使用独立的空目录，勿直接挂载 V2 数据卷。

**AI 原生的博客管理系统，从写文章到设计页面、维护站点，都能交给你的 Agent。**

通过 MCP 连接你常用的 AI Agent，用自然语言整理草稿、设计独立页面、调整导航和管理评论。<br>
博客部署在自己的服务器上，由你决定每个 Agent 能看什么、改什么、发布什么。

[![GitHub Stars](https://img.shields.io/github/stars/HappyLadySauceM/inkyla?style=flat-square&logo=github)](https://github.com/HappyLadySauceM/inkyla/stargazers)
[![稳定版本](https://img.shields.io/github/v/release/HappyLadySauceM/inkyla?style=flat-square)](https://github.com/HappyLadySauceM/inkyla/releases)
[![Docker Compose](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white)](#快速安装)
[![MCP](https://img.shields.io/badge/MCP-Streamable_HTTP-087E73?style=flat-square)](#连接-agent)

**[官网](https://inkyla.page/)　·　[快速安装](#快速安装)　·　[连接 Agent](#连接-agent)　·　[站点预览](#站点预览)　·　[使用指南](docs/guide.md)**

![inkyla 博客首页，山谷背景上方是分类、标签和归档导航](docs/assets/readme/home.webp)

![博客内容页，展示精选文章、分类导航、最新文章和侧栏热门标签](docs/assets/readme/content.webp)

</div>

## 试试这样对你的 Agent 说

**把一份笔记变成一篇文章**

> 把这份笔记整理成 Markdown 文章，沿用博客已有的分类和标签，用我发的图片做封面。先存为草稿，列出还需要我补充的地方。

**从已有文章搭建一个作品集**

> 从已发布的文章里找出我做过的开源项目，为每个项目写一句介绍，做成一个带原文链接的 HTML 作品页。先给我预览链接，等我确认后再发布，把「作品」加到顶部导航，保留原有菜单。

**维护整个站点**

> 检查关于页、页脚和社交链接里的旧域名，列出需要替换的位置，等我确认后统一更新。

> 整理待审核的评论和友链申请，把读者提出的问题单独列出来，给每条拟一份回复。

## 你可以交给 Agent 哪些事

| 场景 | 通过 MCP 可以做什么 |
| --- | --- |
| 写作与发布 | 搜索文章、保存草稿、查看历史版本、整理分类和标签，批量发布或撤回 |
| 页面设计 | 创建 Markdown、HTML 页面，预览、发布和恢复页面版本 |
| 站点定制 | 修改站点名称、外观和站主资料，配置首页背景、下拉导航、页脚与社交链接 |
| 媒体管理 | 上传和替换文件、设置可见性，检查哪些文章或页面正在引用附件 |
| 读者互动 | 审核和回复评论，处理友链申请、分组和展示顺序 |
| 搜索与统计 | 调整 SEO 标题和描述、生成式引擎优化（GEO）设置、`llms.txt` 和 GA4 统计 |

**每个 Agent 单独授权。** 你可以让一个 Agent 只读分析，另一个负责编辑草稿，自己保留发布权。后台可查看调用记录，随时撤销令牌。

**接入 MCP 无需给博客配置模型密钥。** 如果想在编辑器里生成摘要，或开启 Pro 读者问答，再按需[配置站内 AI](docs/guide.md#配置模型)。

## 免费版与 Pro

Free 可独立构建和运行。满足[部署条件](docs/versioning.md#部署条件)的 V3 稳定版支持后台升级到同版本 Pro。站主确认后，系统会验证授权、下载签名安装包、备份并重启服务。

| 功能 | Free | Pro 新增 |
| --- | --- | --- |
| 迁移与站点管理 | Obsidian 迁移、AI 全站管理（MCP）、文章摘要 | 文章体检、面向读者的 AI 智能问答 |
| 首页 | 标题、背景图，编辑和发布 Markdown / HTML 首页大屏 | 在大屏引用已发布页面或托管项目 |
| 页面 | 站点布局的 Markdown 和 HTML，含内联 CSS、JavaScript | 独立布局、H5 / WASM 项目 ZIP 托管 |
| 动效 | 轻量渐入、柔焦缩放、斜向揭幕、立体翻页，可单独关闭 | 字符聚合、参数调整、自定义导入、动画库 SDK 和测试工具 |

MCP 与后台遵循相同的功能权限。模型调用费用由你选择的服务商收取。详见[使用指南](docs/guide.md#页面管理)。

## 站点预览

以下截图来自运行中的示例站点，点击可查看大图。

| 读者看到的文章 | 站主使用的编辑器 |
| :---: | :---: |
| ![文章封面、正文与阅读目录](docs/assets/readme/article.webp) | ![同一篇文章的编辑界面、封面和大纲](docs/assets/readme/editor.webp) |
| **站点控制台** | **MCP 接入与授权** |
| ![文章趋势、分类分布和待审评论](docs/assets/readme/dashboard.webp) | ![为新令牌选择读取、编辑和发布等权限](docs/assets/readme/mcp.webp) |

<details>
<summary>查看 Agent 的 MCP 调用记录</summary>

![按时间查看 Agent 使用的工具、操作对象和执行结果](docs/assets/readme/calls.webp)

</details>

## 快速安装

使用 [生产 Compose](docker-compose.production.yaml) 时可设置 `KC_TAG=v3.1.0` 固定版本。首次安装请使用独立的空目录和数据卷。

从源码构建本地镜像需要 Linux amd64、Go 1.26、Node.js 24、pnpm 10.22、Just 和 Docker Compose。默认使用 SQLite 和本地媒体存储。

**1. 构建并启动。** 在源码根目录按[单容器部署](docs/guide.md#单容器部署)准备配置、构建镜像并启动。请将示例域名替换为你的 HTTPS 地址。需要修改代码时也可[分开启动前后端](docs/guide.md#本地开发)。

**2. 配置 HTTPS。** 先只允许自己访问，将域名反向代理到宿主机的 `http://127.0.0.1:3000`，保留原始 Host、Origin、Authorization 和 HTTPS 协议信息。

**3. 登录后台。** 打开 `https://你的域名/admin`。空库的初始用户名和密码均为 `KnowledgeCore`。**完成改密后再对外开放**，随后就可以写第一篇文章或连接 Agent。

新镜像内可用 `inkyla --help` 查看命令，也保留 `knowledge-core`。已有 V3 站点请沿用原安装目录、Compose 项目名和数据卷。

V2 站点请保留原程序和完整数据。V3 的[后台一键更新](docs/versioning.md#后台一键更新)仅适用于已安装的 V3 站点。

## 连接 Agent

以 Codex 为例，其他支持 Streamable HTTP 和 Bearer 令牌的客户端也可以连接站点的 `/api/v1/mcp`。

1. 在后台打开「AI 与 MCP → MCP 接入」（`/admin/ai/mcp`），开启远程 MCP 服务，为 Codex 新建一个只读令牌。令牌原文只显示一次，请立即保存。
2. 展开「Codex 接入配置」，将复制的内容加入 Codex 的 `config.toml`。在启动 Codex 的环境中设置 `KNOWLEDGE_CORE_MCP_TOKEN` 为令牌原文，重启客户端。
3. 发出第一条指令，在后台「调用详情」中查看执行记录。

> 读取我的博客控制台，告诉我已发布文章和草稿各有多少篇，再列出最近发布的五篇文章。没有文章就告诉我如何开始。

只读令牌也能读取草稿和私有附件，请仅交给可信客户端。需要写入时再单独勾选对应权限。例如制作作品页可先授权「页面编辑」，预览满意后再开放「页面发布」和「站点设置」。

## 文档导航

| 任务 | 入口 |
| --- | --- |
| 初次安装与日常使用 | [使用指南](docs/guide.md) · [MCP 操作示例](docs/guide.md#用-mcp-发布页面并配置站点) · [1Panel](deploy/1panel/README.md) · [媒体存储](docs/media-storage.md) |
| 版本与授权 | [Free 升级 Pro](docs/versioning.md#从-free-切换同版本-pro) · [备份和恢复](docs/backup-restore.md) · [v3.1.0 发行说明](docs/releases/v3.1.0.md) |
| 配置和排障 | [动态配置](docs/dynamic-config.md) · [可观测性](docs/observability.md) · [通知运维](docs/notification-operations.md) |
| 开发与数据 | [架构](docs/architecture.md) · [领域设计](docs/domain-design.md) · [数据库迁移](sql/migrate/README.md) · [前端](web/README.md) · [API 文档](api/swagger/docs/swagger.yaml) |
