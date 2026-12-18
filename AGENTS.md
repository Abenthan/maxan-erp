# Contexto del proyecto: maxan-erp

## Estado actual
- Sistema de facturación electrónica DIAN UBL 2.1 funcional
- Backend: Node.js + Express 5 + PostgreSQL (pg, sin ORM) en puerto 3000
- Frontend: React 19 + TypeScript 6 + Tailwind CSS 4 + Vite 8
- UI: Sidebar lateral con grupos (VENTAS azul, COSTOS naranja, CARTERA púrpura, INVENTARIO verde) + header, Tailwind puro
- BD vacía (todos los registros borrados)

## Arquitectura de módulos
- `/` — Landing page con 4 módulos (Financiero, Helpdesk, Configuración, CRM)
- `/financiero/*` — Layout sidebar (VENTAS azul, COSTOS naranja, CARTERA púrpura, INVENTARIO verde). Header con "← Atrás" (navega hacia atrás).
- `/helpdesk/*` — Layout simple (header + contenido)
- `/configuracion/*` — Usuarios, roles y copia de seguridad
- `/crm` — Placeholder
- `/terceros` — Standalone, sin sidebar (usa HelpdeskLayout con header "Maxan ERP")
- `/nuevo-tercero` — Standalone, con sidebar teal (usa BasesDeDatosLayout)
- `/financiero/nuevo-gasto` — Ruta bajo Layout financiero para crear gastos
- `/gestionTienda/*` — Layout sidebar TIENDA (fuchsia). Ítem "Productos en tienda" → lista `tienda.productos_venta` + modal "Nuevo registro" (permiso `tienda.gestionar`); `editarProducto/:id` edita datos de venta y permite eliminar (admin).
- `/inventario/productos/:id` — Detalle editable de un producto de inventario (código, nombre, categoría, unidad, inventariable) + imágenes (`ImagenesProducto`). Requiere `productos.ver`. Es el destino del enlace "Ver producto" desde la tienda.

## Sidebar Financiero (Layout.tsx)
```
📊 Dashboard
── VENTAS ──        (bg-blue-50)
  📄 Facturación
  📋 Ventas Items
  ➕ Nueva Venta
  👤 Terceros
── COSTOS ──        (bg-orange-50)
  📥 Compras
  💰 Gastos
── CARTERA ──       (bg-purple-50)
  📋 Cartera
  💳 Pagos
  🧾 Retenciones
── INVENTARIO ──    (bg-emerald-50)
  📦 Productos
  📊 Stock
  🔄 Movimientos
📈 Utilidad
```

## Módulo facturación (NO MODIFICAR)
- Backend: `routes/facturas.js` — CRUD completo + parseo XML
- Frontend: `pages/Facturas.tsx` (lista con filtros, ordenación por columnas, exportar Excel), `Factura.tsx` (detalle), `NuevaFactura.tsx` (upload XML)
- Schema: `facturacion` en PostgreSQL
- Excepción autorizada en `Facturas.tsx`: filtro select "Tipo de documento" (`-` = sin filtro por defecto | Facturas = con CUFE | Cuentas de cobro = sin CUFE), client-side; "Limpiar" lo reinicia.
- Excepción autorizada en `Factura.tsx`: si la venta no tiene CUFE (venta sin factura) el título es "CUENTA DE COBRO" y hay botón "Imprimir" que imprime `components/CuentaCobroDocumento.tsx`. Las cantidades de los ítems se muestran como entero (`formatCantidad` de `lib/reportes.ts`).
- `GET /api/facturas/:id` además devuelve datos completos de emisor/receptor (`emisor_direccion`, `emisor_ciudad`, `emisor_telefono`, `emisor_email`, `emisor_tipo_documento`, `emisor_dv` e iguales `receptor_*`), `valor_retencion_*`, `forma_pago` (`contado`|`credito`, mismo criterio que `GET /api/ventas/:id`) y `medio_pago` (nombre). La cuenta de cobro impresa tiene formato de factura: recuadros Emisor / Documento / Cliente, tabla de ítems, valor en letras (`lib/numeroALetras.ts`), totales (TOTAL A PAGAR = neto − retenciones) y firmas emisor/cliente (prop `pie` de `DocumentoImpresion`).

## Documentos imprimibles (REGLA)
- **Todo documento que se imprima** usa `components/DocumentoImpresion.tsx` (props `titulo`, `numero`): encabezado estándar (logo `/logo-maxan.svg`, slogan, teléfono/web de `EMPRESA` en `lib/reportes.ts`, doble línea azul), título + N°, pie de firma. Exporta también `DatoFila` y `Seccion`.
- El CSS de `index.css` (`@media print`) imprime solo `#reporte-imprimir` (lo pone `DocumentoImpresion`): un solo documento montado por página. Si la pantalla muestra otra vista, montar el documento dentro de `<div className="hidden print:block">` y usar `window.print()`.
- Usos actuales: `ReporteDocumento` (helpdesk `/helpdesk/reportes/:id`), `CuentaCobroDocumento` (`/financiero/factura/:id` sin CUFE).

## Nuevos módulos backend
- **Clientes** — `routes/terceros.js` → `GET /api/terceros` (con filtro `?q=`, `?tipo=cliente|proveedor`, `?tipo_documento=`), `GET /api/terceros/:id`, `POST /api/terceros` (crear/upsert con `es_cliente`/`es_proveedor`), `PUT /api/terceros/:id`, `DELETE /api/terceros/:id` (protegido con `authorize("terceros.gestionar")` + verifica `usuarios.gestionar` en controller — solo admins). `tipo_documento` y `numero_documento` opcionales (migración `24_terceros_documento_opcional.sql`).
- **Productos** — `routes/productos.js` → `POST/GET/PUT /api/productos`, `GET/POST/DELETE /api/productos/categorias`
- **Imágenes de Productos** — `routes/imagenes.js` → `GET/POST /api/productos/:producto_id/imagenes`, `DELETE /:id`, `PATCH /:id/principal`, `PATCH /reordenar`. Sube a Cloudflare R2 (bucket `maxan-erp`), almacena URLs en `inventario.imagenes`. Requiere `productos.gestionar` para escritura. Config R2 en `config/r2.js`. Variables de entorno: `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL`. **`R2_PUBLIC_URL` debe ser una URL pública del bucket** (acceso público habilitado → `https://pub-<hash>.r2.dev`, o un dominio personalizado). **NO usar el endpoint S3 API** (`...r2.cloudflarestorage.com/<bucket>`): es privado, exige firma SigV4 y el navegador muestra la imagen rota.
- **Gastos** — `routes/gastos.js` → `POST/GET /api/gastos`, `PUT /api/gastos/:id`, `PUT /api/gastos/:id/vincular` (vincular/desvincular a venta_item_id), filtros `?producto_id=`, `?venta_item_id=`, `?sin_vinculo=true`
- **Clasificaciones de Gasto** — `routes/clasificacionesGasto.js` → `GET/POST/DELETE /api/gastos/clasificaciones` (maestro como categorías de producto, con FK en `gastos.gastos.clasificacion`)
- **Compras** — `routes/compras.js` → `POST /api/compras/upload` (multer + reuso de `parseInvoiceXML`), `POST /api/compras/parsear-xml` (solo parseo, sin guardar), `GET /api/compras`
  - Al guardar una compra, por cada línea crea un gasto en `gastos.gastos` y por cada impuesto (>0) crea un gasto adicional distribuido proporcionalmente según `item.valor_linea / subtotal_total`
- **Inventario** — `routes/inventario.js` → `GET /api/inventario/stock`, `GET /api/inventario/movimientos/:producto_id`, `GET /api/inventario/ingresos`, `POST /api/inventario/entradas` (ingreso manual multi-línea, `inventario.gestionar`), `POST /api/inventario/consumir` (FIFO transaccional)
  - **Ingresos manuales**: `inventario.entradas.gasto_id` es nullable; una entrada puede ser un ingreso manual (`origen` = `inicial`/`ajuste`/`otro`, `referencia` opcional) sin gasto contable. Complementa el ingreso por compra/gasto Suministros. Migración `25_ingresos_inventario.sql`. El costo de estas entradas cuenta como `costo_adquisiciones` en `vw_utilidad_productos`.
- **Ventas** — `routes/ventas.js` → `GET /api/ventas/items` (filtros `id`, `venta_id`, `descripcion`, `fecha_desde`, `fecha_hasta`, `q` = búsqueda en N° venta/factura, cliente, NIT o descripción sin distinguir mayúsculas ni tildes, `limit` opcional máx. 200), `PUT /api/ventas/items/:id` (asignar producto_id), `POST /api/ventas` (crear), `GET /api/ventas/:id` (obtener con items), `PUT /api/ventas/:id` (editar solo si cufe IS NULL)
  - **Pago de contado** (ventas sin factura): `POST`/`PUT /api/ventas` reciben `forma_pago` (`contado` por defecto | `credito`) y `medio_pago_id` (obligatorio si es contado). Si es contado, `sincronizarPagoContado()` crea/actualiza en la misma transacción un pago en `cartera.pagos` (referencia `Contado <numero>`, fecha = fecha de la venta, valor = total neto − retención − otros pagos) aplicado solo a esa venta → la venta queda `pagada` y suma en Ingresos. Pasar a crédito anula ese pago. `GET /api/ventas/:id` devuelve `forma_pago`/`medio_pago_id`. `DELETE` anula los pagos (no anticipos) que solo pagaban esa venta, para que no sigan contando como ingreso.
- **Utilidad** — `routes/facturacion.js` → `GET /api/facturacion/:factura_id/utilidad`, `GET /api/facturacion/utilidad/productos`, `GET /api/facturacion/utilidad/facturas?q=&desde=&hasta=` (lista facturas con totales utilidad, filtro por `fecha_emision`, límite 1000), `GET /api/facturacion/utilidad/resumen?desde=&hasta=` (totalizador del periodo: cantidad facturas, ventas netas de NC, costo inventario, costo directo, utilidad, margen; sin límite ni búsqueda)
- **Ingresos** — `GET /api/cartera/ingresos?desde=&hasta=&q=` (`cartera.ver`) → `{ resumen: { cantidad, clientes, total, total_pagos, total_anticipos, por_medio[] }, ingresos[] }`. Ingreso = **dinero recibido**: `cartera.pagos` no anulados (pagos y anticipos) por `fecha_pago`. Lee `cartera.pagos` con LEFT JOIN a terceros (no `vw_pagos_resumen`, que usa JOIN y descarta pagos cuyo tercero no existe). `q` solo filtra la lista, no el resumen.
- **Categorías** — `routes/categorias.js` → `GET/POST/DELETE /api/productos/categorias` (maestro de categorías)
- **Tienda** — `routes/tienda.js` + `controllers/tiendaController.js` → `GET /api/tienda/productos-venta` (lista publicados, join con inventario), `GET /api/tienda/productos-venta/:id` (por `producto_id`), `GET /api/tienda/productos-disponibles?q=` (inventario **sin** registro en tienda), `POST /api/tienda/productos-venta` (`{producto_id, precio}` — 409 si ya existe), `PUT /api/tienda/productos-venta/:id`, `DELETE /api/tienda/productos-venta/:id`. Escritura con `authorize("tienda.gestionar")`; DELETE con `authorize("usuarios.gestionar")` (solo admin, no afecta inventario). Tabla `tienda.productos_venta` (1:1 con `inventario.productos`, `UNIQUE(producto_id)`). Sin trigger en esa tabla → `updated_at = now()` se setea en el UPDATE.
- **Dashboard** — `routes/dashboard.js` → `GET /api/dashboard` con filtros `?mes=&cliente_id=&factura_id=`
  - Retorna: resumen, **mensual** (últimos 12 meses `{mes, ventas, ingresos, utilidad, gastos}`; respeta `cliente_id` salvo gastos (no tienen cliente), ignora `mes`/`factura_id`; ingresos = pagos recibidos, utilidad = suma de `vw_utilidad_items` de las facturas emitidas en el mes), ventas_por_mes, gastos_por_mes, gastos_por_clasificacion, top_clientes, ultimas_facturas, clientes, productos_utilidad
- **Cartera/Pagos** — `routes/cartera.js` → `GET /api/cartera/activa` (aging A/R), `POST/GET /api/cartera/pagos` (crear/listar), `GET /api/cartera/pagos/:id` (detalle), `PUT /api/cartera/pagos/:id` (editar fecha/medio/referencia/observaciones), `POST /api/cartera/pagos/:id/anular`, `GET /api/cartera/clientes-deuda` (clientes con saldo), `GET /api/cartera/clientes-deuda/:id/facturas` (facturas pendientes), `GET/POST /api/cartera/medios-pago`, `GET /api/cartera/retenciones` (listado de retenciones realizadas)
- **Backup** — `routes/backup.js` → `GET /api/backup/descargar` (stream de `pg_dump --column-inserts --no-owner --no-acl` → `.sql` completo ejecutable en DBeaver o psql: `DROP SCHEMA ... CASCADE` de **todos** los esquemas de usuario, leídos de `pg_namespace`, + esquema + datos + `setval` de secuencias; termina con la marca `-- FIN DEL BACKUP MAXAN (completo)` que el frontend verifica), `GET /api/backup/verificar` (`{disponible, modo, version, servidor, detalle}`; exige pg_dump de versión mayor ≥ la del servidor). pg_dump corre **dentro del contenedor del backend** (imagen con `postgresql16-client`) conectándose a `DB_HOST:DB_PORT`; `DB_USE_DOCKER=true` fuerza `docker exec $DB_DOCKER_CONTAINER pg_dump` (solo si el backend corre en el host). Protegido con `usuarios.gestionar`.

