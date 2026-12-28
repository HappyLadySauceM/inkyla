# inkyla V3 · Français

[inkyla](../guide.md) · [Sauvegarde et restauration](../backup-restore.md) · [Notes de version](../releases/v3.0.0.md)

## Installer un site

Utilisez une base vide, un nouveau dossier média et un volume de versions dédié à V3. Conservez V2, les données, les clés, la configuration et la licence. L’import direct est impossible.

[Linux amd64 · Docker](../../README.md) · [1Panel v2](../../deploy/1panel/README.md)

Décompressez le modèle officiel dans le dossier des applications locales, synchronisez et créez une instance. Gardez le port privé. Limitez les accès, configurez un proxy inverse HTTPS et changez le mot de passe initial dans le tableau de bord.

- `knowledge-core-v3.Y.Z-1panel.tar.gz` → `/opt/1panel/resource/apps/local/inkyla-v3/`
- `https://blog.example.com` → `http://127.0.0.1:3000`
- `/admin` → `/admin/settings`

## Écrire et publier

Activez les langues et choisissez celle par défaut. Sélectionnez un article, une page statique ou un texte public. Enregistrez le brouillon puis publiez la traduction. Retirer la source retire toutes les traductions. Privilégiez les traductions, incluez les originaux ou affichez uniquement la langue actuelle.

- `/fr/posts/hello`
- `/fr/rss.xml`

Pro utilise votre modèle. Choisissez modules, langues et quotas. Lancez à la publication, à la première visite, par élément ou par lot. Publication automatique en cas de succès. En cas de conflit manuel, la version précédente reste en ligne. Vérifiez la facturation avant de réessayer.

## Pro · SDK

Connectez-vous au site sous licence et téléchargez l’exemple et les outils. Validez le JSON dans le navigateur avant l’import.

`/motion-sdk` · `/motion-example.json` · `/motion-sdk/kit.zip` · `/motion-sdk.md`
