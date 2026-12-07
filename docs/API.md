# Contrato HTTP v1 · NestJS

Mismo origen. Cookie `session` HttpOnly. Escrituras requieren `Origin=APP_ORIGIN`. JSON, importes enteros en centavos COP, fechas ISO con zona y cantidades hasta 3 decimales. IDs UUID. Errores `{error:string}`: 401 sin sesión, 403 sin permisos/origen, 404 fuera de alcance, 409 conflicto/cupo/estado, 400 entrada inválida. Nunca confiar en el rol del navegador.

| Ruta                                                 | Rol / contrato                                                                                                                                                                                             |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET /api/config                                      | Público; solo client ID público, VAPID público y bandera demo                                                                                                                                              |
| POST /api/auth/google                                | `{credential}` ID token Google → cookie y usuario seguro                                                                                                                                                   |
| POST /api/auth/dev                                   | Solo local explícito; `{email}` demo                                                                                                                                                                       |
| GET /api/me; POST /api/logout                        | Sesión actual / revocación                                                                                                                                                                                 |
| GET /api/products                                    | Autenticados; precio especial para cliente actual                                                                                                                                                          |
| POST /api/products; PATCH /api/products/:id          | Admin; nombre, presentación, unidad kg/pack, precio, disponibilidad                                                                                                                                        |
| GET, POST /api/users                                 | Admin; crear rol explícito, email y cupo (0 por defecto)                                                                                                                                                   |
| PATCH /api/users/:id                                 | Admin; cupo y activo, sin reducir bajo saldo reservado                                                                                                                                                     |
| PUT /api/prices                                      | Admin `{clientId,productId,price}`                                                                                                                                                                         |
| DELETE /api/users/:id                                | Admin; eliminación lógica y revocación de sesiones, sin borrar historial                                                                                                                                   |
| GET, POST /api/branches                              | Admin o cliente propietario; `{clientId?,address,city}`                                                                                                                                                    |
| GET, PUT /api/settings                               | Lectura autenticada, escritura admin; `{origin,open,close,leadHours}`                                                                                                                                      |
| GET /api/orders                                      | Proyección por rol y propiedad; preparación excluye precios/datos financieros/asignación                                                                                                                   |
| POST /api/orders                                     | Admin/cliente; cabecera Idempotency-Key obligatoria; `{clientId?,branchId,start,end,credit,notes,items:[{productId,quantity}]}`                                                                            |
| POST /api/orders/:id/action                          | `{action,reason?,courierId?}`: confirm/reject admin, prepare/ready preparación, take courier, assign admin, depart/deliver asignado, request_cancel propietario, cancel/deny_cancel admin, failed asignado |
| GET /api/invoices                                    | Admin/mensajero o cliente propietario                                                                                                                                                                      |
| PATCH /api/invoices/:id                              | Admin; número externo y URL opcional                                                                                                                                                                       |
| POST /api/invoices/:id/photo                         | Admin; `{data}` base64 PNG/JPG <=1,5 MB                                                                                                                                                                    |
| GET /api/invoices/:id/photo                          | Autenticado y autorizado, sin caché público                                                                                                                                                                |
| POST /api/payments                                   | Admin/courier; Idempotency-Key; `{clientId,method,amount,allocations:[{invoiceId,amount}]}`; noncash no reduce saldo hasta verificación                                                                    |
| GET /api/payments                                    | Admin todos; courier propios                                                                                                                                                                               |
| POST /api/payments/:id/verify                        | Admin; verificación idempotente                                                                                                                                                                            |
| GET /api/settlements                                 | Admin todos; courier propios                                                                                                                                                                               |
| POST /api/settlements                                | Courier `{day,receivedCash}` envía; admin `{courierId,day,confirm:true}` confirma; único por día y mensajero                                                                                                                                            |
| GET /api/notifications; POST /api/notifications/read | Solo usuario actual                                                                                                                                                                                        |
| POST /api/push                                       | Suscripción Web Push del usuario actual; proveedor HTTPS permitido                                                                                                                                         |
| POST, DELETE /api/location                           | Courier con reparto activo; `{lat,lng}`, redondeado en servidor                                                                                                                                            |
| GET /api/orders/:id/tracking                         | Propietario/admin/asignado; solo estado activo, zona, actualización y señal; sin identidad del courier                                                                                                     |
| GET /api/health                                      | Público; comprueba SQL                                                                                                                                                                                     |