## Frontend módulos (implementados)
- `pages/Dashboard.tsx` — Página principal `/` con cards de resumen, gráfico de líneas "Ventas, ingresos, utilidad y gastos por mes" (`GraficoMensual`, últimos 12 meses), barras ventas/gastos/clasificación, top clientes, últimas facturas, utilidad por producto. Filtros: mes (select últimos 12 meses), cliente, factura ID.
- `pages/Contactos.tsx` — CRUD completo de contactos en `/bases-de-datos/contactos`. Tabla con Nombre, Cliente, Teléfono, Email, WhatsApp, Cargo, Estado. Filtros: búsqueda + cliente. Modal edición/creación. Eliminar solo admins (`usuarios.gestionar`).
- `pages/Productos.tsx` — Listado de catálogo con filtros (búsqueda + categoría), tabla, formulario crear/editar abajo, links a Stock y Gastos. **Modal edición incluye componente `ImagenesProducto`** para subir/eliminar/reordenar/definir principal de fotos del producto (Cloudflare R2).
- `pages/ProductoDetalleInventario.tsx` — `/inventario/productos/:id` Detalle editable de un producto de inventario (código, nombre, categoría, unidad de medida, inventariable) + `ImagenesProducto`. Los datos solo se editan con `productos.gestionar` (si no, lectura). Destino del enlace "Ver producto" desde `/gestionTienda`.
- `pages/GestionTienda.tsx` — `/gestionTienda` Tabla Codigo | Nombre | Precio | Activo de `tienda.productos_venta` (join con inventario), búsqueda client-side, botón "+ Nuevo registro" → modal con buscador de `GET /tienda/productos-disponibles?q=` (solo productos sin registro) + precio → `POST`. Click en fila → `editarProducto/:id`.
- `pages/EditarProductoTienda.tsx` — `/gestionTienda/editarProducto/:id` Edita precio, activo, destacado y descripción de la publicación; nombre/código/categoría solo lectura; enlace "Ver producto en inventario"; botón Eliminar solo con `usuarios.gestionar` (quita el registro de tienda, no toca inventario).
- `components/TiendaLayout.tsx` — Layout con sidebar del grupo TIENDA (fuchsia), ítem "Productos en tienda" (`/gestionTienda`, permiso `tienda.gestionar`).
- `components/BotonActualizar.tsx` — Botón "↻ Actualizar" (props `onClick`, `loading`) que vuelve a pedir los datos al servidor sin recargar la página, conservando filtros y orden (el sistema se usa en varios equipos a la vez). Usado en Gastos, Compras, VentasItems, Cartera, Pagos, Anticipos, Retenciones, NotasCredito, Productos, Inventario (stock), IngresosInventario, MovimientosInventario, Utilidad, Terceros, Dashboard y GestionTienda. Patrón: la carga vive en un `cargar` (`useCallback`) y el "Cargando..." de pantalla completa solo se muestra si aún no hay datos (`loading && lista.length === 0`), para que la tabla no desaparezca al refrescar. `Facturas.tsx` no lo tiene (módulo facturación: NO MODIFICAR).
- `components/ImagenesProducto.tsx` — Grid de thumbnails con drag-drop upload, botón ★ principal, ✕ eliminar, drag para reordenar. Límite 10 imágenes, 5MB max, JPG/PNG/WebP.
- `pages/Gastos.tsx` — Tabla de gastos con columna ID (ordenable) y filtros (descripción + rango fechas + producto_id por URL), botón "↻ Actualizar" que recarga los datos sin perder filtros ni orden (uso multi-equipo), sin scroll vertical, fila clickeable para editar en modal, botón "+ Nuevo Gasto" en el header que navega a `/financiero/nuevo-gasto`. Clasificación con select + ⚙. Modal VinculoProductoModal para vincular/desvincular producto. Botón "Producto" por fila. Botón "Venta" por fila → `VentaGastoModal`: muestra la línea de venta vinculada y permite **asociar** el gasto a una línea de venta (buscador `GET /ventas/items?q=&limit=50`, selección y "Asociar venta"), **cambiarla** o **desvincularla** vía `PUT /gastos/:id/vincular` (si el gasto tenía producto avisa que se quita; los de producto inventariable los rechaza el backend).
- `pages/Compras.tsx` — Listado de facturas compra
- `pages/NuevaCompra.tsx` — Subir XML de compra con preview + botón guardar (paso doble: parsear → mostrar → guardar)
- `pages/Inventario.tsx` — Stock desde `vw_stock_disponible`
- `pages/IngresosInventario.tsx` — `/inventario/ingresos` Listado de ingresos manuales (fecha, badge origen, producto, cantidad, costo unitario, total, referencia) con filtros, exportar Excel y botón "+ Nuevo Ingreso" (solo `inventario.gestionar`)
- `pages/NuevoIngresoInventario.tsx` — `/inventario/ingresos/nuevo` Formulario multi-línea para alimentar inventario sin compra: búsqueda de producto por nombre/código con autocomplete (solo inventariables, dropdown vía `createPortal`), cantidad, costo unitario (**vacío = 0**, para regalos/ajustes), fecha, origen (Stock inicial/Ajuste/Otro) y referencia. Guarda vía `POST /api/inventario/entradas`
- `pages/MovimientosInventario.tsx` — Entradas muestran badge de origen (Compra / Stock inicial / Ajuste / Otro) y descripción con fallback a `referencia` para ingresos manuales
- `pages/VentasItems.tsx` — Items de venta con filtros, modal asignar producto con consumo FIFO, botones Ver, Gastos y Editar (solo para ventas sin factura, identificadas por `cufe IS NULL`)
- `pages/Utilidad.tsx` — Título "Utilidad". Selector de periodo (`SelectorPeriodo`: Mes / Rango / Todo, por defecto el mes actual) → **totalizador** (Ventas, Costos inv.+directo, Utilidad, Margen) vía `/utilidad/resumen`; debajo "Utilidad por factura": búsqueda por N° factura o cliente + lista (también filtrada por el periodo), columnas ordenables; click en fila → detalle (cards resumen + tabla líneas)
  - Selector **Por factura | Por venta** sobre la tabla (comparten periodo y búsqueda). "Por venta" = una fila por **ítem** (`components/TablaUtilidadItems.tsx`, `GET /api/facturacion/utilidad/items?q=&desde=&hasta=` — q busca en N° venta, cliente o descripción; ventas no anuladas/rechazadas; límite 3000): venta, fecha, cliente, descripción (+código), cantidad, ingreso (`valor_linea`, neto de NC, sin IVA), costo inv., costo directo, utilidad (ya descuenta la retención prorrateada), margen; columnas ordenables, fila de totales; clic en un ítem → `components/DetalleUtilidadItem.tsx` (`GET /api/facturacion/utilidad/items/:id` → `{ item, gastos, inventario }`): tarjetas Ingreso/Costo inventario/Gastos directos/Utilidad/Margen, tabla **Gastos vinculados a la venta** (`gastos.venta_item_id` = costo directo) y tabla **Costo de inventario** (consumo FIFO `salidas` → `salida_detalle` → `entradas`, con el gasto/compra o ingreso manual de origen); botones "Ver venta completa" (detalle por factura) y "Vincular / desvincular gastos" (`/financiero/ventas-items/:id/gastos`, permiso `gastos.ver`). En "Por factura" el clic sigue mostrando los ítems de la factura. Ojo: el total de ingreso por ítem no incluye IVA, el card "Ventas" del totalizador sí (`valor_a_pagar`).
- `pages/Ingresos.tsx` — `/financiero/ingresos` (`cartera.ver`, link "💵 Ingresos" en el sidebar sobre Utilidad). Mismo patrón que Utilidad: periodo → totalizador (Total recibido, Pagos de facturas, Anticipos, Por medio de pago) → búsqueda client-side (cliente, NIT, referencia, medio) + tabla ordenable con total al pie.
- `components/SelectorPeriodo.tsx` — Selector Mes/Rango/Todo compartido (Utilidad, Ingresos, **VentasItems y Gastos** — en estas dos filtra client-side por `fecha_emision`/`fecha` y reemplazó los inputs "Fecha desde/hasta"; mes actual por defecto, salvo Gastos con `?producto_id=` que arranca en "Todo"; "Limpiar" vuelve al mes actual); helpers `periodoInicial()`, `rangoDePeriodo(p)` (→ `{desde, hasta}` YYYY-MM-DD inclusivos para el backend) y `etiquetaPeriodo(p)`.
- `components/GraficoMensual.tsx` — Gráfico de **líneas** SVG (sin librería) de Ventas/Ingresos/Utilidad/Gastos por mes en un solo eje COP. Chips para escoger qué líneas ver (selección guardada en `localStorage` `dashboard.grafico.series`, por defecto ventas/ingresos/utilidad). Colores fijos validados por serie (azul `#257de0`, naranja `#f47230`, aqua `#00b894`, amarillo `#f2a600`), soporta valores negativos, crosshair + tooltip por mes, etiquetas al final de cada línea (se ocultan si chocan) y botón "Ver tabla". Usado en `Dashboard.tsx`.
- `pages/Terceros.tsx` — `/terceros` CRUD completo con tabla (avatares por iniciales, badges Cliente/Proveedor), filtros búsqueda + tipo, fila clickeable → modal edición, botón Eliminar solo para admins (`usuarios.gestionar`)
- `pages/NuevoTercero.tsx` — `/nuevo-tercero` Formulario para crear nuevo tercero. Ruta standalone fuera de financiero, accesible con solo `terceros.gestionar`
- `pages/Cartera.tsx` — `/cartera` Tabla cartera activa con aging (días vencido coloreado, totales), filtro cliente como input texto (búsqueda en tiempo real por nombre/NIT), filtro estado, modal rápido para registrar pago con distribución por factura (foco inicial en **Fecha**; cada factura tiene ✕ para quitarla del pago y un enlace para volver a incluirlas; columnas **% retención** y **Retención** que se calculan una de la otra sobre `base_retencion` = subtotal antes de IVA, y ajustan "A pagar" y el valor total; fila de totales). "Saldo" del modal = saldo antes de retención (`saldo_pendiente + valor_retencion_fuente`, porque `saldo_pendiente` ya la descuenta); la retención ya registrada se precarga. Medio de pago limitado a Efectivo/Transferencia Bancaria, default Transferencia.
- `pages/Pagos.tsx` — `/cartera/pagos` Historial de pagos recibidos. Click en fila activa → modal de edición (fecha, medio, referencia, observaciones) con PUT. Botón anular preservado.
- `pages/NuevoPago.tsx` — `/cartera/nuevo-pago` Página dedicada paso a paso (cliente → facturas → confirmar)
- `pages/Retenciones.tsx` — `/cartera/retenciones` Listado de retenciones realizadas con total acumulado
- `pages/NuevaVenta.tsx` — `/nueva-venta` y `/nueva-venta/:id` (edición). Cliente default "Ventas sin factura" con CC 123456789. Campo Observaciones con auto-focus. Items con dos columnas: Código (input, al perder foco busca producto por código exacto) y Producto (autocomplete por código/nombre, dropdown via `createPortal` para evitar clipping por overflow). Si el producto es inventariable, al crear consume inventario. En modo edición carga datos vía GET y guarda con PUT. Campos **Forma de pago** (Contado/Crédito, por defecto Contado) y **Medio de pago** (por defecto Transferencia Bancaria) — ver pago de contado en Ventas.
- `pages/NuevoGasto.tsx` — `/financiero/nuevo-gasto` Formulario para crear gastos, organizado en 4 secciones: Descripción del gasto, Clasificación, Producto (input búsqueda + lista filtrada con selección que se repliega a badge), Factura de Venta (opcional). Ruta bajo Layout financiero. Al abrir, el foco va al campo **Fecha** (`autoFocus`); el buscador de producto no lleva `autoFocus` (solo recibe foco al limpiar el producto seleccionado).
- `context/ApiContext.tsx` — Métodos: `get`, `post`, `put`, `patch`, `del`, `postXml`, `upload`
- `context/AuthContext.tsx` — Provider con `user`, `token`, `login()`, `logout()`, `hasPermiso()`. Hook `usePermiso(codigo)` y `useAuth()`. Detecta `isFirstRun` automáticamente.

## Autenticación y permisos

### Módulo de usuarios (implementado)
- **Schema**: `usuarios` con tablas `empresas`, `usuarios`, `roles`, `permisos`, `roles_permisos`, `usuarios_roles`
- **Backend**: JWT con jsonwebtoken + bcrypt. Middleware `authenticate` (verifica token) y `authorize(...permisos)` (control granular).
  - `routes/auth.js` — Login público, register (solo primer usuario), me, change-password
  - `routes/usuarios.js` — CRUD usuarios + asignar roles (solo admin)
  - `routes/roles.js` — CRUD roles + asignar permisos (solo admin)
  - `routes/permisos.js` — CRUD permisos (solo admin)
- **Seed automático**: al iniciar servidor, crea 21 permisos + 3 roles (Administrador, Operador, Consultor).
- **Protección**: todas las rutas `/api/*` (excepto auth/health) requieren `authenticate`. Control granular por permiso en cada endpoint.

