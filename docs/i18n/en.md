# inkyla V3 · English

[inkyla](../guide.md) · [Backup and recovery](../backup-restore.md) · [Release notes](../releases/v3.0.0.md)

## Install a new site

Use an empty database, a new media directory and a separate releases volume for V3. Keep your V2 installation, data, keys, configuration and license. Direct import is unavailable.

[Linux amd64 · Docker](../../README.md) · [1Panel v2](../../deploy/1panel/README.md)

Extract the official template in the local apps directory, sync and create a new instance. Keep the container port private. Restrict access, set up an HTTPS reverse proxy and change the initial password in the dashboard before opening the site.

- `knowledge-core-v3.Y.Z-1panel.tar.gz` → `/opt/1panel/resource/apps/local/inkyla-v3/`
- `https://blog.example.com` → `http://127.0.0.1:3000`
- `/admin` → `/admin/settings`

## Write and publish

Enable reading languages and choose a default. Select a published post, static page or site label. Save a translation draft, then publish it separately. Withdrawing the source withdraws every translation. Prefer translations by default, include originals or restrict results to the current language.

- `/en/posts/hello`
- `/en/rss.xml`

Pro uses your own model. Choose modules, languages and quotas. Trigger on publication, on first visit, individually or in batches. Success publishes automatically. Manual conflicts keep the previous translation live. Check charges before retrying.

## Pro · SDK

Sign in to the licensed site and download the example and toolkit. Validate JSON in your browser before importing.

`/motion-sdk` · `/motion-example.json` · `/motion-sdk/kit.zip` · `/motion-sdk.md`
