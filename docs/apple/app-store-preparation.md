# Delipiña: preparación para Apple

Estado: registro creado y verificado en App Store Connect el 23 de diciembre de 2026. Delipiña iOS 1.0 figura como **Prepare for Submission**. La compilación **1.0 (1)** se subió correctamente desde el Organizador de Xcode. Procesada y visible en TestFlight con estado **Ready to Submit**. La declaración de cifrado se guardó con autorización del titular, indicando que por ahora no se distribuirá en Francia. No se ha enviado a App Review.

## Registro confirmado en Apple

- Ficha: https://appstoreconnect.apple.com/apps/6851427403/distribution
- Apple ID de la app: `6851427403`
- Equipo: Saaibi Florez (`FJD6DR78JV`)
- Plataforma: iOS
- Nombre: Delipiña
- Idioma principal: español (México), la variante latinoamericana disponible en App Store Connect.
- Bundle ID explícito registrado: `com.delipina.app`
- SKU: `DELIPINA-IOS`
- Versión inicial de la ficha: 1.0
- No se han creado claves ni certificados; Sign in with Apple y push siguen pendientes de configuración.

Los siguientes textos permanecen como propuesta local; no se han completado las declaraciones de privacidad ni enviado la app a revisión.

## Ficha propuesta

- Nombre: Delipiña
- Subtítulo: Pedidos y entregas de tu negocio
- Idioma principal: español
- Categoría propuesta: Negocios
- Identificador del paquete existente: `com.delipina.app`
- Palabras clave: piña,pedidos,entregas,negocios,cartera,inventario
- Texto promocional: Organiza tus pedidos, consulta tus entregas y lleva el control de las compras y la cartera de tu negocio con Delipiña.

### Descripción

Delipiña conecta los pedidos de los clientes con la preparación y las entregas del negocio.

Crea pedidos con productos, presentaciones y horarios de entrega. Consulta su estado, programa pedidos frecuentes y administra las sucursales de tu negocio.

Según los permisos de tu cuenta, puedes gestionar la preparación en planta, los recorridos de entrega, los cobros y abonos con comprobantes, el catálogo y las existencias. Los perfiles administrativos también cuentan con análisis del negocio y trazabilidad.

Los módulos disponibles dependen del perfil y de la configuración del negocio. El seguimiento de ubicación se utiliza durante las entregas; los permisos se solicitan cuando corresponda.

## Datos que deben completarse con el titular

- Cuenta de Apple verificada: Saaibi Florez. El equipo ya está configurado en el proyecto; falta completar y validar la firma de distribución.
- Contacto de soporte y contacto privado para revisión.
- URL de soporte y política de privacidad general de Delipiña. Las páginas actuales de mapas no sustituyen la política completa de la aplicación.
- Países de distribución, precio y clasificación por edad mediante el cuestionario de Apple.
- Capturas reales de iPhone y, si se distribuye para iPad, las de iPad.

## Requisitos técnicos pendientes antes de enviar

1. Equipo `FJD6DR78JV` e identificador `com.delipina.app` configurados. Hay una identidad Apple Development visible; faltan archivo firmado y validación de distribución.
2. Transporte autenticado de iOS preparado con puente nativo al servidor publicado y sesión en Keychain. Pendiente la compilación nativa y la prueba real de sesión, pedidos y adjuntos.
3. Cliente OAuth de iOS creado y selector nativo de Google integrado en el código, sin usar el flujo web dentro de WKWebView. Falta validar el retorno y el acceso en un iPhone firmado.
4. Añadir una opción equivalente de acceso con las garantías de privacidad de la regla 4.8, previsiblemente Sign in with Apple. El ingreso actual permite crear clientes nuevos con una cuenta Google; no se debe asumir la excepción de cuentas empresariales existentes.
5. Ofrecer la solicitud de eliminación de cuenta desde la app, dado que permite crear cuentas. El borrado administrativo actual no sustituye esa opción para el titular.
6. Configurar APNs, las capacidades y el registro de dispositivos iOS antes de ofrecer push en iPhone. Firebase configurado para Android no configura APNs automáticamente.
7. Revisar los manifiestos de privacidad de la app y de todas sus dependencias, los motivos de uso de APIs y las declaraciones de datos en App Store Connect según la implementación final.
8. Validar cámara, comprobantes, adjuntos, sesión, notificaciones y geolocalización en un iPhone real. Las descripciones de permisos ya están en Info.plist.
9. Preparar acceso de revisión que permita probar los perfiles necesarios, con datos de demostración separados de los datos reales; nunca enviar credenciales personales.
10. Crear un archivo firmado, validar, subir a App Store Connect y comprobar que termina el procesamiento. Después distribuir en TestFlight antes de solicitar revisión pública.

