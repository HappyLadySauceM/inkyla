# inkyla V3 · 繁體中文

[inkyla](../guide.md) · [備份與復原](../backup-restore.md) · [版本說明](../releases/v3.0.0.md)

## 安裝新站

V3 需要空白資料庫、全新媒體目錄和獨立版本卷。保留 V2 程式、資料、金鑰、設定與授權，無法直接匯入。

[Linux amd64 · Docker](../../README.md) · [1Panel v2](../../deploy/1panel/README.md)

將正式範本解壓縮到本機應用程式目錄，同步並建立新執行個體。請勿公開容器連接埠。先限制存取、設定 HTTPS 反向代理，再進入管理頁變更初始密碼。

- `knowledge-core-v3.Y.Z-1panel.tar.gz` → `/opt/1panel/resource/apps/local/inkyla-v3/`
- `https://blog.example.com` → `http://127.0.0.1:3000`
- `/admin` → `/admin/settings`

## 寫作與發佈

啟用閱讀語言並選擇預設值。選取公開文章、靜態頁面或文案，先儲存草稿再發佈。撤回原文時所有譯文一同撤回。預設優先譯文，也可補入原文或只顯示目前語言。

- `/zh-TW/posts/hello`
- `/zh-TW/rss.xml`

Pro 使用站長自備模型。選擇模組、語言與額度後可透過發佈、首訪、單項或批次觸發。成功即公開。人工修訂衝突時保留舊譯文。重試前先核對費用。

## Pro · SDK

登入已授權的站點，下載範例和工具包。先在瀏覽器驗證 JSON 再匯入。

`/motion-sdk` · `/motion-example.json` · `/motion-sdk/kit.zip` · `/motion-sdk.md`
