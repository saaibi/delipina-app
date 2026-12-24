# Acceso de demostración

El login ofrece «Acceso de demostración» cuando `REVIEW_DEMO_ENABLED=true` y existe `REVIEW_DEMO_PASSWORD_SHA256`. La credencial dedicada se entrega directamente a Play Console; no debe publicarse ni incluirse en el cliente.

La demo usa las mismas pantallas y controladores de negocio. Sus usuarios, catálogo, pedidos, notificaciones y cartera se guardan en el namespace `<DATABASE_SCHEMA>_review` del PostgreSQL existente. No requiere otro servicio ni otra base. El contexto de cada petición selecciona el namespace; las conexiones normales vuelven siempre al schema principal. Las consultas demo rechazan acceso explícito a schemas del sistema/principal y operaciones administrativas. Mantenimiento, autenticación externa, push y ubicación real no se ejecutan en esta sesión. El audit conserva el contexto de la petición al terminar la respuesta.

Los cuatro perfiles disponibles son Administrador, Cliente, Planta y Mensajero. No usan cuentas personales, OTP ni suscripciones. Hay datos ficticios iniciales y ejemplos de pedidos para cada nuevo día. Las acciones de negocio se guardan exclusivamente en la demo. Una cuenta demo desactivada se restaura al iniciar sesión para conservar el acceso de revisión.

Las sesiones conservan el formato hexadecimal de 64 caracteres compatible con el almacenamiento seguro de Android e iOS. La etiqueta reservada identifica el contexto demo y se acompaña de 192 bits aleatorios; los tokens normales nunca usan esa etiqueta.

Para rotar la contraseña, generar un secreto aleatorio, guardar su SHA-256 en Render y actualizar inmediatamente el valor entregado en Play Console. La contraseña local está fuera del repositorio, en `work/private/google-play-review/credentials.json`, con permisos privados. Para retirar el acceso, desactivar la variable y desplegar; no borrar datos operativos.

Validación: `npm run test:local` usa PostgreSQL temporal y comprueba acceso, aceptación de pedidos, separación de datos, protección frente a consultas del schema principal y desactivación de la demo. Las capturas de la ficha deben tomarse desde el APK y únicamente con datos ficticios.