Socket.IO exige la misma sesión. Evento `refresh` sin datos privados; consulta HTTP autorizada para recuperar el estado. No se aceptan modificaciones por socket.

Idempotencia: clave y hash de solicitud por usuario persistidos en la misma transacción; mismo cuerpo devuelve el mismo resultado, cuerpo distinto con misma clave da 409. Falla antes de commit no consume clave. El servidor recalcula los precios a partir del catálogo, nunca acepta un total enviado por cliente.

Jornadas: GET `/api/business-day` devuelve día de Colombia y estado operativo; GET `/api/business-days` lista cierres administrativos; POST `/api/business-day/close` recibe `{day}` y exige administración, pedidos resueltos y transferencias verificadas. No reinicia la cartera. Pedidos futuros se conservan.


Ampliación de operación:

| Ruta | Contrato |
| --- | --- |
| GET /api/product-groups; GET /api/product-groups/:id | Admin; grupos de producto y variantes |
| POST /api/product-groups; PUT /api/product-groups/:id | Admin; `{name,active?,presentations:[{label,image?,units:[{id?,unit,price}]}]}`; atómico, variantes omitidas se desactivan |
| PATCH /api/product-groups/:id | Admin; disponibilidad del producto |
| GET, POST /api/client-members; PATCH /api/client-members/:id | Titular cliente o admin; `{clientId? ,name,email,canViewPortfolio?}`; edición de nombre, activo y cartera. El cliente titular se obtiene de sesión; no acepta reasociar un usuario existente |
| GET /api/schedules | Cliente y gestores del mismo cliente; admin todos; personalizado con Pedidos solo propias |
| PATCH /api/schedules/:id | Titular/admin/creador autorizado; `{active?,frequency?,intervalDays?,weekdays?,endDay?,nextDay?,startTime?,endTime?,items?}` |
| GET /api/settlement-days | Admin o courier propio; días con actividad y estado de envío/confirmación |
| GET /api/audit?page=0&pageSize=25&q= | Admin o personalizado autorizado; `{rows,total,page,pageSize}`, máximo 100 por página |
| GET /api/business-days?page=0&pageSize=25 | Admin o personalizado autorizado; paginado, recepción y cierre contable separados |

POST `/api/orders` acepta `paymentMethod:cash|online|credit` y `recurrence:{enabled,frequency:days|weekly,intervalDays,weekdays,endDay?}`. Cliente y gestores comparten cuenta, sucursales y precios; sin permiso de Cartera no acceden a sus rutas. El servidor ajusta al siguiente día habilitado si venció cierre menos anticipación. Las repeticiones usan clave de idempotencia por regla y fecha y generan pedidos pendientes, no pagos.

Rol `custom`: `permissions:[orders,plant,portfolio,analytics,audit,days]` con lista explícita de módulos; por defecto Pedidos y Planta. El servidor comprueba cada operación y revoca sesiones al cambiar permisos. El mensajero solo consulta y abona facturas de sus pedidos. No hay efectivo fuera de Bucaramanga, Girón, Floridablanca y Piedecuesta.

El cierre contable exige todos los cuadres confirmados, entregas resueltas y transferencias verificadas. La hora de cierre solo termina la recepción. Pasarela pendiente de cuenta de comercio: no existe endpoint que simule aprobación de un proveedor.


POST `/api/demo-data` solo admin, `{email,courierId?}`: crea un lote idempotente de nueve sucursales y pedidos listos del cliente existente, con `demo_batch_id`. Devuelve lote con `branch_ids` y `order_ids`; no crea facturas, reservas de crédito ni avisos. Los pedidos demo se excluyen de analítica y cierre contable. La ruta no cambia roles ni crea credenciales.