## Privacidad: inventario para completar la declaración

La implementación utiliza nombre, correo e imagen de perfil; direcciones y coordenadas de sucursales; ubicación de mensajeros durante reparto; pedidos, saldos, abonos y comprobantes; identificadores de dispositivos para notificaciones. Revisar finalidad, vinculación a identidad, retención y proveedores para cada dato. No declarar ausencia de recopilación de datos ni marcar respuestas sin validarlas con la implementación final.

## Referencias oficiales

- https://developer.apple.com/app-store/review/guidelines/
- https://developer.apple.com/help/app-review/before-submitting-for-review/complete-review/
- https://capacitorjs.com/docs/ios/deploying-to-app-store
- https://capacitorjs.com/docs/ios/privacy-manifest

La sincronización de Capacitor y una compilación sin firma no equivalen a una app funcional validada ni a una versión admitida por Apple.

## Verificación local de esta preparación

- Compilación web: correcta.
- Sincronización Capacitor iOS: correcta.
- Info.plist: validado con `plutil`; incluye idioma español y motivos para cámara, fotos y ubicación.
- Compilación iOS Release sin firma: no completada. Xcode no pudo ejecutar el entorno aislado de manifiestos Swift (`sandbox_apply: Operation not permitted`). No hay archivo firmado ni IPA generado.
- App Store Connect: sesión verificada; App ID y ficha de Delipiña creados correctamente en el equipo Saaibi Florez. Estado Prepare for Submission confirmado después de recargar el listado de apps.

## Avance del acceso nativo para TestFlight

- Cliente OAuth de Google para iOS creado con autorización del titular en `delipina-app-2026`, asociado al bundle y equipo registrados. Configuración pública incorporada en Info.plist, incluido el esquema de retorno; no se generó una clave secreta de servidor.
- Google Sign-In iOS 10.1.0 agregado al proyecto mediante Swift Package Manager.
- Puente `DelipinaNativePlugin` preparado para solicitudes exclusivamente al servidor HTTPS de Delipiña. Conserva la sesión en Keychain, no expone la cookie a JavaScript, bloquea redirecciones y conserva la clave de idempotencia de pedidos.
- Selector nativo de Google, retorno al SceneDelegate, cierre de sesión, imágenes de catálogo y vista de comprobantes integrados en el código de iOS.
- La app empaquetada utiliza el puente nativo y actualización periódica de datos; el navegador conserva su transporte y Socket.IO.
- Equipo de firma configurado: `FJD6DR78JV`. ExportOptions para App Store Connect preparado en `ios/ExportOptions.plist`.
- La interfaz, cuatro pruebas de regresión, sintaxis Swift y los plist pasaron. `python3 scripts/ios-preflight.py` valida la configuración pública. Esto no sustituye una compilación nativa ni una prueba de acceso real.
- La comprobación actual con `--signing` encuentra una identidad Apple Development visible en el llavero. No se ha validado un certificado o perfil de distribución para esta app. Xcode CLI sigue detenido por `sandbox_apply: Operation not permitted` al resolver manifiestos Swift. El control de Xcode desde la herramienta de escritorio agotó el tiempo de espera en dos intentos.
- No hay archive firmado, IPA ni build cargado a TestFlight. Es necesario abrir `ios/App/App.xcodeproj` en Xcode, comprobar la cuenta de Apple, seleccionar el equipo y resolver dependencias/compilación con la sesión local.
- Google muestra el consentimiento en modo de pruebas: solo podrán acceder las cuentas de prueba autorizadas. Debe verificarse la lista antes de invitar a testers de iPhone.
- Push iOS/APNs y Sign in with Apple siguen pendientes. La interfaz de notificaciones de iPhone muestra que está pendiente y no intenta registrar un token Android. La revisión pública aún requiere completar estos puntos y la eliminación de cuenta desde la app.

## Primera compilación enviada a Apple

- Archive real de Delipiña confirmado en el Organizador: 1.0 (1), bundle `com.delipina.app`, equipo `FJD6DR78JV`, arquitectura arm64.
- Comprobados en el paquete: cliente Google de iOS, cliente del servidor, esquema de retorno y recursos web.
- La exportación por CLI falló porque el entorno no permite leer las credenciales del servicio de llavero de Xcode. La verificación local `codesign` también devolvió un error de confianza; no se cambiaron ajustes de confianza ni se desactivó la validación.
- Se completó la distribución mediante el Organizador de Xcode usando App Store Connect. Resultado visible: **App upload complete: App 1.0 (1) uploaded** y estado **Uploaded to Apple**.
- En la primera comprobación posterior, TestFlight todavía no mostraba builds. La subida está confirmada, pero falta que Apple termine el procesamiento y revisar cualquier condición de cumplimiento o distribución a testers.
- Sign in with Apple, APNs, eliminación de cuenta y revisión pública siguen pendientes; no se ha declarado la app lista para publicar en App Store.

