# inkyla V3 · Português

[inkyla](../guide.md) · [Backup e restauração](../backup-restore.md) · [Notas da versão](../releases/v3.0.0.md)

## Instalar um site

A V3 requer um banco vazio, uma nova pasta de mídia e um volume de versões separado. Guarde a V2, dados, chaves, configurações e licença. Não há importação direta.

[Linux amd64 · Docker](../../README.md) · [1Panel v2](../../deploy/1panel/README.md)

Extraia o modelo oficial na pasta de aplicativos locais, sincronize e crie uma instância. Mantenha a porta privada. Restrinja o acesso, configure um proxy reverso HTTPS e altere a senha inicial no painel.

- `knowledge-core-v3.Y.Z-1panel.tar.gz` → `/opt/1panel/resource/apps/local/inkyla-v3/`
- `https://blog.example.com` → `http://127.0.0.1:3000`
- `/admin` → `/admin/settings`

## Escrever e publicar

Ative os idiomas e selecione o padrão. Escolha um artigo, página estática ou texto público. Salve um rascunho e publique a tradução. Retirar o original retira todas as traduções. Priorize traduções, inclua originais ou limite ao idioma atual.

- `/pt/posts/hello`
- `/pt/rss.xml`

O Pro usa seu modelo. Escolha módulos, idiomas e cotas. Execute ao publicar, na primeira visita, individualmente ou em lote. A publicação é automática após o sucesso. Em conflitos com edições manuais, a versão anterior permanece disponível. Confira as cobranças antes de tentar novamente.

## Pro · SDK

Entre no site licenciado e baixe o exemplo e as ferramentas. Valide o JSON no navegador antes de importar.

`/motion-sdk` · `/motion-example.json` · `/motion-sdk/kit.zip` · `/motion-sdk.md`
