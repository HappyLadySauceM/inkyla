# inkyla V3 · Español

[inkyla](../guide.md) · [Copias y restauración](../backup-restore.md) · [Notas de versión](../releases/v3.0.0.md)

## Instalar un sitio

V3 requiere una base vacía, una nueva carpeta de medios y un volumen de versiones independiente. Conserva V2, datos, claves, configuración y licencia. No hay importación directa.

[Linux amd64 · Docker](../../README.md) · [1Panel v2](../../deploy/1panel/README.md)

Extrae la plantilla oficial en la carpeta de aplicaciones locales, sincroniza y crea una instancia. Mantén privado el puerto. Restringe el acceso, configura un proxy inverso HTTPS y cambia la contraseña inicial en el panel.

- `knowledge-core-v3.Y.Z-1panel.tar.gz` → `/opt/1panel/resource/apps/local/inkyla-v3/`
- `https://blog.example.com` → `http://127.0.0.1:3000`
- `/admin` → `/admin/settings`

## Escribir y publicar

Activa los idiomas y elige el predeterminado. Elige una entrada, página estática o texto público. Guarda un borrador y publica la traducción. Retirar el original retira todas las traducciones. Puedes priorizar traducciones, incluir originales o limitarte al idioma actual.

- `/es/posts/hello`
- `/es/rss.xml`

Pro usa tu modelo. Elige módulos, idiomas y cuotas. Activa la traducción al publicar, en la primera visita, individualmente o en lotes. Se publica automáticamente al completarse. Si hay conflicto con ediciones manuales, se mantiene la versión previa. Comprueba los cargos antes de reintentar.

## Pro · SDK

Inicia sesión en el sitio con licencia y descarga el ejemplo y las herramientas. Valida el JSON en el navegador antes de importarlo.

`/motion-sdk` · `/motion-example.json` · `/motion-sdk/kit.zip` · `/motion-sdk.md`