## Procesamiento confirmado en TestFlight

- Apple muestra iOS 1.0, build 1. Enlace: https://appstoreconnect.apple.com/teams/3236e1b1-4cc5-4bf6-82c6-9cb2c51030c7/apps/6851427403/testflight/ios/44d2ddab-02d0-4cc7-ba5d-fa332b2fed03
- Estado observado: Missing Compliance. El paquete contiene SQLCipher; no se ha marcado que únicamente incorpora el cifrado de Apple.
- Declaración preparada como algoritmos estándar fuera del sistema operativo. El siguiente paso pregunta si la app se distribuirá en Francia. Pendiente confirmación del titular; todavía no se guardó esa declaración.
- Referencia oficial: https://developer.apple.com/help/app-store-connect/reference/app-information/export-compliance-documentation-for-encryption
- Todavía no se han creado grupos ni enviado invitaciones a testers.

## Declaración de cifrado completada

El titular autorizó guardar la declaración de algoritmos estándar y responder **No** a distribución en Francia. Se guardó en App Store Connect y se comprobó que build 1 cambió de **Missing Compliance** a **Ready to Submit**, con 90 días de vigencia mostrados por Apple. No se modificó la lista de países de venta ni se enviaron invitaciones: la respuesta corresponde a la declaración de cifrado del build. La app todavía no está publicada en App Store ni enviada a revisión pública. El siguiente paso es configurar los grupos y testers autorizados.


### Inicio de sesión nativo con Apple — compilación 1.0 (2)

Se agregó AuthenticationServices al puente iOS, el entitlement de Sign in with Apple y el botón en login. La capacidad ya figura habilitada en el App ID `com.delipina.app` del equipo `FJD6DR78JV`; no se cambió en el portal. El servidor verifica tokens con las claves públicas oficiales de Apple, audiencia fija, emisor, vigencia y nonce aleatorio de cinco minutos consumido en una transacción. Las claves públicas se mantienen en caché; no se requiere una clave privada para esta validación nativa.

La migración 034 incorpora el identificador Apple único y los retos temporales, dentro del schema de Delipiña. Las cuentas nuevas usan rol cliente. Las cuentas existentes se vinculan desde Ajustes generales con sesión autenticada; se rechaza la unión automática por coincidencia de email y la vinculación de un identificador ya asociado a otro usuario. La depuración de usuarios también retira el identificador Apple.

Validación: 93 pruebas en base temporal aprobadas, incluidas firma, audiencia, nonce, expiración, correo relay, registro, reingreso, replay, vinculación y usuario inactivo. Compilación web y TypeScript aprobadas. Pendiente confirmar compilación nativa firmada, subir build 2 y probar con una cuenta Apple en iPhone. El build 1 que ya está en TestFlight no contiene este cambio. No se habilitó Apple web/Android ni APNs.


La misma compilación incorpora navegación inferior flotante compartida por iOS/Android. El AppBar nativo queda fijo con espacio para la zona segura; el viewport permite `viewport-fit=cover` y iOS usa `contentInset=never` para no duplicar el ajuste del sistema. Se revisó la cabecera, el menú de perfil y la barra inferior en una vista de navegador de 390 píxeles. Falta comprobar los insets físicos en un iPhone y Android reales.


La compilación nativa 1.0 (2) se archivó correctamente desde Xcode con AuthenticationServices. Durante la preparación de navegación se detectó una distribución del build 2 en curso; los ajustes de navegación se entregarán en build 3 para distinguir los paquetes. La verificación HTTPS en producción confirmó que el reto Apple existe y rechaza credenciales inválidas. Sigue pendiente una autenticación Apple real con el dispositivo del titular.


Xcode confirmó `App 1.0 (3) uploaded` a las 21:01 (Bogotá) del 23/12/2026. Se verificó el archivo firmado: build 3, entitlement de Apple, viewport seguro, barra flotante y configuración `contentInset=never` incluidos. Render está live en `fcb3e2c`. El build 2 quedó Testing con un grupo interno y notas de prueba; se conservó la respuesta de cifrado estándar y sin Francia previamente autorizada. Build 3 aún estaba Processing al iniciar esta comprobación; las pruebas reales de Apple Login y zona segura continúan pendientes del iPhone del usuario.