### 19 permisos del sistema
| Código | Módulo | Descripción |
|--------|--------|-------------|
| `dashboard.ver` | Dashboard | Ver dashboard |
| `facturas.ver` | Facturación | Ver facturas |
| `facturas.crear` | Facturación | Subir XML factura |
| `ventas.ver` | Ventas | Ver items de venta |
| `ventas.crear` | Ventas | Crear/editar ventas manuales |
| `productos.ver` | Productos | Ver catálogo |
| `productos.gestionar` | Productos | Crear/editar productos |
| `gastos.ver` | Gastos | Ver gastos |
| `gastos.gestionar` | Gastos | Crear/editar/eliminar gastos |
| `compras.ver` | Compras | Ver compras |
| `compras.crear` | Compras | Subir XML compra |
| `inventario.ver` | Inventario | Ver stock y movimientos |
| `inventario.gestionar` | Inventario | Consumir inventario |
| `cartera.ver` | Cartera | Ver cartera y pagos |
| `cartera.gestionar` | Cartera | Registrar/anular pagos |
| `terceros.ver` | Terceros | Ver terceros |
| `terceros.gestionar` | Terceros | Crear/editar/eliminar terceros |
| `utilidad.ver` | Utilidad | Ver reporte de utilidad |
| `usuarios.gestionar` | Admin | Gestionar usuarios, roles y permisos |
| `tienda.gestionar` | Tienda | Ver/crear/editar productos publicados en la tienda (id `2606` en `maxan-db/seeds/01_permisos.sql`). El botón Eliminar de la tienda exige `usuarios.gestionar` (admin). |

### Frontend — páginas de administración
- `pages/Login.tsx` — `/login` Formulario login. Link a `/register` si es primera vez.
- `pages/Register.tsx` — `/register` Registro primer usuario (crea empresa + admin). Solo accesible si no hay usuarios.
- `pages/Usuarios.tsx` — `/usuarios` CRUD usuarios con asignación de roles. Solo admin.
- `pages/Roles.tsx` — `/roles` CRUD roles con asignación de permisos por módulo. Solo admin.
- `pages/Backup.tsx` — `/configuracion/backup` Descargar copia de seguridad completa de la BD en formato SQL (.sql) con INSERTs, ejecutable directamente en DBeaver. Al cargar verifica pg_dump (muestra versión o el `detalle` del error); al descargar comprueba la marca de fin y rechaza archivos incompletos.
- `components/ProtectedRoute.tsx` — Wrapper de rutas. Redirige a `/login` si no autenticado. Acepta `permiso` opcional.

### Frontend — ocultación condicional por permisos
- Botones "Nuevo", "Editar", "Eliminar" y formularios de creación se ocultan según `usePermiso("codigo")` en cada página.
- Eliminar terceros requiere `usuarios.gestionar` (admin), no solo `terceros.gestionar`.
- Sidebar filtra secciones enteras si el usuario no tiene el permiso `*.ver` correspondiente.
- Header muestra links "Usuarios" y "Roles" solo para admin (`usuarios.gestionar`).
- "Maxan ERP" en todos los headers es un link a `/` (inicio).

### Flujo first-run
1. AuthProvider detecta `isFirstRun` vía `GET /api/auth/check-first-run`
2. Si `true`, redirige a `/register`
3. Formulario crea empresa + usuario admin con rol Administrador
4. Redirige a `/login`
5. Login devuelve JWT (8h de expiración) almacenado en localStorage

### Roles de cliente y acceso al ERP (portal de soporte, 2026-12-18, rama `portal-soporte`)
- `usuarios.roles.externo` (migración `maxan-db/35_portal_soporte_clientes.sql`) marca los roles de cliente: **Cliente Tienda** y **Cliente Helpdesk**. Se combinan entre sí, nunca con roles internos (`PUT /api/usuarios/:id/roles` → 400).
- `usuarios.usuarios.tercero_id` (empresa cliente, FK `generales.terceros`) y `contacto_id` (FK `generales.contactos`, debe ser de esa empresa). Cliente Helpdesk exige empresa.
- Crear/editar usuario: página `pages/UsuarioForm.tsx` (`/configuracion/usuarios/nuevo` y `/configuracion/usuarios/:id`), con secciones Datos de acceso, Roles (grupos "Equipo Maxan" / "Clientes") y Portal de soporte (empresa + contacto). `Usuarios.tsx` quedó solo como listado.
- Acceso: el login propio (`POST /api/auth/login`) responde 403 `SIN_ACCESO_ERP` si el usuario no tiene ningún rol interno, y `authenticate` responde 403 a tokens con `interno: false` (tokens antiguos sin el campo se aceptan). Es 403 y no 401 para no disparar el redirect SSO en bucle.
- Dev: `docker-compose.dev.yml` corre `nodemon --legacy-watch` y pasa `VITE_WATCH_POLLING=true` (`vite.config.ts` → `server.watch.usePolling`): Docker Desktop en Windows no propaga eventos de archivos y los servidores servían código viejo.

### API del portal de clientes `/api/soporte` (2026-12-18, rama `portal-soporte`)
- `routes/soporte.js` + `controllers/soporte/portalController.js`, montado en `index.js` **antes y fuera de `apiRouter`** (su `authenticate` rechaza cuentas de cliente).
- `middleware/portalSoporte.js` → `autenticarPortal`: verifica el JWT y del token **solo toma el id**; empresa (`tercero_id`), contacto, `activo` y permisos `soporte.*` se leen de la BD en cada petición (cambios de empresa o de acceso aplican sin re-login). Sin `soporte.acceso` → 403 `SIN_ACCESO_SOPORTE`; sin empresa → 403 `SIN_EMPRESA`; inactivo → 401. `permitirPortal(permiso)` usa esos permisos de BD.
- **Regla**: toda consulta filtra por `req.portal.tercero_id`; nunca por parámetros. Recurso/caso/reporte de otra empresa → **404** (no 403).

| Endpoint | Permiso | Notas |
|---|---|---|
| `GET /api/soporte/me` | `soporte.acceso` | usuario, empresa, contacto, permisos |
| `GET /api/soporte/casos?estado=&q=` | `soporte.casos.ver` | `estado=abiertos` = Pendiente + En Progreso |
| `GET /api/soporte/casos/:id` | `soporte.casos.ver` | caso + recursos + bitácora (`autor`, `es_cliente`, `color`) + reportes + `puede_comentar` |
| `POST /api/soporte/casos` | `soporte.casos.crear` | `{titulo, descripcion, recurso_ids?}`; cliente/contacto del usuario, `fuente='Web'`, `estado='Pendiente'`; equipos ajenos → 400 |
| `POST /api/soporte/casos/:id/comentarios` | `soporte.casos.comentar` | detalle tipo `Comentario` con `creado_por` = usuario cliente; caso cerrado → 409 |
| `GET /api/soporte/recursos?q=&tipo=&incluir_inactivos=` | `soporte.recursos.ver` | activos por defecto, con `casos_abiertos` |
| `GET /api/soporte/recursos/:id` | `soporte.recursos.ver` | equipo + casos vinculados |
| `GET /api/soporte/reportes?q=&caso_id=` | `soporte.reportes.ver` | |
| `GET /api/soporte/reportes/:id` | `soporte.reportes.ver` | mismo documento que el ERP (`reportesController.consultarReporte(pool, id, clienteId)`) |

- Verificado en dev con usuario temporal de GRUPO CARPINI vs. MONTACARGAS: 25/25 pruebas (aislamiento, 404 cruzados, creación ignora cliente/contacto/estado del cuerpo, comentario en caso cerrado 409, cambio de empresa y desactivación aplican con el mismo token).
- Ojo: `caso_detalles.creado_por` → `usuarios.usuarios` sin `ON DELETE`: un usuario cliente que comentó no se puede eliminar (desactivarlo).
- **Frontend del portal**: repo aparte `../maxan-soporte` (dev `http://localhost:5177`, Vite hace proxy de `/api/soporte` a este backend). En producción Caddy enrutará `soporte.maxansistemas.com/api/soporte/*` → `127.0.0.1:3001` (mismo dominio: no requiere `CORS_ORIGIN`).
- **Estado de despliegue (2026-12-18): NADA desplegado**. Los 3 commits de la rama `portal-soporte` (`51c4f27`, `9e5dfa7`, `1ec9405`) están sin push. El usuario esperará a tener SMTP de auth y DNS `glpi.`; guía completa en `../maxan-soporte/README.md` → "Guía del primer despliegue". Antes del deploy del ERP: backup + migración 35 en producción.

### Token JWT
- Contenido: `{ id, empresa_id, username, nombres, apellidos, tercero_id, roles[], permisos[], interno }` (`tercero_id`/`interno` desde 2026-12-18)
- Expiración: 8 horas
- Envío: `Authorization: Bearer <token>` en cada request vía interceptor de axios

### SSO delegado (maxan-auth) — Fase 4
> **IMPORTANTE (estado producción, 2026-08)**: a pesar de que `maxan-auth` ya está desplegado y `auth.maxansistemas.com` responde, al entrar a `erp.maxansistemas.com` **NO se redirige a auth**. El ERP sigue usando su login propio. Esto es **esperado** mientras `VITE_AUTH_DELEGATED` no sea `true` en el **build de producción** del frontend. El redirect al SSO solo ocurre cuando el flag está activo en el `.env` que el build de producción compila y se hace rebuild + redeploy.

Integración **FUNCIONAL en dev**. `VITE_AUTH_DELEGATED=true` en `.env.local`.

#### Cómo funciona el login (modo SSO)
Al acceder al ERP **sin sesión** y con el flag activo:
1. `erp.maxansistemas.com` (o cualquier 401) → redirige a `auth.maxansistemas.com/login?app=erp&redirect=https://erp.maxansistemas.com/...`
2. El usuario ingresa credenciales en **auth** → `POST /api/auth/login` (backend auth) valida contra la PostgreSQL compartida (`maxan_db`) y setea cookie httpOnly `maxan_session` en `.maxansistemas.com`.
3. auth redirige de vuelta al ERP con el JWT en la URL: `https://erp.maxansistemas.com/?token=<jwt>`.
4. El `AuthContext` del ERP extrae `?token=` (Effect 1) → lo guarda en localStorage → limpia la URL con `replaceState` → valida con `GET /api/auth/me` (Effect 3) → logueado.
5. Visitas futuras: token en localStorage (Effect 3 valida con `/auth/me`) o restaura por cookie (Effect 2 `fetchAuthSession`).

#### Checklist para activar el SSO en producción
1. **Frontend ERP** (`.env` del build de producción):
   ```
   VITE_AUTH_DELEGATED=true
   VITE_AUTH_URL=https://auth.maxansistemas.com
   ```
   → rebuild + redeploy del frontend (`cd ~/maxan-erp && bash deploy.sh`).
2. **maxan-auth `.env.prod`** (en `~/maxan-auth`): `JWT_SECRET` idéntico al ERP, `DB_USER/DB_PASSWORD/DB_NAME` completos, `COOKIE_DOMAIN=.maxansistemas.com`, `CORS_ORIGINS=https://erp.maxansistemas.com,...`.
3. **Ambos backends** comparten la misma PostgreSQL `maxan_db` vía red `maxan_shared`.

> El redirect NO ocurre solo por desplegar auth: depende de que el **peer (ERP)** apunte a él vía `VITE_AUTH_DELEGATED=true` en su build de producción.

- **Código** (frontend, `frontend/src/`):
  - `lib/authSso.ts` — helper SSO: constantes `AUTH_DELEGATED`/`AUTH_URL`, `authLoginUrl()`, `redirectToAuthLogin()`, `fetchAuthSession()`, `authLogout()`. Lee `import.meta.env.VITE_AUTH_DELEGATED` (`=== "true"`) y `VITE_AUTH_URL` (default `https://auth.maxansistemas.com`).
  - `context/AuthContext.tsx` — con flag activo:
    - **Effect 1** (mount): extrae `?token=<jwt>` de la URL (tras redirect desde auth) → guarda en localStorage → limpia URL con `replaceState`.
    - **Effect 2** (mount): si NO hay token URL, restaura sesión vía `fetchAuthSession()` (cookie cross-origin).
    - **Effect 3** (token change): valida token con `GET /api/auth/me` (Bearer) → setea user y loading. Funciona en ambos modos (delegado y propio).
    - `logout()` revoca cookie en auth.
  - `pages/Login.tsx` — con flag activo redirige a `auth.maxansistemas.com/login?app=erp&redirect=...`.
  - `lib/api.ts` — con flag activo, un 401 redirige a auth (guardando la URL actual) en vez de `/login`.
  - `vite-env.d.ts` + `.env.example` — tipado de las variables y plantilla.
- **Backend ERP sin cambios**: el middleware `authenticate` valida el JWT emitido por auth (mismo `JWT_SECRET` de producción). El payload es idéntico.
- **Cómo habilitar**: en el frontend, `VITE_AUTH_DELEGATED=true` y `VITE_AUTH_URL=https://auth.maxansistemas.com` (o `http://localhost:5175` para probar local). Rebuild + redeploy del frontend.
- **Dev local**: auth dev usa cookie `sameSite: "lax"` + `secure: false` (HTTP). ERP consume token via `?token=` en URL tras redirect.
- **Flujo SSO dev completo**:
  1. ERP sin sesión → redirige a `localhost:5175/login?app=erp&redirect=http://localhost:5173/`
  2. Auth login → setea cookie + redirige a `localhost:5173/?token=<jwt>`
  3. ERP extrae token de URL → valida con `/auth/me` → logueado
  4. Visitas futuras: token en localStorage → Effect 3 valida con `/auth/me`

