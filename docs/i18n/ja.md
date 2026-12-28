# inkyla V3 · 日本語

[inkyla](../guide.md) · [バックアップと復元](../backup-restore.md) · [リリースノート](../releases/v3.0.0.md)

## 新規インストール

V3 には空のデータベース、新しいメディアディレクトリと専用のバージョン用ボリュームを使います。V2 のプログラム、データ、鍵、設定、ライセンスは保管してください。直接取り込みはできません。

[Linux amd64 · Docker](../../README.md) · [1Panel v2](../../deploy/1panel/README.md)

公式テンプレートをローカルアプリのディレクトリに展開し、同期して新規作成します。ポートを非公開にし、アクセスを制限して HTTPS リバースプロキシを設定します。管理画面で初期パスワードを変更してから公開します。

- `knowledge-core-v3.Y.Z-1panel.tar.gz` → `/opt/1panel/resource/apps/local/inkyla-v3/`
- `https://blog.example.com` → `http://127.0.0.1:3000`
- `/admin` → `/admin/settings`

## 執筆と公開

閲覧言語と既定の言語を選びます。公開記事、静的ページやサイトの文言を選び、翻訳の下書きを保存してから公開します。原文を取り下げると全翻訳も非公開になります。翻訳優先、原文を含める、現言語のみのいずれかを選べます。

- `/ja/posts/hello`
- `/ja/rss.xml`

Pro では自分のモデルを使い、対象、言語、上限を設定します。公開時、初回訪問、個別、一括で実行します。成功時は自動公開、手動修正の競合時は以前の翻訳を維持します。再試行前に料金を確認してください。

## Pro · SDK

認証済みのサイトにログインし、サンプルとツールを取得します。ブラウザーで JSON を確認してから取り込みます。

`/motion-sdk` · `/motion-example.json` · `/motion-sdk/kit.zip` · `/motion-sdk.md`
