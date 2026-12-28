# inkyla V3 · Deutsch

[inkyla](../guide.md) · [Sicherung und Wiederherstellung](../backup-restore.md) · [Versionshinweise](../releases/v3.0.0.md)

## Neue Website installieren

V3 benötigt eine leere Datenbank, einen neuen Medienordner und ein eigenes Volume für Versionen. Bewahren Sie V2, Daten, Schlüssel, Konfiguration und Lizenz auf. Ein direkter Import ist nicht möglich.

[Linux amd64 · Docker](../../README.md) · [1Panel v2](../../deploy/1panel/README.md)

Entpacken Sie die offizielle Vorlage im lokalen App-Ordner. Synchronisieren Sie die Apps und erstellen Sie eine neue Instanz. Halten Sie den Port privat. Beschränken Sie den Zugriff, richten Sie einen HTTPS-Reverse-Proxy ein und ändern Sie das Startpasswort im Dashboard.

- `knowledge-core-v3.Y.Z-1panel.tar.gz` → `/opt/1panel/resource/apps/local/inkyla-v3/`
- `https://blog.example.com` → `http://127.0.0.1:3000`
- `/admin` → `/admin/settings`

## Schreiben und veröffentlichen

Aktivieren Sie Lesesprachen und wählen Sie den Standard. Wählen Sie einen veröffentlichten Beitrag, eine statische Seite oder einen öffentlichen Text. Speichern Sie den Entwurf und veröffentlichen Sie die Übersetzung. Beim Zurückziehen des Originals werden alle Übersetzungen zurückgezogen. Übersetzungen bevorzugen, Originale einbeziehen oder nur die aktuelle Sprache zeigen.

- `/de/posts/hello`
- `/de/rss.xml`

Pro nutzt Ihr Modell. Legen Sie Module, Sprachen und Kontingente fest. Start bei Veröffentlichung, Erstbesuch, einzeln oder im Stapel. Erfolgreiche Übersetzungen werden veröffentlicht. Bei manuellen Konflikten bleibt die vorige Version online. Vor erneutem Versuch Kosten prüfen.

## Pro · SDK

Melden Sie sich an der lizenzierten Website an und laden Sie Beispiel und Werkzeuge herunter. Prüfen Sie JSON vor dem Import im Browser.

`/motion-sdk` · `/motion-example.json` · `/motion-sdk/kit.zip` · `/motion-sdk.md`