## Schemas SQL (centralizado)
> El esquema de la BD compartida del ecosistema ya **NO vive en este repo**. La única fuente de verdad es el repositorio **`github.com/Abenthan/maxan-db`** (clonado como `../maxan-db` junto a este proyecto). Este repo **no** tiene carpeta `db/`.
>
> - `../maxan-db/init/` — Esquema completo del ecosistema (x00_core, schemas 01..08, tienda 09, vistas 90, FKs cross-schema 99). El `postgres` de `docker-compose.dev.yml` y `docker-compose.prod.yml` lo monta en `docker-entrypoint-initdb.d` y se ejecuta automáticamente al crear el volumen la primera vez.
> - `../maxan-db/seeds/` — Datos maestros idempotentes (permisos, roles, catálogos). No se montan en initdb automático; se aplican manualmente/por deploy.
> - `../maxan-db/legacy/` — Historial de `db/` del monolito (01..26 + migrar_* + fix_*) archivado solo como referencia, NO fuente del init.
> - `../maxan-db/design.md` — Documentación del diseño y del ensamblado del esquema.
>
> Si pasas a trabajar con una copia de este repo sin `maxan-db` al lado, clónalo: `git clone https://github.com/Abenthan/maxan-db.git`.

## Schema `generales` (tablas compartidas entre módulos)
- **terceros** — Clientes, proveedores y emisores (migrado desde `facturacion.terceros`).
  - FK desde `facturacion.ventas.emisor_id`, `facturacion.ventas.receptor_id`, `compras.facturas_compra.proveedor_id`, `compras.facturas_compra.receptor_id`, `gastos.gastos.proveedor_id`, `cartera.pagos.cliente_id`, `helpdesk.recursos.cliente_id`, `helpdesk.casos.cliente_id`, `generales.contactos.cliente_id`.
  - Endpoint: `GET/POST/PUT/DELETE /api/terceros` (sin cambios en la ruta).
- **contactos** — Personas de contacto de clientes (`generales.terceros`). FK desde `helpdesk.casos.contacto_id` y `helpdesk.casos_contactos.contacto_id`.
  - Endpoint: `GET/POST/PUT/DELETE /api/generales/contactos`
  - Permisos: `helpdesk.casos.ver` (lectura), `helpdesk.casos.gestionar` (escritura)
  - Anteriormente en `helpdesk.contactos`, migrado a `generales.contactos` para uso cross-module (helpdesk + CRM futuro).

## Dependencias adicionales
### Backend
- `multer` (upload XML en compras)
- `jsonwebtoken` + `bcrypt` (autenticación JWT)
- `cors` (CORS middleware)
### Frontend
- `xlsx` (exportar Excel en facturas)
- `axios` (API calls, ya incluido)
- `react-router-dom` (ruteo, ya incluido)

## Problemas resueltos
1. **CUFE no encontrado** → búsqueda en `InvoiceControl.UUID/CUFE/CUDE` y fallback en `Invoice.UUID/CUFE/CUDE`
2. **NIT/CC vacío** → fallback a `PartyLegalEntity.CompanyID` con `schemeName`
3. **Elementos como array** → `safeArray()` para normalizar
4. **HTML entities en JSX** → usar caracteres Unicode reales (↑↓↕) en lugar de `&#8593;`
5. **Docker Desktop detenido** → las páginas fallaban con "Internal Server Error" porque el contenedor PostgreSQL no estaba disponible. Solución: iniciar Docker Desktop.
6. **NuevaCompra guardaba inmediatamente** → se separó en dos pasos: `POST /api/compras/parsear-xml` (solo parseo) + botón "Guardar" que llama `POST /api/compras/upload` (multipart).
7. **IVA de compra no registrado como gasto** → ahora se distribuye proporcionalmente por cada ítem (`item.valor_linea / subtotal_total` x `impuesto.valor`).
8. **Gastos sin PUT** → se agregó `PUT /api/gastos/:id` y `api.put` en el context, permitiendo editar desde la misma página.
9. **Trigger creaba entradas para cualquier gasto con producto** → ahora solo crea entrada si `clasificacion = 'Suministros'` (evita stock falso para IVA, transportes, etc.)
10. **VentasItems sin asignación de producto** → se agregó `producto_id` column en `ventas_items` + `PUT /api/ventas/items/:id` + frontend con dropdown y botón Consumir
11. **Per-product utility view** → `vw_utilidad_productos` en schema inventario (costo adquisiciones, ingresos ventas, otros costos)
12. **Filtro cliente en Cartera como input** → se cambió de `<select>` a `<input>` con filtrado client-side por nombre/NIT, eliminando dependencia de `/cartera/clientes-deuda`
13. **Medios de pago limitados** → en Cartera y Pagos solo se muestran Efectivo y Transferencia Bancaria, default Transferencia
14. **Edición de pagos** → se agregó `PUT /api/cartera/pagos/:id` y modal de edición en Pagos.tsx al hacer click en fila activa
15. **Retenciones en pagos** — columna editable "Retención" en modal de pago (Cartera.tsx y NuevoPago.tsx). Al pagar se guarda `ventas.valor_retencion_fuente`. El trigger descuenta retención del saldo: si `pago + retención >= total` → factura pagada. Migración `11_retenciones_ventas_items.sql`: columna en `ventas_items`, trigger y vistas actualizados.
16. **Página Retenciones** — `/cartera/retenciones` lista facturas con retención > 0 con total acumulado.
17. **Observaciones en NuevaVenta** — se agregó columna `observaciones TEXT` en `facturacion.ventas` + textarea en formulario con auto-focus.
18. **Productos en items de NuevaVenta** — items cambiaron de texto libre a búsqueda de productos por código/nombre con autocomplete; columna "Código" con búsqueda por código exacto al perder foco.
19. **Default "Ventas sin factura"** — al cargar `/nueva-venta` se preselecciona el tercero "Ventas sin factura" (CC 123456789) y el foco va al campo Observaciones.
20. **Edición de ventas manuales** — se agregó `GET/PUT /api/ventas/:id` (solo si `cufe IS NULL`), ruta `/nueva-venta/:id`, botón "Editar" en VentasItems para ventas sin factura.
21. **Numeración consecutiva VEN1...VENn** — migración `13_secuencia_ventas_manual.sql` crea secuencia `facturacion.ventas_manual_seq`; las ventas manuales ahora se numeran `VEN1`, `VEN2`, etc. en lugar de `VENTA-{timestamp}`.
22. **Observaciones en detalle de factura** — migración `14_vw_facturas_resumen_observaciones.sql` agrega `observaciones` a la vista. Se muestra condicionalmente en `Factura.tsx`.
23. **Botón Ver en Cartera** — se agregó botón "Ver" en `pages/Cartera.tsx` que abre `/factura/:id` en nueva pestaña.
24. **Script .bat se cerría inmediatamente** → el contenido era PowerShell pero se descargaba como `.bat`, ejecutándose en CMD. Solución: el backend ahora genera un wrapper `.bat` que invoca PowerShell con `-EncodedCommand` (Base64 UTF-16LE) evitando problemas de escaping.
25. **Endpoint detectar-pc requería token JWT** → el script PowerShell se ejecuta en el PC del cliente sin acceso al token. Solución: mover `POST /detectar-pc` fuera del middleware `authenticate`, montándolo en `app` antes del apiRouter.
26. **Auto-guardado de PC sin revisión** → el script guardaba automáticamente en BD si recibía `cliente_id`. Se cambió a flujo de dos pasos: los datos se almacenan temporalmente en memoria (`Map` en el controller), el técnico los revisa en pantalla y decide si guardar.
27. **RecursoDetalle sin edición** → no había forma de editar un recurso helpdesk. Se agregó modo edición inline con formulario completo (campos fijos + `atributos` JSONB: tipo_almacenamiento, chip_video, memoria_video_mb). Guarda vía `PUT /api/helpdesk/recursos/:id`.
28. **pg_dump no disponible en host** → la BD está en Docker, `pg_dump` no está en Windows. Solución: el endpoint `GET /api/backup/descargar` ejecuta `docker exec -i maxan_db_dev pg_dump ...` en lugar de llamar a pg_dump directamente. Configurable via `DB_USE_DOCKER=false` en `.env` para entornos con pg_dump nativo.
29. **Varios recursos por caso helpdesk** — se agregó tabla pivote `helpdesk.casos_recursos` (M2M entre casos y recursos). Migración `21_casos_recursos.sql`. Backend con 3 nuevos endpoints (GET/POST/DELETE). Frontend: multiselect en CasoNuevo, chips + vincular/desvincular en CasoDetalle, columna en Casos, sección inversa en RecursoDetalle.
30. **ApiContext sin método patch** — `CasoDetalle.tsx` usaba `api.patch` que no existía en el context. Se agregó `patch` a la interfaz, implementación y value del provider.
31. **Configuración sin HelpdeskProvider** — `ConfiguracionRoutes` en `App.tsx` usaba `<HelpdeskLayout>` sin estar envuelta en `<HelpdeskProvider>`, causando error `useHelpdesk debe usarse dentro de HelpdeskProvider`. Solución: agregar `<HelpdeskProvider>` en la ruta `/configuracion/*`.
32. **Backup cambiado a full SQL script** — `GET /api/backup/descargar` cambió de `-Fc` (formato binario `.dump`) a `--column-inserts` (SQL plano `.sql`) con `DROP SCHEMA ... CASCADE` prependido manualmente (en lugar de `--clean` que causaba conflictos de dependencias). Genera dump completo (schema + data) ejecutable directamente en DBeaver.
33. **Puerto BD cambiado a 5433** — `docker-compose.dev.yml` cambió de `5432:5432` a `5433:5432` para evitar conflicto con `maxanbotdb` en el servidor. `backend/.env` actualizado con `DB_PORT=5433`.
34. **`\restrict` y `\unrestrict` de pg_dump 16** — pg_dump 16 agrega meta-comandos psql `\restrict`/`\unrestrict` que no son SQL válido y causaban syntax error en DBeaver. Solución: filtro stream que remueve líneas que empiezan con `\restrict` o `\unrestrict`.
35. **POST /api/auth/seed-admin** — endpoint para crear admin inicial en producción (alternativa a `/register`). Crea empresa + usuario admin + asigna rol Administrador. Útil cuando el flujo first-run no está disponible.
36. **Backend .env DB_PORT corregido** — `backend/.env` tenía `DB_PORT=5433` pero el contenedor PostgreSQL en desarrollo usaba `5432:5432` (no el `5433:5432` del compose). Corregido a `DB_PORT=5432`.
37. **HelpdeskNav oculto en /recursos** — el nav solo se mostraba cuando `cliente` estaba seleccionado (`{cliente && <HelpdeskNav />}`), pero pestañas como "Todos los Recursos" y "Categorías" no requieren cliente. Solución: cambiar a siempre mostrar `<HelpdeskNav />` (las pestañas ya se filtran internamente).
38. **CasoDetalle sin modo edición** — no había forma de editar campos del caso (título, descripción, categoría, técnico, contacto). Se agregó botón "Editar" con toggle inline siguiendo el patrón de RecursoDetalle. Guarda vía `PUT /helpdesk/casos/:id`.
39. **helpdesk.contactos movido a generales.contactos** — la tabla de contactos estaba en `helpdesk` pero es necesaria para CRM y otros módulos. Se creó schema `generales`, se migró la tabla y se actualizaron FKs y rutas. Migración en `db/migrar_contactos_a_generales.sql`.
40. **Edición de detalles de caso** — se agregó `PUT /helpdesk/casos/:id/detalles/:detalleId` con UPDATE dinámico. Cada detalle en la bitácora es editable inline (contenido, tipo, fecha, recurso asociado). Validación: fecha del detalle >= fecha de creación del caso.
41. **Nuevos tipos de detalle** — se agregaron "Novedad" y "Observaciones" a la CHECK constraint de `helpdesk.caso_detalles.tipo`.
42. **Recurso asociado a detalle** — columna `recurso_id` en `helpdesk.caso_detalles` (FK → `helpdesk.recursos`). Al crear o editar un detalle se puede seleccionar un recurso vinculado al caso.
43. **Asignación de cliente en Casos.tsx** — columna "Cliente" clickeable que abre modal de búsqueda de terceros para asignar/cambiar cliente. Si hay cliente en HelpdeskContext, se asigna automáticamente. Checkbox "Sin cliente" en filtros.
44. **UPDATE dinámico en casos** — `actualizar` en `casosController.js` ahora solo actualiza los campos enviados en el body, evitando que campos no enviados se pongan NULL.
45. **Requerimiento de SQL habilitado** — se habilitó `require('pg').defaults.parseInt8 = true` para que los IDs grandes no pierdan precisión al serializarse como número.
46. **Tipos de detalle como maestro** — se creó `helpdesk.tipos_detalle` (id, nombre, color) con FK desde `caso_detalles.tipo`, reemplazando el CHECK constraint. CRUD backend + página `/helpdesk/tipos-detalle` con admin visual. Migración `23_tipos_detalle.sql`.
47. **Configuración Helpdesk** — nueva página `/helpdesk/configuracion` con cards de acceso a Categorías, Tipos de Detalle y Todos los Recursos. HelpdeskNav simplificado: se eliminaron esas 3 pestañas individuales + Mantenimientos, reemplazadas por una sola pestaña "Configuración".