Los recorridos se calculan en servidor, máximo cinco pedidos. `GET /delivery-routes` devuelve los grupos propios y disponibles. `POST /delivery-route-requests` solicita un grupo y `POST /delivery-routes/:id/decision` permite a administración aprobar/rechazar. `PATCH /delivery-routes/:id` ajusta la selección propia antes de salir. `POST /delivery-routes/:id/start` bloquea los pedidos, valida que estén listos y los marca En camino atómicamente. El recorrido iniciado conserva sus paradas.

`POST /delivery-route-map` recibe `orderIds` (1–5) y opcional `routeId`; solo permite pedidos propios o sin asignar. Devuelve paradas y geometría vial completa, o aviso explícito si faltan coordenadas/proveedor. Los destinos externos devuelven `carrier:true`, sin mapa local.

GET `/api/delivery-routes` exige mensajero. Recupera únicamente sus pedidos asignados `ready|enroute` de la jornada actual, sin IDs recibidos desde el cliente. Devuelve `{day,origin,originLocation,missingOrigin,groups:[{id,stops,mode,seconds,demo}]}`. Los grupos tienen hasta cinco pedidos, agrupación geográfica; Bogotá/otras ciudades se mantienen separadas del área metropolitana. Dentro de cada grupo se comparan hasta 120 órdenes posibles desde el origen para minimizar la suma de tiempos de la matriz vial OSRM. No se promete un óptimo global de flota, tráfico o puntualidad.

Modos: `road` matriz vial válida; `distance` respaldo geográfico explícito; `pending_location` faltan coordenadas; `unreachable` matriz sin conexión entre destinos. No se elimina ningún pedido por faltar ubicación o por fallo del proveedor. La interfaz ofrece «Ver mapa» para abrir directamente Google Maps con las paradas ordenadas, además de acceso individual por parada. El enlace conserva las cinco paradas; el navegador móvil de Google puede limitar las intermedias a tres.

PATCH `/api/branches/:id/location` admin o cliente propietario/gestor autorizado; `{lat,lng}` con límites geográficos y par obligatorio. Admite borrar ambos. POST `/api/branches` admite coordenadas opcionales. PUT `/api/settings` admite `originLocation:{lat,lng}`; sin campo conserva el punto previo. Coordenadas demo se marcan como ficticias; no equivalen a una ubicación verificada.

Proveedor gratuito: OSRM/FOSSGIS Table API, configurable por `OSRM_BASE_URL` (solo entorno administrativo). Se transmiten coordenadas, sin nombres, correos, precios ni IDs. Caché de 24h, solicitud serializada y límite de una por 1,1s en la única instancia Free; si se escala a múltiples instancias se requiere limitador compartido. Tiempo límite 7s, validación estricta de matriz, respaldo explícito ante 503/timeout/datos inválidos. Evidencia del contrato y prueba real: `docs/ROUTING.md`.

`GET /geocode?q=` busca direcciones mediante Photon para clientes y administración. `PATCH /branches/:id` exige propiedad o rol administrador. Los cambios no modifican las direcciones históricas de pedidos.

`POST /payments` exige `receiptPhoto` cuando cobra un mensajero. `GET /payments/:id/proof` entrega la imagen solo a administración, receptor del pago o cliente autorizado. La prueba y pago se guardan en la misma transacción.

`DELETE /branches/:id` elimina de forma recuperable (propietario/administración), conserva pedidos y desactiva frecuencias de esa sucursal. `GET /branches?includeDeleted=true` incluye eliminadas respetando el alcance del usuario. `POST /branches/:id/restore` restaura la sucursal sin activar frecuencias. La creación de pedidos rechaza sucursales eliminadas y toma un bloqueo compartido para coordinar eliminaciones concurrentes.

La búsqueda devuelve `precision` (`number` cuando coinciden calle y placa, `approximate` en otro caso) y `numberMatch`. No estima placas ausentes ni selecciona coordenadas automáticamente. Caché versionada y respuestas obsoletas descartadas en cliente.

La anticipación mínima del día de entrega se valida para clientes y administración. El límite de recepción es cierre menos anticipación; las sugerencias de interfaz no sustituyen la validación del servidor. `GET /geocode` admite `city` y filtra los resultados por el municipio informado por el proveedor. Las respuestas siguen distinguiendo coincidencias de calle/placa y aproximaciones.

