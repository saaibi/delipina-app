# Entrega automática de Delipiña a pruebas

El workflow `Entrega móvil de Delipiña` compila y firma las aplicaciones después de que `Verify` termine correctamente para un push a `main`. Solo carga Android a la prueba cerrada **Alpha** y distribuye iOS en el grupo interno **Pruebas Delipiña** de TestFlight. No crea versiones de producción ni envía la app al App Store.

También permite ejecución manual desde Actions → Entrega móvil de Delipiña → Run workflow, eligiendo ambas plataformas, Android o iOS. Se debe seleccionar `main`. Si Apple sigue procesando una compilación, reintentar la misma ejecución conserva su número y evita una segunda carga.

## Versiones y seguridad

Las versiones se calculan contando commits de `main` desde `52df434f8749c48cc31158b3f496d4aa89c2a820`: el primer commit posterior genera `1.0.25`, compilación `27`. Cada commit incrementa ambos números. No reescribir ese historial ni reutilizar manualmente los números reservados por Actions.

Los secretos pertenecen al entorno `delipina-release`, limitado a `main`. El workflow no recibe secretos desde pull requests o forks. No se publican claves ni certificados como artefactos. La firma de Android conserva la clave de carga original de Delipiña. iOS reutiliza el certificado de distribución del mismo equipo Apple y usa un perfil específico para `com.delipina.app`.

Google utiliza federación OIDC, sin una clave JSON de larga duración. La identidad debe limitarse al repositorio `saaibi/delipina-app`, la rama `main`, el entorno `delipina-release` y el archivo `.github/workflows/mobile.yml`. La cuenta de servicio solo necesita acceso a las pruebas de Delipiña en Play Console.

## Configuración en GitHub

Secretos del entorno:

| Nombre | Contenido |
| --- | --- |
| `ANDROID_GOOGLE_SERVICES` | `google-services.json` de Delipiña, Base64 |
| `IOS_GOOGLE_SERVICES` | `GoogleService-Info.plist` de Delipiña, Base64 |
| `ANDROID_UPLOAD_KEY` | JKS original de Delipiña, Base64 |
| `ANDROID_UPLOAD_PASSWORD` | Contraseña del JKS y de su clave |
| `ANDROID_UPLOAD_ALIAS` | Alias de carga de Delipiña |
| `APPLE_CERTIFICATE` | Certificado de distribución con clave privada, P12 en Base64 |
| `APPLE_CERTIFICATE_PASSWORD` | Contraseña del P12 |
| `APPLE_API_KEY` | Clave privada de App Store Connect |
| `APPLE_KEY_ID` | Identificador de esa clave |
| `APPLE_ISSUER_ID` | Issuer ID del equipo de App Store Connect |

Variables del entorno: `DELIPINA_PLAY_PROVIDER` (nombre completo del proveedor OIDC) y `DELIPINA_PLAY_SERVICE` (correo de la cuenta de servicio).

Los países de Alpha se administran únicamente desde Play Console, sin una lista fija en GitHub. El envío usa PATCH y compara la disponibilidad antes y después de actualizar la versión, incluidos el resto del mundo y la sincronización con producción. Si Google cambia esa configuración durante el envío, se descarta la edición sin publicarla. Agregar países en Play Console no requiere editar variables ni código.

La identidad OIDC de este repositorio utiliza el prefijo inmutable `repo:saaibi@13651110/delipina-app@1460679232`, seguido de `:environment:delipina-release`. Consultarlo con `gh api repos/saaibi/delipina-app/actions/oidc/customization/sub --jq .sub_claim_prefix` antes de recrear el proveedor; el formato antiguo sin IDs no autentica.

Variables del repositorio: `ANDROID_AUTOMATION_ENABLED` e `IOS_AUTOMATION_ENABLED`. Solo el valor literal `true` habilita cada plataforma. Cambiarlas a `false` pausa nuevas entregas sin alterar las versiones que ya están en las tiendas.

## Mantenimiento

- Renovar el certificado y el perfil antes de su vencimiento. El workflow valida que el perfil sea de Delipiña y corresponda al certificado importado; no crea certificados automáticamente.
- Mantener la declaración de cifrado ya registrada para Delipiña. La compilación conserva `ITSAppUsesNonExemptEncryption=false`, como las versiones existentes; reevaluar esta configuración si cambia el uso de cifrado de la app.
- Si Alpha contiene un borrador u otra entrega en curso, la automatización se detiene para conservarlo. Resolverlo en Play Console y reintentar.
- Un envío correcto a Alpha no elimina el tiempo de revisión de Google. Una carga correcta a Apple tampoco elimina su procesamiento.
- Para una entrega a producción hace falta un proceso separado y autorización expresa.

## Producción preparada, sin activar

`Producción manual de Delipiña (deshabilitada)` solo tiene disparador manual. Actualmente `PRODUCTION_AUTOMATION_ENABLED=false` y el entorno separado `delipina-production` no tiene credenciales. La identidad de pruebas de Google no puede publicar en producción ni autenticar este segundo workflow.

Cuando Google apruebe el acceso y se autorice publicar, configurar en ese entorno una identidad distinta con acceso a producción de Delipiña y sus variables `DELIPINA_PLAY_PRODUCTION_PROVIDER` / `DELIPINA_PLAY_PRODUCTION_SERVICE`. Para Apple, configurar sus secretos de App Store Connect y completar primero la ficha de la versión con sus capturas. Solo entonces habilitar la variable del repositorio y lanzar manualmente el workflow, indicando la versión, número de compilación probado y `PUBLICAR DELIPINA`.

Android promueve el bundle que ya esté en Alpha, sin recompilar ni cambiar su firma, y también comprueba que se conserven los países de producción. Apple usa la compilación ya procesada en TestFlight, envía la ficha preparada a revisión y conserva la publicación final manual después de la aprobación. Los borradores y envíos ajenos se conservan. El entorno requiere aprobación del propietario en GitHub. No se ha ejecutado este flujo contra producción.

Referencias: [GitHub OIDC en Google Cloud](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines), [cifrado de compilaciones en Apple](https://developer.apple.com/documentation/appstoreconnectapi/build/attributes-data.dictionary).