80. **Fechas mostradas un día antes (gasto 137: 14/07 → 13/07)** — el backend corre en UTC y node-pg serializa columnas `DATE` como medianoche UTC (`"2026-07-14T00:00:00.000Z"`); `new Date(v).toLocaleDateString("es-CO")` en el navegador (UTC−5) lo pasa al día anterior. Además `new Date().toISOString().slice(0,10)` como "hoy" da el día siguiente después de las 7 p. m. Solución (2026-12-10): `lib/fechas.ts` → `fechaDia(v)` (formatea DD/MM/YYYY tomando el YYYY-MM-DD tal cual, sin zona horaria) y `hoyLocal()`. Aplicado en **todas** las páginas con columnas DATE (Gastos, NuevoGasto, GastosPorVentaItem, Facturas + Excel, Factura, VentasItems, Cartera, NuevoPago, Ingresos, Retenciones, Dashboard, Compras, CompraDetalle, IngresosInventario + Excel, MovimientosInventario (entradas), Mantenimientos, MantenimientoDetalle, `lib/notasCredito.formatFecha`, `CuentaCobroDocumento`) y `hoyLocal()` en todos los "hoy" por defecto (Cartera, NuevoPago, NuevaVenta, NuevoAnticipo, NuevoIngresoInventario, MantenimientoNuevo, nombre del Excel de Facturas). Se dejaron con `new Date` los timestamps reales: `created_at` de casos/recursos helpdesk, salidas de inventario (`s.created_at AS fecha`) y `fechaCorta`/`fechaHora` de `lib/reportes.ts` (solo se usan con timestamps de helpdesk). `lib/anticipos.formatFecha` y `Pagos.formatDate` ya armaban la fecha local por partes (correctos). **Regla**: para columnas DATE usar `fechaDia`, nunca `new Date(...).toLocaleDateString`; para "hoy" usar `hoyLocal()`, nunca `toISOString().slice(0,10)`.

81. **VEN24 con margen 100 % (inventario consumido y luego "perdido")** — `inventario.salidas.factura_item_id` → `ventas_items(id)` es `ON DELETE CASCADE`. `PUT /api/ventas/:id` borra y recrea los ítems: la cascada borraba las salidas **sin devolver** `entradas.cantidad_disponible`, y ni backend ni frontend volvían a consumir → la venta quedaba sin costo (margen 100 %) y la unidad desaparecía del stock. `DELETE /api/ventas/:id` tenía el mismo problema. Además, editar una venta con gastos vinculados fallaba por la FK de `gastos.venta_item_id` (sin cascada). Afectados en prod (2026-12-10): VEN24 (ítem 182 ← entrada 37, Kaspersky $228.650), VEN8 (ítem 75 ← entrada 15, Hub ORICO $29.411,76) y entrada 11 (disco Kingston NV3 $273.109,24) sin venta actual (probablemente VEN5 o VEN14, eliminadas). Corrección de código: `services/inventarioFifo.js` (`consumirFIFO`, `revertirConsumos`); `PUT /ventas/:id` devuelve el stock, suelta y re-vincula gastos/casos/mantenimientos por `numero_linea`, y re-consume FIFO en la misma transacción (si falta stock guarda igual y devuelve `errores_inventario`, como al crear); `DELETE` devuelve el stock antes de borrar; `POST /inventario/consumir` usa el mismo servicio. **Datos reparados en prod (2026-12-10)** con `maxan-db/34_reparar_consumos_inventario_perdidos.sql` (backup previo `~/maxan-db/backups/dump-maxan_erp-202612101437-pre-reparar-consumos.dump`): se re-insertaron salida + detalle de VEN24 (ítem 182 ← entrada 37, utilidad $170.350) y VEN8 (ítem 75 ← entrada 15, utilidad $20.000) sin tocar `cantidad_disponible`. La entrada 11 (disco Kingston NV3) se deja consumida sin salida: el usuario confirmó que se vendió en una venta ya eliminada.

## Cálculo de utilidad (`vw_utilidad_productos`)
- **costo_adquisiciones** = SUM(entradas.cantidad × costo_unitario) — todo lo que entró a inventario (gastos Suministros que generan entrada via trigger)
- **ingreso_ventas** = SUM(ventas_items.valor_linea) de las líneas con `producto_id`, neto de NC aplicadas y sin facturas anuladas/rechazadas. **Ya no depende de `salidas`**: los servicios y productos no inventariables también suman ingreso.
- **otros_costos** = gastos con `producto_id` que no son Suministros (más los Suministros cuyo producto **no** es inventariable, porque no generan entrada) **+** gastos vinculados a líneas de venta (`venta_item_id`), atribuidos al producto de la línea.
- **utilidad** = ingreso_ventas - costo_adquisiciones - otros_costos
- **Importante**: para productos inventariables los gastos Suministros crean entrada y no se cuentan en otros_costos (evita doble conteo). Para productos no inventariables no hay entrada, así que sí se cuentan. Los gastos con `venta_item_id` nunca tienen `producto_id` ni generan entrada → no hay doble conteo.
- Migración: `maxan-db/31_utilidad_productos_servicios.sql` (vista también en `init/90_vistas.sql`).

## Vinculación gastos operativos a items de venta

Un gasto operativo (ej: "Transporte para mantenimiento") se puede vincular a un `venta_item_id` específico para que su costo se refleje SOLO contra esa línea de factura, no contra todas las ventas de ese producto.

### Cómo funciona
- `gastos.gastos.venta_item_id` → FK a `facturacion.ventas_items(id)`
- Excluyente: no puede tener `producto_id` Y `venta_item_id` al mismo tiempo (CHECK constraint)
- `vw_utilidad_items` suma `SUM(gastos.valor_total) WHERE venta_item_id IS NOT NULL` como `costo_directo` por línea
- `PUT /api/gastos/:id/vincular` **libera `producto_id`** al vincular (necesario por el CHECK). Si el gasto alimenta inventario (producto inventariable) responde 400: ese costo debe pasar por FIFO (asignar producto al ítem + consumir), no vincularse directo.

### Frontend: Gastos.tsx
- Tabla con filtros y filas clickeables para editar en modal
- Botón "Producto" por fila → modal VinculoProductoModal
- El formulario de creación está en `/financiero/nuevo-gasto` (NuevoGasto.tsx)

### Frontend: VentasItems.tsx (página `/ventas-items`)
- Columnas: Fecha, Venta, #, Descripción, Cliente, Cant, Vr Unit, Total, **Acción**
- Botones en Acción:
  - **Producto**: modal para seleccionar producto → hace `PUT /api/ventas/items/:id` (producto_id) + `POST /api/inventario/consumir` (FIFO)
  - **Ver**: navega a `/factura/:id`
  - **Gastos**: navega a `/ventas-items/:id/gastos`
- Ya NO tiene columna Producto dropdown ni botón Consumir en la tabla

### Nueva página: `/ventas-items/:id/gastos`
- Componente: `pages/GastosPorVentaItem.tsx`
- Muestra info del item de venta (factura, cliente, descripción, valor)
- **Tabla 1**: Gastos vinculados (`GET /api/gastos?venta_item_id=X`), cada fila con botón "Desvincular"
- **Tabla 2**: Gastos sin vínculo (`GET /api/gastos?sin_vinculo=true`), cada fila con botón "Vincular"
- Entre ambas tablas: filtros de búsqueda por descripción + rango de fechas para gastos sin vincular
- Filas clickeables: abren modal para editar el gasto (fecha, clasificación, descripción, valor unitario, cantidad)
- Vincular/Desvincular usa `PUT /api/gastos/:id/vincular` con body `{ venta_item_id: X|null }`

### Backend: gastosController.js
- `GET /api/gastos` — nuevos filtros: `?venta_item_id=X`, `?sin_vinculo=true`
- `PUT /api/gastos/:id` — ahora actualiza `venta_item_id` también (con validación mutex producto_id)
- `PUT /api/gastos/:id/vincular` — endpoint dedicado para vincular/desvincular (solo actualiza venta_item_id, sin validaciones de otros campos)

## Migración CSV a Gastos

Script en `backend/scripts/importar-gastos-csv.js` para importar gastos desde archivos CSV bancarios.

### Formato esperado del CSV
- Delimitador: `;` (punto y coma)
- Columnas: `Fecha;Descripcion;Valor`
- Fecha: formato `DD-mmm` (ej. `6-may`, `21-jun`) — mes en español abreviado (ene, feb, mar, abr, may, jun, jul, ago, sep, oct, nov, dic)
- Valor: formato `$ X.XXX` (pesos colombianos con . como separador de miles)
- Primera línea = encabezado (se salta)
- Año = año actual del sistema
- Clasificación asignada: `Administrativo`

### Cómo usar
```bash
cd backend
node scripts/importar-gastos-csv.js
```

### Para importar otro archivo CSV
1. Colocar el archivo en `Archivos/`
2. Editar `backend/scripts/importar-gastos-csv.js`:
   - Cambiar `csvName` con el nombre del archivo
   - Si el formato cambia (clasificación diferente, columnas distintas), ajustar el parseo
3. Ejecutar: `node scripts/importar-gastos-csv.js`

## Comandos
```bash
# Levantar BD
docker-compose -f docker-compose.dev.yml up postgres

# Backend (puerto 3000)
cd backend && npm run dev

# Frontend
cd frontend && npm run dev

# Consultar BD
docker exec -it maxan_db_dev psql -U maxan_user -d maxan_erp

# Limpiar BD
docker exec -it maxan_db_dev psql -U maxan_user -d maxan_erp -c "TRUNCATE TABLE facturacion.factura_archivos, facturacion.factura_impuestos, facturacion.factura_respuestas_dian, facturacion.ventas_items, facturacion.ventas, generales.terceros, compras.facturas_compra_archivos, compras.facturas_compra, gastos.gastos, inventario.salida_detalle, inventario.salidas, inventario.entradas, inventario.productos, inventario.categorias CASCADE;"

# Backup BD (dump completo: DROP+CREATE+INSERT, ejecutable en DBeaver)
curl -H "Authorization: Bearer <token>" http://localhost:3000/api/backup/descargar -o backup.sql

# Restaurar backup en producción
# Abrir backup.sql en DBeaver y ejecutar como script en la BD de producción
# O desde consola:
docker exec -i maxan_db_dev psql -U maxan_user -d maxan_erp < backup.sql

# Restaurar backup en producción
# Abrir backup.sql en DBeaver y ejecutar como script en la BD de producción
# O desde consola:
docker exec -i maxan_db_dev psql -U maxan_user -d maxan_erp < backup.sql
```

## Conexión BD (desarrollo)
- Host: localhost:5433 (mapeado desde contenedor maxan_db_dev)
- User: maxan_user
- Pass: dev_password_segura
- DB: maxan_erp
- Schema: facturacion, compras, inventario, gastos, cartera, usuarios, generales, helpdesk, public

## Notion
- Token almacenado en `D:\Desarrollos\maxan-erp\.env` como `NOTION_TOKEN`
- Usar variable de entorno `$env:NOTION_TOKEN` en scripts

## Módulo Helpdesk

### Schema `helpdesk` (db/16_helpdesk_schema.sql, db/17_helpdesk_atributos.sql)
- **categorias_mantenimiento** — 7 categorías: Preventivo, Correctivo, Instalación, Diagnóstico, Remoto, Formateo, Redes
- **recursos** — Equipos informáticos de clientes (Computador, Hosting, Office 365, Red, etc.)
  - FK: `cliente_id` → `generales.terceros(id)`
  - `serial` UNIQUE para detección de duplicados
  - `tipo` FK → `helpdesk.tipos_recurso(nombre)` (tabla maestra, adminitrable desde `/nuevo-recurso`)
  - Columnas fijas: marca, modelo, serial, procesador, memoria_gb, almacenamiento_gb, sistema_operativo
  - `atributos JSONB` — Campos variables según el tipo (tipo_almacenamiento, chip_video, memoria_video_mb, plan, licencias, fecha_vencimiento, proveedor, dominio, IP, firmware, etc.)
- **tipos_recurso** — Maestro de tipos (Computador, Hosting, Office 365, Red, Celular, Impresora, Servidor, UPS, Cámara, Otro). CRUD via modal ⚙ en `/nuevo-recurso`.
- **mantenimientos** — Tickets/casos de soporte vinculados a un recurso
  - Estados: Pendiente → En Progreso → Completado → Facturado / Cancelado
  - Costos: mano_obra + repuestos = costo_total (GENERATED ALWAYS)
  - Vincular a `facturacion.ventas_items` para facturación
- **mantenimiento_detalles** — Bitácora de cada mantenimiento (comentarios, diagnóstico, solución, repuestos)

### Seed desde Notion
La migración `16_helpdesk_schema.sql` incluye:
- 14 clientes como `generales.terceros` (Gestión Calidad, Transglobal, Montacargas, Promatel, etc.)
- 35+ recursos informáticos migrados desde la base de Notion "Recursos Informáticos"

