# Delipiña: preparación para Apple

Estado: registro creado y verificado en App Store Connect el 23 de diciembre de 2026. Delipiña iOS 1.0 figura como **Prepare for Submission**. Todavía no se ha subido una compilación a TestFlight ni enviado a App Review.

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

- Cuenta de Apple verificada: Saaibi Florez. Falta configurar ese equipo en Xcode y obtener los elementos de firma necesarios.
- Contacto de soporte y contacto privado para revisión.
- URL de soporte y política de privacidad general de Delipiña. Las páginas actuales de mapas no sustituyen la política completa de la aplicación.
- Países de distribución, precio y clasificación por edad mediante el cuestionario de Apple.
- Capturas reales de iPhone y, si se distribuye para iPad, las de iPad.

## Requisitos técnicos pendientes antes de enviar

1. Configurar equipo, certificados y perfiles en Xcode para `com.delipina.app`; el identificador ya está registrado en el equipo `FJD6DR78JV`.
2. Implementar y probar el transporte autenticado de iOS al servidor publicado: hoy `client/offline.ts` utiliza el puente nativo solamente en Android. La app empaquetada de iOS no debe depender de solicitudes relativas al origen local para alcanzar la API.
3. Configurar el cliente OAuth de iOS y el inicio de sesión nativo. El flujo web de Google actual no debe asumirse compatible con WKWebView.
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