`GET /credit-accounts/:id/orders?page=0&pageSize=10` devuelve `{rows,total,page,pageSize}`. Página cero inicial, tamaño 1–100, orden estable por fecha e ID. Aplica el mismo alcance por cliente/mensajero a filas y total. Sin parámetros conserva la respuesta de lista para compatibilidad.

`GET /delivery-route-requests?day=YYYY-MM-DD` filtra las solicitudes por jornada y agrega `client_name` a las paradas. El filtro de fecha en Pedidos y Planta corresponde a `operation_day`.

`POST /orders/:id/action` con `action:failed` permite administración o mensajero asignado; requiere estado `enroute` y motivo. Otros mensajeros no pueden registrar la incidencia. El estado pasa a `rejected` y se guarda `delivery_failed_at`, conservando mensajero y factura.

El listado de solicitudes filtra las paradas asignadas o no disponibles, recalcula `order_ids` y oculta solicitudes vacías. Aprobar una solicitud parcial mantiene los bloqueos de pedidos y reduce el recorrido a los restantes; si no queda ninguno devuelve 409. Se conserva el registro de la solicitud y la trazabilidad de la decisión.

`reschedule` sobre una entrega fallida vuelve a `enroute`, conserva un mensajero activo, actualiza `operation_day` y limpia la incidencia vigente. Mantiene la factura y la reserva de crédito sin duplicarlas. El historial conserva el motivo original de fallo. La migración 018 agrega el indicador de fallo para distinguirlo de un rechazo inicial.

Los pedidos incluyen `delivery_group`, una clave opaca del cliente y dirección para agrupación visual. La proyección de Planta conserva esa clave sin exponer dirección o precios. Las operaciones continúan recibiendo el ID de cada pedido individual.

### Inventario por presentación y merma

`GET /api/inventory` conserva piña cruda en `stock` (`unit=kg`) y agrega `catalogStock`: presentaciones activas con saldo, unidad y `tracked` (control activado al registrar su primer ingreso). `products` incluye `stock_tracked`. Una presentación se controla por su unidad de catálogo; no se convierten cajas en unidades sin una equivalencia configurada.

`POST /api/inventory/movements` admite `productId` opcional para producto de catálogo. Sin él conserva el contrato anterior de piña entera. Con él, `unit` debe coincidir con la unidad de la presentación; registra compra, salida, merma o conteo separados de la piña. Mantiene permisos e idempotencia. No permite controlar directamente una presentación que tiene rendimiento activo de materia prima. El primer ingreso activa su descuento interno al confirmar pedidos; faltantes generan conciliación sin bloquear pedidos. Se revierte solo al cancelar antes de preparar, una sola vez. Movimientos incluyen `product_name` y `measurement_unit`, filtro opcional `productId`.

`PUT /api/inventory/rules` admite `lossKgPerKg` entre 0 inclusive y 1 exclusivo para una presentación de peso y madurez. Significa kilos perdidos por cada kilo de piña entera recibido. Convierte la unidad de venta a kg y guarda `raw_kg=1`, `output_quantity=(1-merma)/factorUnidad`. Conserva el contrato de rendimiento anterior y la copia inmutable por ingreso. No aplica sobre productos con inventario directo activado. No se inventan mermas predeterminadas.

### Saldo unificado por producto (actualización)

La interfaz usa `catalogGroups` de `GET /api/inventory`: una fila por producto activo de `catalog_products`, incluso los nuevos y sin compras. El saldo se expresa en kg. `catalogStock` y `productId` se conservan para compatibilidad histórica.

Para registrar compras, salidas o conteos se envía `catalogProductId`, `unit: "kg"` y cantidad pesada. La compra de piña solo solicita madurez y copia automáticamente las reglas configuradas; no admite sobrescribirlas desde este flujo. `lossKgPerKg` configura todas las unidades de peso de una misma presentación y madurez, conservando cada ingreso anterior.

Los pedidos convierten kg, libra (0,5 kg) y arroba (12,5 kg) al mismo saldo del producto. `PUT /api/inventory/equivalences` admite `{productId,kgPerUnit}` para cajas u otras unidades, con permisos de inventario. Sin equivalencia, el pedido mantiene su estado y queda por conciliar. No se inventan pesos. Efectos y devoluciones guardan la reserva utilizada.