### Backend — Rutas
| Endpoint | Método | Permiso | Descripción |
|----------|--------|---------|-------------|
| `/api/helpdesk/recursos` | GET | `helpdesk.ver` | Listar recursos (filtros: `q`, `cliente_id`, `tipo`) |
| `/api/helpdesk/recursos/:id` | GET | `helpdesk.ver` | Obtener recurso |
| `/api/helpdesk/recursos` | POST | `helpdesk.gestionar` | Crear recurso |
| `/api/helpdesk/recursos/:id` | PUT | `helpdesk.gestionar` | Actualizar recurso |
| `/api/helpdesk/recursos/:id` | DELETE | `helpdesk.gestionar` | Eliminar recurso |
| `/api/helpdesk/recursos/script` | GET | `helpdesk.ver` | Generar script PowerShell para detectar PC (query params: `?session=UUID&cliente_id=X`, `?format=bat`) |
| `/api/helpdesk/recursos/detectar-pc` | POST | **Público** (sin auth) | Recibir datos desde script PS — almacena en memoria con `session_code` |
| `/api/helpdesk/recursos/detectar-pc/pending/:session_code` | GET | `helpdesk.ver` | Obtener datos pendientes de detección del PC |
| `/api/helpdesk/mantenimientos` | GET/POST | `helpdesk.ver`/`.gestionar` | CRUD mantenimientos |
| `/api/helpdesk/mantenimientos/:id` | GET/PUT | `helpdesk.ver`/`.gestionar` | CRUD mantenimientos |
| `/api/helpdesk/detalles/:mantenimiento_id` | GET/POST | `helpdesk.ver`/`.gestionar` | Bitácora de mantenimiento |
| `/api/helpdesk/categorias-mantenimiento` | GET | `helpdesk.ver` | Listar categorías |
| `/api/helpdesk/casos` | GET/POST | `helpdesk.casos.ver`/`.gestionar` | CRUD casos de soporte (POST acepta `recurso_ids[]`) |
| `/api/helpdesk/casos/:id` | GET/PUT | `helpdesk.casos.ver`/`.gestionar` | Obtener/editar caso (PUT acepta `recurso_ids[]` para reemplazar vínculos) |
| `/api/helpdesk/casos/:id/estado` | PATCH | `helpdesk.casos.gestionar` | Cambiar estado + registrar solución |
| `/api/helpdesk/casos/:id/detalles` | GET/POST | `helpdesk.casos.ver`/`.gestionar` | Bitácora del caso |
| `/api/helpdesk/casos/:id/recursos` | GET | `helpdesk.casos.ver` | Listar recursos vinculados al caso |
| `/api/helpdesk/casos/:id/detalles/:detalleId` | PUT | `helpdesk.casos.gestionar` | Editar detalle (contenido, tipo, created_at, recurso_id). Validación: created_at >= caso.created_at. UPDATE dinámico. |
| `/api/helpdesk/casos/:id/recursos` | GET | `helpdesk.casos.ver` | Listar recursos vinculados al caso |
| `/api/helpdesk/casos/:id/recursos` | POST | `helpdesk.casos.gestionar` | Vincular recurso(s) al caso (`{ recurso_ids: [1,2] }`) |
| `/api/helpdesk/casos/:id/recursos/:recurso_id` | DELETE | `helpdesk.casos.gestionar` | Desvincular recurso del caso |
| `/api/generales/contactos` | GET/POST | `helpdesk.casos.ver`/`.gestionar` | CRUD contactos de clientes (uso cross-module) |
| `/api/generales/contactos/:id` | GET/PUT/DELETE | `helpdesk.casos.ver`/`.gestionar` | CRUD contacto individual |
| `/api/helpdesk/contactos` | GET/POST | `helpdesk.casos.ver`/`.gestionar` | CRUD contactos (compatibilidad, tabla en generales) |
| `/api/helpdesk/contactos/:id` | GET/PUT/DELETE | `helpdesk.casos.ver`/`.gestionar` | CRUD contacto individual (compatibilidad) |
| `/api/helpdesk/categorias-caso` | GET/POST | `helpdesk.casos.ver`/`.gestionar` | Categorías editables de caso |
| `/api/helpdesk/categorias-caso/:id` | PUT/DELETE | `helpdesk.casos.gestionar` | Editar/eliminar categoría |
| `/api/helpdesk/tipos-recurso` | GET | `helpdesk.ver` | Listar tipos de recurso |
| `/api/helpdesk/tipos-recurso` | POST | `helpdesk.gestionar` | Crear tipo de recurso |
| `/api/helpdesk/tipos-recurso/:id` | DELETE | `helpdesk.gestionar` | Eliminar tipo de recurso (solo si no está en uso) |
| `/api/helpdesk/tipos-detalle` | GET | `helpdesk.casos.ver` | Listar tipos de detalle (Comentario, Diagnóstico, etc.) |
| `/api/helpdesk/tipos-detalle` | POST | `helpdesk.casos.gestionar` | Crear tipo de detalle (nombre + color) |
| `/api/helpdesk/tipos-detalle/:id` | DELETE | `helpdesk.casos.gestionar` | Eliminar tipo de detalle (solo si no está en uso) |
| `/api/helpdesk/reportes` | GET | `helpdesk.reportes.ver` | Listar reportes (filtros: `cliente_id`, `caso_id`, `q`) — incluye datos del caso y cliente |
| `/api/helpdesk/reportes/:id` | GET | `helpdesk.reportes.ver` | Documento completo: reporte + caso + cliente + contacto + técnico + `recursos` + `detalles` (bitácora) en JSON |
| `/api/helpdesk/reportes` | POST | `helpdesk.reportes.gestionar` | Crear reporte `{ idCaso }` → devuelve `numeroReporte` consecutivo (arranca en 1000) |

### Frontend — Páginas
| Ruta | Componente | Permiso | Descripción |
|------|-----------|---------|-------------|
| `/helpdesk` | `Clientes.tsx` | `helpdesk.ver` | Seleccionar cliente para trabajar |
| `/helpdesk/clientes/:id` | `ClienteDetalle.tsx` | `helpdesk.ver` | Recursos del cliente |
| `/helpdesk/recursos` | `Recursos.tsx` | `helpdesk.ver` | Listado de recursos con columnas: Nombre, Cliente, Tipo, Marca, Modelo, Serial, Estado (Activo/Inactivo), Observaciones. Botones + Nuevo y + Detectar PC. |
| `/helpdesk/recursos/:id` | `RecursoDetalle.tsx` | `helpdesk.ver` | Detalle del equipo + historial de mantenimientos + **casos de soporte vinculados**. Modo edición con campos fijos y `atributos` (tipo disco, chip video, VRAM). Botón Eliminar solo para admins (`usuarios.gestionar`). |
| `/helpdesk/nuevo-recurso` | `NuevoRecurso.tsx` | `helpdesk.gestionar` | Formulario completo para crear cualquier tipo de recurso. Select tipo desde API + ⚙ para administrar tipos. |
| `/helpdesk/obtener-pc` | `RegistrarPC.tsx` | `helpdesk.gestionar` | Detectar PC: script PS + formulario manual. Cliente desde contexto (no dropdown). |
| `/helpdesk/casos` | `Casos.tsx` | `helpdesk.casos.ver` | Listado de casos con filtros (búsqueda, estado, **checkbox "Sin cliente"**), tabla con #, título, **cliente clickeable (modal asignación)**, recursos, categoría, técnico, estado. Si hay cliente en contexto, se asigna automáticamente al hacer clic. |
| `/helpdesk/casos/nuevo` | `CasoNuevo.tsx` | `helpdesk.casos.gestionar` | Formulario crear caso: título, descripción, categoría, técnico, cliente con búsqueda, **recursos multiselect** filtrado por cliente. |
| `/helpdesk/casos/:id` | `CasoDetalle.tsx` | `helpdesk.casos.ver` | Detalle del caso con **recursos vinculados (chips + desvincular)**, bitácora, cambio de estado (Iniciar/Completar/Cancelar), campo de solución al cerrar. Botón "+ Vincular recurso" con selector. **Modo edición inline** (título, descripción, categoría, técnico, contacto, fecha de creación) con botón "Editar" para usuarios con `helpdesk.casos.gestionar`. **Detalles editables inline** (contenido, tipo, fecha, recurso asociado). Tipos cargados desde API: Comentario, Diagnóstico, Solución, Acuerdo, Sistema, Novedad, Observaciones. |
| `/helpdesk/categorias-caso` | `CategoriasCaso.tsx` | `helpdesk.casos.gestionar` | Administrar categorías (agregar/eliminar con selector de color). |
| `/helpdesk/tipos-detalle` | `TiposDetalle.tsx` | `helpdesk.casos.gestionar` | Administrar tipos de detalle (agregar/eliminar con selector de color). |
| `/helpdesk/configuracion` | `ConfiguracionHelpdesk.tsx` | `helpdesk.ver` | Página de configuración Helpdesk con cards de acceso a Categorías, Tipos de Detalle y Todos los Recursos. |
| `/helpdesk/reportes` | `Reportes.tsx` | `helpdesk.reportes.ver` | Listado de reportes (filtrado por cliente del HelpdeskContext, o de todos si no hay cliente), búsqueda, botón **+ Nuevo reporte** (modal para elegir caso) y **Ver** por fila (sin descarga de PDF). |
| `/helpdesk/reportes/:id` | `ReporteDetalle.tsx` | `helpdesk.reportes.ver` | Documento en pantalla (membrete + logo) con botones **Imprimir** (`window.print()`, imprime solo el reporte) y **Ver caso**. |

### Permisos (seed automático)
| Código | Módulo | Descripción |
|--------|--------|-------------|
| `helpdesk.ver` | Helpdesk | Ver recursos y mantenimientos |
| `helpdesk.gestionar` | Helpdesk | Crear/editar recursos y mantenimientos |
| `helpdesk.casos.ver` | Helpdesk | Ver casos de soporte |
| `helpdesk.casos.gestionar` | Helpdesk | Crear/editar/cerrar casos de soporte |
| `helpdesk.reportes.ver` | Helpdesk | Ver reportes de casos |
| `helpdesk.reportes.gestionar` | Helpdesk | Crear reportes de casos |

### Flujo Detectar PC
1. Técnico abre `/helpdesk/obtener-pc` (requiere cliente seleccionado en HelpdeskContext, si no hay muestra link para seleccionar)
2. Presiona **"Obtener script"**
3. Se genera un `session_code` UUID único via `crypto.randomUUID()`, se pasa como `?session=UUID&cliente_id=X` al backend, y el script PowerShell se copia al portapapeles (o se descarga como `.bat`)
4. En el PC del cliente: PowerShell como Administrador → pegar → Enter
5. Script recolecta: nombre PC, serial (BIOS), marca, modelo, procesador, RAM, disco, SO, tipo disco (SSD/HDD), chip de video, VRAM
6. Envía vía `POST /api/helpdesk/recursos/detectar-pc` (endpoint **público**, sin JWT)
7. Backend **NO guarda en BD** — almacena los datos en un `Map` en memoria indexado por `session_code`
8. Backend verifica si el serial ya existe en BD y lo informa en la respuesta
9. Técnico presiona **"Ya ejecuté el script"** → `GET /api/helpdesk/recursos/detectar-pc/pending/:session_code`
10. Se muestran los datos detectados en pantalla con advertencia si el serial ya existe
11. Técnico revisa y presiona **"Guardar equipo"** → `POST /api/helpdesk/recursos` (autenticado, requiere `helpdesk.gestionar`)
12. Opcional: "Editar datos antes de guardar" abre formulario manual pre-cargado
13. Formulario manual siempre disponible como alternativa (Opción 2)

### Notas técnicas del script
- El endpoint `GET /script` devuelve PowerShell plano por defecto. Con `?format=bat` devuelve un wrapper `.bat` que usa `-EncodedCommand` con Base64 en UTF-16LE para evitar problemas de escaping en CMD.
- El `.bat` invoca: `powershell -ExecutionPolicy Bypass -NoProfile -EncodedCommand <base64>`
- El script incluye `Read-Host "Presiona Enter para salir"` al final para mantener la ventana abierta.
- Datos no reclamados se limpian automáticamente después de 30 minutos.
- Detección de tipo de disco (SSD/HDD) vía `MSFT_PhysicalDisk` (fallback a `Win32_DiskDrive`).
- Detección de chip de video + VRAM vía `Win32_VideoController`.

### Página global de recursos (`/recursos`)
- Ruta **standalone** fuera de `/helpdesk/*`, sin necesidad de cliente seleccionado en HelpdeskContext
- Muestra **todos** los recursos independientemente del cliente
- Usa `HelpdeskLayout` sin `HelpdeskProvider` (el provider se inyecta pero sin cliente)
- Columna "Cliente" clickeable (requiere `helpdesk.gestionar`) → modal con búsqueda de clientes para **asignar/cambiar** el cliente
- Filtro por texto + checkbox "Solo sin cliente"
- Guarda vía `PUT /api/helpdesk/recursos/:id` con todos los campos del recurso
- Pestaña "Todos los Recursos" en `HelpdeskNav` visible siempre que se tenga `helpdesk.ver`, sin depender de cliente seleccionado
- **Backend**: los endpoints `listar`, `obtener` y `detectarPC` usan `LEFT JOIN` en lugar de `JOIN` para incluir recursos sin cliente (`cliente_id IS NULL`)

### Módulo Reportes de casos (helpdesk)
Cada caso puede tener 0..N reportes; cada reporte es un **documento consecutivo** que se ve en pantalla y se imprime como hoja con membrete.

**Base de datos (repo `maxan-db`)**
- `27_reportes_caso.sql` (migración **ya aplicada en `maxan_db_dev`**):
  - Tabla `helpdesk.reportes_caso`: `id`, `"numeroReporte"` (UNIQUE), `"idCaso"` (FK a `helpdesk.casos` con `ON DELETE CASCADE`), `created_at` (fecha del documento).
  - Sequence `helpdesk.reportes_caso_numero_seq` → `START 1000` (`RESTART WITH 1000` si hay que reiniciar), default de `"numeroReporte"`; sequence `reportes_caso_id_seq` también desde 1000.
  - Índice `idx_reportes_caso_caso`.
  - **Ojo**: los nombres en camelCase van **entrecomillados** en SQL (`"numeroReporte"`, `"idCaso"`).
- `init/08_helpdesk.sql` actualizado (tabla + sequences + defaults + constraints + índice + FK) para instalaciones nuevas.
- `seeds/01_permisos.sql` con ids **518** (`helpdesk.reportes.ver`) y **519** (`helpdesk.reportes.gestionar`).