Confirmación final: build 3 procesado, declaración completada con la misma respuesta sin Francia y estado **Testing** en el grupo interno **Pruebas Delipiña** (1 tester). Se guardaron instrucciones para probar Apple Login, vinculación, cabecera, navegación flotante y orientación. No se añadieron testers ni se modificaron sus permisos. La prueba funcional con la cuenta Apple y el iPhone real sigue pendiente del usuario.


### Mapas y Firebase iOS — build 4

Se registró Delipiña iOS en Firebase `delipina-app-2026`, bundle `com.delipina.app`, y se integró FirebaseMessaging 13.3.0 por Swift Package Manager. La configuración pública del SDK se reconstruyó localmente a partir del App ID mostrado por Firebase y la clave iOS autogenerada mostrada por Google Cloud, porque la descarga del plist no fue entregada por el navegador integrado. El archivo se conserva excluido de Git. Push Notifications figura habilitado en Apple. Se creó la clave APNs `L65NTAG7F8`, producción, limitada al tópico `com.delipina.app`; la descarga figura completada en Apple pero no se localizó el archivo `.p8`. **No se ha cargado esa clave en Firebase y las push iOS no están listas para entrega real.** Hay que recuperar la descarga o, con confirmación del propietario, revocar y reemplazar la clave. No se reutilizaron claves de otras aplicaciones.

El puente iOS solicita permisos, registra APNs/FCM y renueva el token. El servidor conserva plataforma por dispositivo (migración 035), mantiene Android data-only y entrega a iOS alertas APNs con cliente, horario, estado, badge y collapse ID estable. Al tocar se abre el aviso; las acciones Aceptar/Rechazar se validan en el servidor con rol, pedido y revisión. Al cerrar sesión se deshabilita el dispositivo y se limpian avisos nativos.

Los mapas de iOS se alojan dentro de un frame HTTPS del dominio de Delipiña para que la clave web mantenga sus restricciones de dominio. El frame recibe únicamente la clave pública de navegador y los datos del mapa, sin cookies de sesión ni tokens de acceso. El intercambio comprueba origen, ventana e ID aleatorio; las coordenadas se validan antes de guardarse. Solo la página de mapas admite el frame nativo; las demás páginas conservan X-Frame-Options. Se probó en localhost:3007 la carga, búsqueda y selección de Plaza de Mercado San Francisco y la devolución de coordenadas a la aplicación. La prueba física en iPhone queda pendiente.

Validación: 95 pruebas aprobadas con base temporal, TypeScript/build web y análisis sintáctico Swift. El build 4 requiere compilación y firma real antes de distribuirse. La web se publica mediante GitHub/Render; no se envían notificaciones sintéticas a clientes para verificar credenciales.


El archivo nativo 1.0 (4) se generó correctamente en Xcode. Se inició su distribución interna para probar mapas. La falta de la clave APNs mantiene apagado el transporte iOS mediante `FIREBASE_IOS_PUSH_READY` (por defecto false): se rechaza el registro iOS y no se envían mensajes iOS hasta habilitarlo tras verificar la carga en Firebase. Android conserva su funcionamiento. El archivo de configuración pública Firebase está presente localmente y excluido de Git; solo queda pendiente recuperar/cargar el `.p8` y probar una entrega real.


Estado al cerrar esta etapa: build 1.0 (4), UUID `4460f7ad-35ff-40fc-adcb-c660f4f78243`, subido y procesado; estado **Testing** en el grupo interno Pruebas Delipiña. Se guardaron notas de prueba que indican que el envío push aún no está activado. Se mantuvo cifrado estándar y sin Francia, conforme a la autorización existente. El propietario autorizó revocar la clave APNs sin archivo `L65NTAG7F8`; se confirmó su revocación y se creó el reemplazo **KGN643823R**, nombre Delipina Push Production, producción y un solo tópico com.delipina.app. El reemplazo **no se ha descargado aún**. Chrome está siendo utilizado y el control automático se interrumpió; se requiere guardar la descarga única desde Chrome en `work/private` (fuera del repositorio) para cargarla posteriormente en Firebase. `FIREBASE_IOS_PUSH_READY` sigue sin habilitarse. No se tocaron las claves de Thun ni La Playita.


### 23 diciembre 2026: APNs conectado y acceso web preparado

