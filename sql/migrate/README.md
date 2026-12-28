# 数据库迁移

迁移程序位于 [`main.go`](main.go)，按数字版本顺序执行 `sql/migrations/` 下的递归 SQL 文件。它使用数据库配置建立独立 PostgreSQL 连接，以会话级 advisory lock 保证迁移互斥，并在 `schema_migrations` 中记录版本和 SHA-256 校验和。每份迁移在独立事务中执行。

迁移名称必须符合 `NNN_name.sql` 格式，例如 `sql/migrations/identity/001_users.sql`。编号必须唯一；程序拒绝空文件和非法文件名。已执行迁移的内容不可修改。更新数据库结构时请新增后续迁移。

V3 首次安装请准备专属空库，设置 `database.driver: postgres`，核对数据库名称、角色、连接地址和 TLS。示例配置默认使用 SQLite，以下本地 PostgreSQL 示例通过环境变量显式覆盖驱动。已有站点请保留原配置。**从 V3 完整归档恢复时，不要对目标空库执行这些初始化命令。**

Windows：

```powershell
Copy-Item configs/config-example.yaml configs/config.yaml
docker compose up -d postgres redis
$env:KNOWLEDGE_CORE_DATABASE_DRIVER = "postgres"
.\sql\migrate.ps1 -config configs/config.yaml
```

Linux / macOS：

```bash
cp configs/config-example.yaml configs/config.yaml
docker compose up -d postgres redis
KNOWLEDGE_CORE_DATABASE_DRIVER=postgres bash ./sql/migrate.sh --config configs/config.yaml
```

迁移命令独立加载 PostgreSQL 配置，不依赖 API 命令或其他配置域。环境变量 `KNOWLEDGE_CORE_DATABASE_*` 覆盖 YAML 中的数据库设置；迁移 CLI 接受 `--config` 与 `--dir`，不接受 API 服务 Flags。迁移操作设有 15 分钟执行期限，并在中断退出前释放 advisory lock。

## PostgreSQL 集成测试

`go test ./...` 不要求外部数据库。需要运行迁移器的 PostgreSQL 集成用例时，将 `KNOWLEDGE_CORE_MIGRATION_TEST_DSN` 指向专用测试数据库。测试会创建随机临时 schema，并在结束时删除该 schema；该连接串只能指向可创建和删除测试 schema 的数据库，不要指向生产环境。

## SQLite 与 PostgreSQL 的最终结构

SQLite 由服务启动执行 `sql/sqlite/` 内嵌脚本，所有待应用脚本及迁移记录在一个立即写事务中提交。
失败时整个批次回滚；允许修复失败原因后重试，已应用脚本校验和不能修改。PostgreSQL 保留逐脚本事务、
独立迁移命令和会话锁，不改变两条迁移历史的编号。

| 逻辑结构 | SQLite | PostgreSQL |
| --- | --- | --- |
| 身份、组织、通知基础表 | `001_foundation` | `001_identity`、`002_organizations`、`003_notification_outbox` |
| 聚合版本、所有权、层级及租约约束 | 已纳入 `001_foundation` | `005_ddd_boundaries` |
| 执行关联字段 | 已纳入 `001_foundation` | `006_observability` |
| 博客文章、版本、提案与站点 | `002_content` | `007_content` |
| 提案审核元数据 | `004_content_review` | `008_content_review` |
| 非整数主键非空 | `003_primary_identity` 的插入/更新触发器 | 原生 PRIMARY KEY 非空约束 |

[SQLite rowid 表的非整数 PRIMARY KEY 不自动禁止 NULL](https://www.sqlite.org/lang_createtable.html)。新增迁移先拒绝已有非法主键，再增加保护，
不重建或改写历史表。发现非法数据时迁移失败，需排查数据来源并修复，不能绕过校验。

当前真实迁移测试比较全部业务表和列；两种后端均验证主键非空、outbox 尝试次数上下限、发送租约和
单行站点约束。延迟所有权外键在提交时拒绝缺失所有者并完整回滚；原有组织测试验证复合外键、所有权和成员分配；不以类型名相同作为兼容要求。
SQLite 的 `uuid`、`char(64)` 为类型亲和声明，不等同 PostgreSQL 的 UUID/定长类型校验，格式仍由领域输入校验负责。
`datetime` 与 `timestamptz` 的测试以实际时间点为准，使用非 UTC 输入和微秒精度往返，不要求返回时区名称一致。

SQLite 迁移失败、校验和漂移、取消备份清理及备份恢复测试无需外部服务。
表列对照与约束测试位于 `cmd/app/assembly/schema_integration_test.go`，PG 使用
`KNOWLEDGE_CORE_NOTIFICATION_TEST_DSN`；迁移器测试使用 `KNOWLEDGE_CORE_MIGRATION_TEST_DSN`。
两个地址均只允许指向隔离的一次性测试库；没有配置时 PG 测试明确跳过，不算通过。

SQLite 连接层保留驱动的 context 接口，并在失败 COMMIT 后执行 ROLLBACK，防止延迟外键错误让
未结束事务的连接回到池中；回滚也失败时标记连接无效，交由 `database/sql` 丢弃。

连接使用 [SQLite file URI](https://www.sqlite.org/uri.html) 对路径中的百分号、空格及井号转义，
Windows 驱动器路径使用 `/X:/` 形式。双方言延迟所有权校验依据
[SQLite 延迟外键](https://www.sqlite.org/foreignkeys.html#fk_deferred) 的提交行为验证。

## V3 迁移清单

在项目根目录运行 `go run ./tools/migrationhash` 核对两套 Atlas 清单。新增 SQL 后，先审查数字顺序、数据兼容性和恢复策略，再执行 `go run ./tools/migrationhash -write`。把 SQL 和对应的 `atlas.sum` 一并交付。PostgreSQL 的目录按数字编号跨领域排序，需使用项目命令生成清单。SQLite 清单统一使用 LF 换行。

迁移程序用内嵌清单校验本次将执行的全部 SQL，再对照数据库中已应用的历史。未知记录、缺口、校验和不符都会停止迁移。不要通过重算清单覆盖已应用的变更。恢复旧实例时请使用与备份匹配的程序和密钥，在空环境核对后切换。

### V3 版本边界与后台更新

V3 没有从 V2 原地升级或直接导入 V2 备份的入口。保留 V2 的数据库、媒体、版本卷、配置、授权文件和原密钥，在独立环境安装 V3。PostgreSQL 迁移器在新建的 `schema_migrations` 中设置 `baseline_major`，用于区分中断的 V3 初始化和旧迁移记录。不要手工添加标记、改写校验和或删除记录来绕过检查。

[托管更新](../../docs/versioning.md#后台一键更新) 先创建包含媒体字节的[离线归档](../../docs/backup-restore.md)，并核对原库迁移记录。Free 同版换为 Pro 时，两套数据库的 SQL 文件路径和内容摘要都必须完全一致。更新到更高版本时，旧脚本须保持不变，允许追加新脚本。候选 SQLite 在启动时应用迁移。PostgreSQL 需要新迁移时由启动器运行候选包内的 `api/migrate`，数据库角色需具备相应权限。

PostgreSQL 每个脚本独立提交。后续脚本失败时，前面已提交的脚本仍然生效。先保留数据库、归档和任务状态，检查实际迁移记录。禁止直接用旧程序访问已迁移的数据库。需要恢复时，在独立空库和空媒体后端使用与备份匹配的程序执行 `restore`。