**Backend**
- `routes/helpdesk/reportes.js` + `controllers/helpdesk/reportesController.js` (GET `/`, GET `/:id`, POST `/`); registrado en `src/index.js` como `/helpdesk/reportes`.
- `seed/permisos.js` incluye los 2 permisos y los asigna: `ver` → Admin/Operador/Consultor, `gestionar` → Admin/Operador (se siembra solo al arrancar con nodemon).

**Frontend**
- `src/lib/reportes.ts` — tipos (`ReporteFila`, `ReporteDetalle`, `ReporteDocumentoData`, `ReporteRecurso`), `EMPRESA` (membrete hardcodeado: "Maxan Sistemas", "313 485 0115", "maxansistemas.com") y `fechaCorta/fechaLarga/fechaHora`. Sin generación de PDF (jsPDF eliminado).
- `src/components/ReporteDocumento.tsx` — la hoja en pantalla **es** el documento que se imprime (id `#reporte-imprimir`); cabecera = tabla de 2 columnas (etiqueta | valor) con Cliente, Caso, Fecha del caso, Servicio solicitado por y Técnico.
- `pages/helpdesk/Reportes.tsx` (listado, solo botón **Ver**) y `pages/helpdesk/ReporteDetalle.tsx` (documento + botón **Imprimir** → `window.print()` + **Ver caso**).
- `src/index.css` — estilos `@media print`: `@page { size: A4; margin: 0 }` (margen 0 para que Chrome **no** imprima fecha/hora, título, URL ni números de página; el espaciado de la hoja lo da el propio padding de la tarjeta), todo el DOM oculto salvo `#reporte-imprimir` (via `:has()`, `display:none` en el resto para evitar páginas en blanco), reporte posicionado absoluto a 0,0 y `break-inside: avoid` en filas. El usuario elige imprimir o "Guardar como PDF" en el diálogo del navegador.
- En `pages/helpdesk/CasoDetalle.tsx` hay una sección **Reportes**: chips con los reportes del caso + botón **+ Generar reporte**.
- Rutas en `App.tsx` con `permiso="helpdesk.reportes.ver"`; item **Reportes** en `components/HelpdeskLayoutSidebar.tsx`.
- Logo: `frontend/public/logo-maxan.svg` (viewBox `0 0 1855.59 475.38` → ratio alto/ancho ≈ 0.2562) — solo en pantalla, ya no se rasteriza para PDF.

**Decisiones / estado**
- Contenido del reporte = datos del caso (no hay campo de texto libre en la tabla).
- **Impresión con el navegador**: botón "Imprimir" → `window.print()`; el PDF lo genera/guarda el usuario desde el diálogo (imprimir o "Guardar como PDF"). jsPDF fue eliminado del frontend (dependencia + `generarReportePdf`).
- `numeroReporte`: entero solo, sin prefijo, arranca en **1000**.
- Pruebas de API hechas con JWT manual (`JWT_SECRET` default `maxan-erp-secret-dev`); reportes de prueba borrados y sequence reiniciada → el próximo usuario real obtiene 1000.
- Verificar con `npx tsc -b` y `npm run build`. El ESLint del repo ya falla con errores preexistentes (`@typescript-eslint/no-explicit-any`, `react-hooks/set-state-in-effect`) — el código nuevo sigue ese estilo.

## Problemas resueltos (continuación)
48. **Backup sin schema generales** — `SCHEMAS_TO_DROP` en `backup.js` no incluía `generales`, causando error al restaurar si la tabla `contactos` ya existía. Se agregó `"generales"` al array.
49. **CasoDetalle null check** — `caso.cliente_id` podía ser null causando error TS. Se cambió a `caso?.cliente_id ?? null`.
50. **Detectar PC 308 redirect** — el script PowerShell usaba `http://` porque nginx sobrescribía `X-Forwarded-Proto` con `$scheme` (http). Solución: `app.set('trust proxy', true)` en backend, prioridad a `x-forwarded-proto` header, nginx preserva header original del proxy externo, y variable de entorno `PUBLIC_URL` como override.
51. **Terceros sin identificación** — `tipo_documento` y `numero_documento` eran obligatorios. Migración `24_terceros_documento_opcional.sql` los hace opcionales + índice parcial UNIQUE. Backend y frontend actualizados para permitir crear terceros solo con nombre.
52. **Terceros movido a schema generales** — `facturacion.terceros` migrado a `generales.terceros` para consistencia cross-module. Schema `01_schema.sql` actualizado, 10 controladores backend corregidos (~37 sentencias SQL), script `db/migrar_terceros_a_generales.sql` para BD existentes.
53. **Formulario de gasto movido a página separada** — el formulario "Nuevo Gasto" se eliminó de `Gastos.tsx` y se movió a `NuevoGasto.tsx` en `/financiero/nuevo-gasto` (bajo Layout financiero). La tabla de gastos ahora ocupa todo el alto sin scroll vertical. Botón "+ Nuevo Gasto" en el header. Sección Producto cambió de `<select>` a input búsqueda + lista filtrada que se repliega a badge al seleccionar. Formulario reorganizado en 4 secciones visuales con `border-b`.
54. **Header financiero cambió "← Inicio" por "← Atrás"** — `components/Layout.tsx` ahora usa `navigate(-1)` en lugar de `navigate("/")` para mejor navegación contextual.
55. **Secuencia terceros eliminada por CASCADE** — la migración `migrar_terceros_a_generales.sql` usaba `LIKE ... INCLUDING DEFAULTS` que copiaba el default apuntando a `facturacion.terceros_id_seq`, luego `DROP TABLE ... CASCADE` eliminaba esa secuencia. Solución: después del DROP, crear secuencia `generales.terceros_id_seq` y hacer `ALTER TABLE ... SET DEFAULT`. Fix agregado a la migración y script `db/fix_produccion.sql` para producción.
56. **NIT null en NuevaVenta** — `!nit.trim()` fallaba cuando `nit` es null (terceros sin identificación). Cambiado a `!(nit ?? "").trim()` en `NuevaVenta.tsx:604`.
57. **Dropdown de productos cortado por overflow** — el dropdown de productos en NuevaVenta se renderizaba dentro de la tabla con `overflow-x-auto`, que el navegador convierte a `overflow: auto` para ambos ejes, cortando el dropdown. Solución: renderizar el dropdown via `createPortal` a `document.body` con `position: fixed`.
58. **Utilidad: página rediseñada** — se eliminó el tab "Por Producto", ahora solo muestra "Por Factura" con listado completo de facturas, búsqueda por N° o cliente, ordenación por columnas clickeando encabezados. Nuevo endpoint `GET /api/facturacion/utilidad/facturas?q=`.
59. **NuevaVenta: soporte "Sin documento"** — se agregó opción "Sin documento" al select Tipo doc. Al seleccionar cliente, el tipo doc se actualiza automáticamente según sus datos (o queda vacío si no tiene). Al guardar con "Sin documento", el backend envía `tipo_documento=NULL` y `numero_documento=NULL` sin `ON CONFLICT` (el índice parcial único los ignora cuando son NULL). Frontend: `NuevaVenta.tsx`, Backend: `ventasController.js`.
60. **Eliminar venta sin factura** — se agregó `DELETE /api/ventas/:id` (protegido con `ventas.crear`, solo si `cufe IS NULL`). En transacción: desvincula gastos/helpdesk, elimina salidas, items y venta. Botón "Eliminar venta" en el formulario de edición `NuevaVenta.tsx` (solo en modo edición), redirige a `/financiero/facturas` tras eliminar. Eliminado el botón de `VentasItems.tsx`. Backend: `ventasController.remove()`, ruta en `routes/ventas.js`.
61. **Eliminar producto** — se agregó `DELETE /api/productos/:id` (protegido con `productos.gestionar`). Botón "Eliminar" en el modal de edición de producto en `Productos.tsx` con confirmación. Si el producto tiene registros asociados (gastos, ventas, inventario), retorna error 409. Backend: `productosController.remove()`, ruta en `routes/productos.js`.
62. **SSO redirect loop (maxan-auth ↔ maxan-erp)** — al habilitar `VITE_AUTH_DELEGATED=true`, el ERP y auth entraban en un loop infinito de redirecciones. Causa: la cookie `maxan_session` se configuraba con `sameSite: "none"` + `secure: true`, que Chrome rechaza en HTTP (dev). Solución en 3 partes: (1) auth backend `sessions.js` cambia cookie a `sameSite: "lax"` + `secure: false` en dev; (2) auth frontend `Login.tsx` pasa el JWT en la URL (`?token=<jwt>`) al redirigir al ERP; (3) ERP `AuthContext.tsx` extrae el token de la URL al montar (Effect 1), lo guarda en localStorage y lo valida con `/auth/me` (Effect 3). Esto elimina la dependencia de la cookie cross-origin para el flujo de login en dev.
63. **La compra no era la única vía para alimentar inventario** — se creó el módulo de **ingresos de inventario manual** para stock inicial, ajustes por conteo, devoluciones y productos preexistentes (regalo) sin pasar por compra/gasto. Migración `25_ingresos_inventario.sql`: `inventario.entradas.gasto_id` nullable + columnas `origen` (`inicial`/`ajuste`/`otro`) y `referencia`. Endpoints `GET /api/inventario/ingresos` y `POST /api/inventario/entradas` (multi-línea, `inventario.gestionar`). Frontend `IngresosInventario.tsx` (listado + Excel) y `NuevoIngresoInventario.tsx` (formulario multi-línea).
64. **Costo 0 en ingreso de inventario (regalo/ajuste)** — la validación frontend `!l.costo_unitario` rechazaba el campo **vacío**, y como el placeholder era "0" el usuario creía que ya valía cero (caso típico: producto regalado o stock preexistente). Solución: en `NuevoIngresoInventario.tsx` el campo vacío se interpreta como **costo 0** (`costo_unitario: 0` al enviar) y solo se rechazan negativos/NaN; backend valida con `isNaN(Number(...)) || < 0` aceptando 0. El costo 0 impide que un regalo hinche `costo_adquisiciones` en `vw_utilidad_productos` (margen completo al vender).
65. **`POST /api/inventario/consumir` sin permiso granular** — el router de inventario no aplicaba `authorize` en ningún endpoint (solo `authenticate` global del `apiRouter`). Se agregó `authorize("inventario.gestionar")` a `consumir` y al nuevo `entradas` en `routes/inventario.js`, siguiendo el patrón del resto del sistema.
66. **Login loop SSO recurrente por backend ERP caído** — al agregar el módulo de imágenes (`src/services/imagenesService.js` → `@aws-sdk/client-s3`), el contenedor `maxan-erp-backend-dev` crasheaba al arrancar (`MODULE_NOT_FOUND`) porque su `node_modules` (volumen anónimo de la imagen, construida antes de agregar la dep) no tenía `@aws-sdk/client-s3`. Con el backend caído, `GET /api/auth/me` fallaba → `AuthContext.tsx` limpiaba el token y redirigía a auth → la cookie de auth seguía válida → auth devolvía un token nuevo → bucle infinito ERP↔auth. Solución: `npm install` de las deps en el contenedor + reconstruir la imagen con `docker compose -f docker-compose.dev.yml up -d --build --renew-anon-volumes erp-backend` (renueva el volumen anónimo). **Regla**: al agregar dependencias al backend en Docker hay que reconstruir la imagen (o `docker exec <contenedor> npm install <dep>`), sino el backend crashea y el SSO entra en loop.
67. **Imágenes de productos no visibles (thumbnail roto)** — las URLs guardadas en `inventario.imagenes` usaban `R2_PUBLIC_URL` apuntando al **endpoint S3 API** (`https://<account>.r2.cloudflarestorage.com/maxan-erp`), que es privado y exige firma SigV4 → el `<img>` daba HTTP 400/403 y mostraba el ícono de imagen rota. Solución: (1) habilitar **acceso público** del bucket `maxan-erp` en Cloudflare (R2 → bucket → Configuración → Acceso público → `https://pub-<hash>.r2.dev`); (2) `R2_PUBLIC_URL=https://pub-<hash>.r2.dev` en `backend/.env` (sin el nombre del bucket en la ruta) + recrear el contenedor (env_file se lee al crear); (3) actualizar las URLs ya guardadas con `UPDATE inventario.imagenes SET url = regexp_replace(url, '^https://<account>\.r2\.cloudflarestorage\.com/<bucket>/', 'https://pub-<hash>.r2.dev/')`. La tienda también consume estas URLs (`imagenPrincipal`), queda arreglada con el mismo cambio.
68. **"No tienes permiso" al generar reporte siendo Administrador** — el botón aparece porque `hasPermiso` en `AuthContext.tsx` devuelve `true` para el rol Administrador sin consultar la lista de permisos, pero el backend valida `req.user.permisos` del **JWT emitido al hacer login** (los permisos van dentro del token; `/auth/me` solo re-emite los del token). Si el token es anterior a la creación del permiso → 403. Solución: **cerrar sesión y volver a entrar** (reiniciar servidores no actualiza el token; `JWT_EXPIRES_IN` = 8h). Vale para cualquier permiso nuevo.