- Clave APNs de producción `KGN643823R` cargada y verificada en Firebase para `com.delipina.app`, equipo `FJD6DR78JV`. La anterior `L65NTAG7F8` fue revocada antes de su uso.
- Render tiene `FIREBASE_IOS_PUSH_READY=true`; despliegue `dep-dcm8jrgae00c73cgjsog` verificado live. Falta prueba física de recepción desde TestFlight 1.0 (4).
- Servicio Apple web `com.delipina.web`, asociado al App ID principal `com.delipina.app`, con dominio `delipina-app-z9br.onrender.com` y retorno HTTPS `/auth/apple/callback`.
- Clave exclusiva Sign in with Apple `4XRV6FWJ25` creada; pendiente descargar y guardar como secreto Render. No reutilizar APNs para el login.
- Variables necesarias: `APPLE_WEB_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`. El botón web y Vincular Apple aparecen solo cuando están completas.
- Popup oficial de Apple, estado y nonce de cinco minutos ligados al navegador mediante cookie HttpOnly; canje del código en servidor, validación de firma y audiencia web separada de iOS. Vincular exige conservar la sesión que inició el reto. No se fusionan usuarios por correo.
- 96 pruebas pasan con base temporal, incluido acceso web, cookie/estado faltantes, repetición del reto y separación de audiencias. Ningún dato ficticio agregado a producción.


### TestFlight 1.0 (5): Apple Login, mapas y push

Apple web quedó activado en Render mediante secretos (clave `4XRV6FWJ25`), despliegue `dep-dcm8nvmq1p3s73cdfr00` live. Se comprobó el botón público y la pantalla oficial de Apple identificando Delipina Web. El acceso nativo de iPhone continúa usando AuthenticationServices.

Build 5 archivado en Xcode el 23/12/2026 a las 22:10 Bogotá, con assets actuales, configuración Firebase incluida, bundle `com.delipina.app` y firma verificada. Xcode confirmó la subida a las 22:13; App Store Connect muestra Processing. No se enviaron avisos ficticios ni se alteraron cuentas de clientes.

Pruebas en el teléfono: ingresar con Apple; si se conserva una cuenta de Google, vincular primero desde Ajustes generales; buscar una dirección y guardar el punto en el mapa; activar notificaciones y permitirlas; dejar la app en segundo plano y generar un evento real de prueba desde otra sesión autorizada para comprobar recepción, apertura del pedido y actualización de estado. Estas comprobaciones físicas siguen pendientes del tester.


Confirmación final: build 5 UUID `f1862055-94cb-4044-a6c1-1c2f1bd87b10`, procesado y en estado **Testing** dentro de **Pruebas Delipiña** (1 tester). Se mantuvo la declaración de cifrado estándar y sin Francia ya autorizada. Las instrucciones de Apple Login, mapas y push se guardaron en What to Test. No se añadieron testers ni se modificaron permisos. Actualizar a 1.0 (5) desde TestFlight para las pruebas físicas.


### 24 diciembre 2026: preparación de producción

Build 6 con «Ingresa con Apple» archivado después de liberar caché regenerable de DerivedData: el disco había quedado sin espacio. Xcode confirmó subida con método App Store Connect, apto para TestFlight y distribución pública. No se eligió Internal Only.

La ficha tiene descripción, palabras clave, subtítulo, categoría Business y clasificación 4+ calculada por Apple (se declaró Shared Location). Contacto de revisión guardado con autorización del titular. Se preparó disponibilidad inicial en Colombia; confirmar precio gratuito y guardado final en la consola.

Para App Review se agregó eliminación propia desde Ajustes generales: confirmación explícita, desactivación inmediata, retiro de sesiones/push, pausa de frecuencias y purga/anónimo tras 20 días con el proceso existente. Las cuentas vinculadas a Apple requieren autorización nueva, verificación de identidad/nonce, canje y revocación del token antes de desactivarse. No se almacenan tokens de Apple. El último administrador necesita designar un reemplazo. Se conserva el historial operativo necesario, descrito en privacidad.

Páginas /privacidad.html y /soporte.html preparadas, correo de soporte autorizado por el titular. Build 7 incorpora estos requisitos adicionales. Pasaron 97 pruebas en base temporal, incluido el flujo Apple web de revocación y retiro de sesiones; build web y parseo Swift aprobados. Falta archivar/subir build 7, completar App Privacy, assets y envío a revisión.

El titular proporcionó 12 PNG y un MP4 de Device Hub. Copias de trabajo fuera de Git en work/apple-store-media-2026-12-24. Originales 1206×2622, video de 15,7767 s sin audio. Las capturas de cartera/análisis contienen cifras del negocio: no usarlas públicamente sin autorización específica; preferir login/catálogo/ajustes o capturas nuevas sin datos privados.