La migración 031 conserva movimientos originales y consolida los saldos y lotes antiguos con unidad de peso conocida. Los ingresos antiguos en caja o unidad sin equivalencia se conservan como `legacyStock`, con advertencia para pesar y conciliar; no se mezclan con kilos. Los respaldos incluyen equivalencias y referencias de conversión.

### Producto con merma

El catálogo expone `has_loss` en productos agrupados. Crear/editar un producto admite `hasLoss` booleano; omitido al editar conserva el valor y un producto nuevo queda desactivado por defecto. La migración habilita únicamente el producto Piña existente. El interruptor «Este producto tiene merma» está debajo de «Producto disponible».

Inventario filtra productos y reglas por `has_loss` y exige que esté activo antes de guardar una merma. El formulario selecciona primero producto y después presentación. Los ingresos de un producto con merma copian solo las reglas de ese producto y madurez. Apagar el interruptor conserva reglas e ingresos históricos; los pedidos nuevos consumen peso sin merma y las cancelaciones restituyen el consumo original registrado.

### Sugerencias de frecuencia y Programar

`POST /api/schedules/suggestion`: recibe `{orderId}` o `{clientId?,branchId,start,items:[{productId,quantity}]}`. Solo el cliente/gestor propietario o un rol con Pedidos puede consultar. Devuelve `{suggestion:null}` o una frecuencia propuesta con `evidenceCount`, `evidence`, `baseDay`, `nextDay`, `frequency`, `intervalDays` y `weekdays`. Si hay una frecuencia activa equivalente devuelve `alreadyScheduled:true` sin sugerencia. No crea registros.

Se consideran hasta 500 pedidos aceptados de los últimos 90 días, del mismo cliente y sucursal, con productos/presentaciones/cantidades idénticos. Se excluyen pendientes, cancelados, rechazados y pedidos de frecuencias. Se exigen al menos cuatro fechas anteriores, con intervalos iguales, y que la nueva fecha continúe ese intervalo. Siete días se propone semanal; otros intervalos, cada N días. No se muestra una probabilidad numérica ni se activa sin confirmación.

Administración o un rol personalizado con Pedidos usa `POST /api/orders/:id/action` con `{action:"confirm",program:true,recurrence:{enabled:true,frequency,intervalDays,weekdays,endDay?}}`. Se verifica de nuevo el patrón y se acepta y programa en la misma transacción: factura, crédito, inventario y frecuencia se guardan todos o ninguno. Repetir exactamente la acción para un pedido ya confirmado y programado devuelve el mismo scheduleId; no acepta ni factura dos veces. El cliente crea su pedido mediante el flujo existente con `recurrence` y este sigue pendiente de revisión.

Las frecuencias equivalentes por cliente/sucursal/carrito se impiden bajo un bloqueo transaccional. La primera repetición siempre es posterior al pedido fuente y no queda en el pasado. Se mantienen reglas de horarios, anticipación, revisión, precios vigentes y edición/desactivación desde Frecuencias.

### Retención de usuarios, jornadas y origen de reparto

- `DELETE /api/users/:id` desactiva la cuenta y permite restaurarla durante 20 días. `GET /api/users` incluye `purge_at`. Vencido el plazo, la tarea interna elimina credenciales, sesiones y perfil; si existen referencias históricas conserva únicamente una cuenta anónima no restaurable. La purga se ejecuta al iniciar el servidor y periódicamente, sin requerir un servicio adicional.
- `DELETE /api/business-days/:day` requiere administrador y cuerpo `{ "confirmation": "YYYY-MM-DD" }` igual al parámetro. Solo admite jornadas con cierre contable completo (409 si siguen abiertas). Retira la jornada del listado sin borrar pedidos, pagos ni cuadres; repetir la solicitud no duplica efectos.
- Los mapas usan las coordenadas vigentes del origen configurado. Si faltan o vencen, la navegación externa usa su dirección y ciudad, sin un origen predeterminado inventado. Cambiar la dirección o ciudad sin seleccionar otro punto descarta las coordenadas anteriores.