69. **Cabecera del reporte como tabla de 2 columnas** — en `ReporteDocumento.tsx` la cabecera pasó de grid de 5 `Dato` a `<table>` 2 columnas (`DatoFila`: etiqueta en negrita/uppercase con fondo `bg-gray-50` | valor) con Cliente, Caso, Fecha del caso, Servicio solicitado por y Técnico. Antes el PDF (jsPDF) y la pantalla estaban desincronizados (el PDF mostraba más campos: Documento, Teléfono, Estado, Categoría, Fuente). Hoy la **pantalla es la fuente de verdad** del documento.
70. **Impresión del reporte con el navegador (jsPDF eliminado)** — el botón "Descargar PDF" se reemplazó por **"Imprimir"** (`window.print()`); el usuario elige imprimir o Guardar como PDF. Se eliminó `jspdf` del frontend (`generarReportePdf`, `logoPng` y su sección del grid en `lib/reportes.ts` borrados, `npm uninstall jspdf` — el bundle bajó de ~340 a ~140 módulos). El listado `Reportes.tsx` perdió el botón "PDF" por fila (solo queda "Ver"). El área de impresión se limita al reporte en `frontend/src/index.css`: `@media print` oculta todo el DOM salvo `#reporte-imprimir` (elementos no-ancestros con `display:none` vía `:not(:has(#reporte-imprimir))` — evita páginas en blanco — y fallback `visibility`), reporte `position:absolute` a 0,0, `break-inside: avoid` en filas. **Clave**: `@page { size: A4; margin: 0 }` para que Chrome **no** imprima fecha/hora, título, URL ni número de página (se dibujan en el margen); el margen de la hoja lo da el padding de la tarjeta (`px-10 py-9`). Verificado con Chrome headless `--print-to-pdf` (sin `--no-pdf-header-footer`): sale exactamente como en pantalla, sin header/footer del navegador.
71. **El catálogo de la tienda no se administraba desde el ERP** — `tienda.productos_venta` (precio/visibilidad) solo se podía tocar por SQL. Se agregó el módulo **Tienda** en el ERP: `routes/tienda.js` + `controllers/tiendaController.js` (`/api/tienda/*`), permiso `tienda.gestionar` (seed ERP + `maxan-db/seeds/01_permisos.sql` id `2606`, asignado a Administrador/Operador en `03_roles_permisos.sql`), layout `TiendaLayout.tsx`, páginas `GestionTienda.tsx` (`/gestionTienda`, tabla + modal "Nuevo registro" que solo ofrece productos **sin** registro y maneja el 409 de `UNIQUE(producto_id)`) y `EditarProductoTienda.tsx` (`/gestionTienda/editarProducto/:id`; eliminar solo con `usuarios.gestionar`). Además `ProductoDetalleInventario.tsx` (`/inventario/productos/:id`, `productos.ver`) para editar el producto de inventario y sus imágenes, destino del enlace "Ver producto". Tarjeta "Tienda" en el landing `Inicio.tsx`. La tabla `tienda.productos_venta` **no tiene trigger** → `updated_at = now()` se setea manual en el UPDATE. Recordatorio: el permiso nuevo solo aparece en el JWT tras **cerrar sesión y volver a entrar** (ver #68).

72. **Subida de imágenes a R2 falla en producción (getaddrinfo ENOTFOUND)** — al subir una
   imagen en `/inventario/productos/:id` el backend devolvía "Error interno del servidor" con
   `getaddrinfo ENOTFOUND maxan-erp.s3.auto.amazonaws.com`. Causa: el `.env` de producción
   (`~/maxan-erp/.env`) **no tenía ninguna variable `R2_*`** — el módulo de imágenes se agregó
   después de crear ese archivo (mismo patrón que #66). Sin `R2_ENDPOINT`, el `S3Client` de
   `src/config/r2.js` pasaba `endpoint: undefined` al SDK, que construye el endpoint por
   defecto de AWS `{bucket}.s3.{region}.amazonaws.com` con la región `"auto"` hardcodeada
   (ese host no existe). Solución (2026-11-06): (1) validar credenciales/endpoint
   localmente con un `HeadBucket` firmado; (2) agregar al `.env` del servidor las 5 variables
   `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL`
   (valores de `backend/.env`; el original quedó como `~/maxan-erp/.env.bak-r2`); (3) recrear
   el contenedor: `docker compose -f docker-compose.prod.yml up -d --force-recreate backend`
   (el `env_file` solo se lee al crear). Verificación en producción: 5 variables `R2_*`
   dentro del contenedor, `HeadBucket` firmado OK y ciclo PutObject+Head+Delete de prueba OK
   contra el bucket real (clave temporal `productos/_conexion-test.txt`, eliminada).
   **Lección**: al agregar variables nuevas al backend del ERP hay que añadirlas al `.env`
   de producción y **recrear** el contenedor; `backend/.env.production.example` ya documenta
   las 5 variables R2.

73. **`duplicate key value violates unique constraint "imagenes_pkey"` al subir imágenes** — tras resolver #72, el insert en `inventario.imagenes` fallaba con `duplicate key`. Causa: la secuencia `inventario.imagenes_id_seq` estaba **desfasada respecto al `MAX(id)`** (`last_value = 1` con `MAX(id) = 6`), porque la BD se restauró en algún punto desde un backup generado con `--column-inserts` (los INSERT llevan ids explícitos y **no** invocan `nextval`, así que las secuencias quedaron congeladas en el valor de inicio). Cada insert pedía un id ya existente. Afectaba a **todas** las tablas: el diagnóstico mostró 41 secuencias, la mayoría desfasadas (ej. `generales.terceros_id_seq` en un valor bajo con `MAX(id) = 257`, `usuarios.permisos_id_seq` con `MAX(id) = 2825`). Solución (2026-11-06): script transaccional con `DO $$` que recorre via `pg_depend` (deptype `a`/`i`) cada secuencia con dueño y hace `setval(seq, MAX(col))`, o `setval(seq, 1, false)` si la tabla está vacía (caso especial: `helpdesk.reportes_caso_numero_seq` vacía → `setval(999, false)` para que el próximo reporte sea el 1000, por diseño); además `facturacion.ventas_manual_seq` (secuencia libre, consecutivo `VEN<n>`) se ajusta contra el máximo del sufijo numérico de `ventas.numero ~ '^VEN[0-9]+$'`. Aplicado en **prod** (`maxan_db`, 39 secuencias + venta manual) y **dev** (`maxan_db_dev`, 42 secuencias); verificación posterior: 0 desfasadas. **Lección**: después de restaurar `maxan_db` desde cualquier dump `--column-inserts` hay que re-sincronizar TODAS las secuencias (`setval` contra `MAX`), no solo la que da error; el dump del backup (`routes/backup.js`) genera exactamente ese formato, así que cualquier restauración futura debe ejecutar este fix inmediatamente.

74. **Utilidad 100% en facturas de servicios (AB745 / AB787)** — los dominios renovados aparecían con margen 100% porque el costo caía en un "hueco negro": los gastos estaban vinculados al producto no inventariable "Dominio Web" (id 23) y no a la línea de venta; sin producto inventariable no hay entrada → no hay salida FIFO → `costo_inventario = 0`, y `costo_directo = 0` porque `venta_item_id` era NULL. Además `vw_utilidad_productos` excluía los Suministros de `otros_costos` (el costo no aparecía en ningún reporte) y calculaba el ingreso solo desde `salidas`. Solución (2026-12-02): (1) datos: gastos 68 (Ankaras, $66.740) y 111 (Hostinger promatel, $62.900) se desvincularon del producto 23 y se vincularon a las líneas 34 (AB745) y 136 (AB787); la línea 34 quedó con producto 23; (2) vista `inventario.vw_utilidad_productos` (migración `maxan-db/31_utilidad_productos_servicios.sql`): ingreso desde `ventas_items.producto_id` (neto de NC, sin facturas anuladas/rechazadas), `otros_costos` incluye Suministros de productos no inventariables y gastos vinculados a líneas; (3) `PUT /api/gastos/:id/vincular` libera `producto_id` al vincular y rechaza gastos de productos inventariables con mensaje claro. Resultado: AB745 $43.260 (39,3%) y AB787 $36.100 (36,5%); producto "Dominio Web" ingreso $209.000 / costo $129.640 / utilidad $79.360. Rollback en `maxan-db/backups/fix-utilidad-AB745-AB787-20261202-pre.sql`.

75. **Filtro por cliente/factura del Dashboard daba error 500** — `GET /api/dashboard?cliente_id=X` (o `factura_id`) fallaba con `bind message supplies 1 parameters, but prepared statement "" requires 0`: las 3 consultas de gastos recibían el arreglo completo `params` (mes + cliente + factura) pero su SQL solo usa los parámetros del mes. Solución (2026-12-06): `gastosParams = params.slice(0, mes ? 2 : 0)` en `dashboardController.js`.
76. **Retención contada una vez por línea en `vw_utilidad_items`** — la vista restaba `v.valor_retencion_fuente` (valor de la **factura**) en **cada línea**, así que una factura con N líneas descontaba la retención N veces (ej. dev: AB748, 7 líneas, retención $20.400 → utilidad $687.200 en vez de $809.600). Solución (2026-12-06, `maxan-db/32_utilidad_retencion_por_linea.sql` + `init/90_vistas.sql`): la retención se prorratea entre las líneas según su valor bruto (sumas acumuladas redondeadas, la suma da exacta la retención de la factura); la columna `valor_retencion_fuente` de la vista es ahora la porción de la línea.
77. **Ventas sin factura sin pago registrado (no sumaban en Ingresos)** — las ventas sin factura (`cufe IS NULL`, `VEN<n>`) se creaban en `pendiente_pago` y nadie registraba el pago aunque se cobraron de contado: seguían en Cartera y no aparecían en Ingresos. Solución (2026-12-06): (1) `NuevaVenta.tsx` + `ventasController.js` registran automáticamente el pago de contado (ver Ventas → Pago de contado); (2) script de datos `maxan-db/33_pagos_ventas_sin_factura.sql` para las ventas antiguas: recalcula saldos, crea un pago por venta pendiente (Transferencia Bancaria, fecha de la venta, referencia `Contado <numero>`), verifica. Corre en **simulación** por defecto (ROLLBACK) y aplica con `-v aplicar=1`; es idempotente. Aplicado en dev (3 ventas, $742.300). En dev `facturacion.ventas_manual_seq` estaba desfasada (daba `VEN1` repetido) y se re-sincronizó a 18 (ver #73). **Aplicado en prod (2026-12-08)**, BD `maxan_erp` en el contenedor `maxan_db`: backup previo `~/maxan-db/backups/dump-maxan_erp-202612081121-pre-pagos-ventas-sin-factura.dump`; la secuencia estaba en 4 y había 3 números repetidos → se renumeraron las ventas nuevas 119→VEN18, 151→VEN19, 152→VEN20 y `setval(ventas_manual_seq, 20)`; luego el script creó los pagos 53–57 (5 ventas, $3.809.858, Transferencia Bancaria). Resultado: 20/20 ventas sin factura pagadas, saldo 0. Ojo: el script 33 ya no usa `-v aplicar=1`; aplica cambiando el `ROLLBACK;` final por `COMMIT;` (SQL puro, compatible con DBeaver).
78. **Backup: "pg_dump no está disponible ... contenedor 'maxan_db_dev'"** — `/configuracion/backup` no funcionaba ni en dev ni en prod: el backend corre **dentro de un contenedor** (sin CLI `docker` ni `pg_dump`) y `backup.js` hacía por defecto `docker exec maxan_db_dev pg_dump` (#28, pensado para backend en el host; en prod el contenedor ni se llama así). Además `SCHEMAS_TO_DROP` (lista fija) no incluía `tienda` → restaurar sobre una BD existente fallaba en `CREATE SCHEMA tienda`; y si pg_dump fallaba a mitad la descarga terminaba "bien" con un archivo cortado. Solución (2026-12-08): (1) `postgresql16-client` en `backend/Dockerfile` y `Dockerfile.dev` (misma versión mayor del servidor: un pg_dump 17 genera `SET transaction_timeout` que PG16 no entiende); (2) pg_dump directo a `DB_HOST:DB_PORT` con `PGPASSWORD` (auto: directo → docker si no hay binario); (3) esquemas a borrar leídos de `pg_namespace`; (4) cabeceras HTTP solo tras el primer dato de pg_dump (si falla antes → JSON con el error), si falla después se corta la conexión, y el archivo termina con `-- FIN DEL BACKUP MAXAN (completo)` que `Backup.tsx` verifica. Verificado en dev: backup de 647 KB en 1,6 s, restaurado **dos veces** (BD vacía y encima de sí misma) en una BD temporal con `ON_ERROR_STOP` sin errores, y conteo de filas de todas las tablas (1.915), valores de las 40+ secuencias, vistas, funciones, triggers y FKs **idénticos** al original. **Producción**: `bash deploy.sh` reconstruye la imagen del backend (incluye el cliente); si el `.env` de prod tiene `DB_USE_DOCKER=true`, quitarlo.
79. **Retención en el pago de Cartera** — (a) el modal restaba la retención ya registrada **dos veces** ("A pagar" = `saldo_pendiente − valor_retencion_fuente`, pero `saldo_pendiente` ya la descuenta); (b) `createPago` guardaba la retención **después** de validar saldos y solo si era > 0 (no se podía quitar). Solución (2026-12-08): el modal trabaja sobre el saldo bruto; `POST /api/cartera/pagos` guarda `retencion` de cada aplicación **antes** de validar (si llega, incluso 0, reemplaza la de la factura; si no llega, no la toca) y llama `fn_recalcular_saldo`; `GET /cartera/clientes-deuda/:id/facturas` devuelve `base_retencion` (`valor_subtotal`, o `valor_a_pagar` si es 0). `NuevoPago.tsx` sigue enviando `retencion` solo si es > 0 (sin cambios de comportamiento). Probado en dev: AB737 $145.000, retención 4 % = $5.800 → paga $139.200, queda `pagada`; pagar de más → 409.
