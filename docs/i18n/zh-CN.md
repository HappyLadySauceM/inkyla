# inkyla V3 · 简体中文

[inkyla](../guide.md) · [备份与恢复](../backup-restore.md) · [版本说明](../releases/v3.0.0.md)

## 新站安装

V3 必须使用空库、新媒体目录和独立版本卷。保留 V2 的程序、数据、密钥、配置和许可，无法直接导入。

[Linux amd64 · Docker](../../README.md) · [1Panel v2](../../deploy/1panel/README.md)

将正式模板解压到本地应用目录，同步后新建实例。不要公开容器端口。先限制访问，配置 HTTPS 反向代理，进入管理页修改初始密码。

- `knowledge-core-v3.Y.Z-1panel.tar.gz` → `/opt/1panel/resource/apps/local/inkyla-v3/`
- `https://blog.example.com` → `http://127.0.0.1:3000`
- `/admin` → `/admin/settings`

## 写作与发布

启用阅读语言并选择默认值。选中公开文章、静态页面或站点文案，保存译文草稿后单独发布。撤回原文会撤回全部译文。缺译时默认优先译文，也可补入原文或仅显示当前语言。

- `/zh-CN/posts/hello`
- `/zh-CN/rss.xml`

Pro 使用站长自备模型。选定模块、语言与额度后按发布、首访、单项或批量触发。成功即公开，人工修订冲突时保留旧译文。重试前核实费用。

## Pro · SDK

在已授权的站点登录，下载示例与工具包。在浏览器中验证 JSON 后再导入。

`/motion-sdk` · `/motion-example.json` · `/motion-sdk/kit.zip` · `/motion-sdk.md`
