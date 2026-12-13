# Auditoría, diagnóstico y plan de transformación

**Fecha:** 10/12/2026 · **Alcance:** repositorio completo (backend Express + MySQL, frontend React/Vite) y volcado de la base de producción del 10/12/2026.
**Método:** lectura de todo el código, carga del volcado real en una MySQL 8 local, ejecución de cada flujo contra esa copia, y prueba de compra con navegador headless.

---

## 1. Diagnóstico general

El producto es un **SaaS multi-tienda de catálogo + pedidos para comercios minoristas argentinos** ("Camaleón"): cada comercio tiene su tienda pública en `/t/:slug` con colores y tipografía propios, un panel para productos, variantes, stock, pedidos, cupones y diseño, y el dueño del SaaS tiene una consola superadmin para dar de alta comercios e ingresar como ellos.

La base conceptual es buena y está bien orientada al mercado local: variantes con stock, reserva de stock con `SELECT … FOR UPDATE`, remarcación masiva de precios con redondeo, cupones, zonas de envío, pago por transferencia/efectivo/Mercado Pago, comanda imprimible y confirmación por WhatsApp. El aislamiento entre tiendas está bien pensado (casi toda consulta filtra por `store_id`).

**El problema central: el código y la base de producción divergieron.** El código usaba columnas que la base no tiene y viceversa. Verificado contra la copia real:

| Flujo | Resultado en producción (antes) |
|---|---|
| Cliente confirma un pedido | ❌ `Unknown column 'mp_enabled'` — **ninguna tienda puede recibir pedidos** |
| Comercio crea un producto | ❌ `Column 'unit_type' cannot be null` — **no se pueden cargar productos** |
| Comercio guarda diseño/pagos/envíos | ❌ `Unknown column 'banner_url'` — **no se guarda ninguna configuración** |
| Comercio sube logo o banner | ❌ 404 (la ruta `/admin/upload` no existía) |
| Tienda muestra datos de transferencia | ❌ nunca (nombres de campo distintos) |
| Catálogo, dashboard, cupones, stock | ✅ funcionan |

Esto coincide con los datos: 0 pedidos en toda la base, y "Vinoteca El Roble" tiene categorías pero ningún producto cargado.

## 2. Arquitectura

**Stack:** Node 22 + Express 5 + mysql2 + Zod · React 19 + Vite + Tailwind 4 · MySQL 8 (Aiven) · Cloudinary · Mercado Pago · deploy Render (API) + Vercel (front).

**Fortalezas**
- Separación razonable rutas → controladores → servicios/repositorios.
- Transacciones y bloqueo de filas en las operaciones de stock, orden determinista de bloqueos para evitar deadlocks.
- Snapshot de nombre/precio en `order_items` (historial de pedidos estable).
- Multi-tenant por columna `store_id`, resuelto por slug en la ruta pública y por JWT en el panel.

**Debilidades**
- Sin migraciones: el esquema cambiaba con `ALTER TABLE` ejecutados en cada request (`ensureShippingSchema`) y no había `schema.sql` en el repo. Así se produjo la divergencia.
- Código muerto que apuntaba a columnas inexistentes (`listByStore`, `createProductWithVariants`, `updateProduct` del repositorio).
- Lógica de stock/cancelación duplicada en tres lugares.
- Cero tests.
- Mapeo de nombres de campos repartido entre frontend y backend sin contrato.

## 3. Diseño y experiencia de usuario

- **Tienda pública:** limpia, mobile-first, checkout en un solo panel lateral (bien). Falta: página de producto con URL propia (SEO y compartir), buscador visible, filtros por precio, galería, estado "sin stock" claro, seguimiento del pedido por el cliente.
- **Panel:** funcional pero denso; `Products.jsx` tiene 1.100 líneas en un componente. Faltan búsqueda y paginación de productos y pedidos, alertas de stock bajo accionables, confirmaciones no bloqueantes (hoy usa `alert()`), y estados vacíos con guía.
- **Onboarding:** no existe. El comercio entra a un panel vacío sin checklist ("cargá tu primer producto", "configurá un medio de pago").
- **Landing comercial (`/promo`):** promete un "Asistente IA en WhatsApp" que **no existe en el código**. Es una afirmación comercial sobre una función inexistente; hay que decidir si se construye o se quita del texto (decisión de negocio, ver §9).
- **Accesibilidad:** botones solo con ícono sin `aria-label`, contraste insuficiente en textos `slate-400`, imágenes con `alt` genérico.

## 4. Problemas y riesgos detectados

### Críticos (corregidos en el Bloque 1)
1. **Checkout, alta de productos y configuración rotos** (ver §1).
2. **XSS que permitía robar la sesión del comercio.** El nombre/dirección/notas que escribe *cualquier cliente* se insertaban sin escapar en la etiqueta de envío y en la comanda, que se abren con `document.write` en una ventana del mismo origen del panel. Un pedido con `<img onerror=…>` en el nombre ejecutaba código con acceso al token del administrador.
3. **Secretos enviados al navegador.** `GET /admin/settings` devolvía el access token de Mercado Pago, la contraseña de Andreani y la API key de Correo Argentino, y también a usuarios con rol `staff`.
4. **Números de seguimiento inventados.** La etiqueta generaba códigos aleatorios con formato de Andreani/Correo (`AND12345678AR`) y un código de barras decorativo, presentados como reales.
5. **Errores internos expuestos.** Los 500 devolvían el mensaje SQL al cliente (nombres de tablas y columnas).
6. **Reactivar un pedido cancelado duplicaba stock** (al cancelar se devolvía, al reactivar no se volvía a descontar).
7. **Webhook de Mercado Pago:** marcaba como pagado sin comparar el monto cobrado con el total del pedido; podía marcar como pagado un pedido ya cancelado.
8. **Impersonación del superadmin:** el token se firmaba con `req.user.id` (indefinido) y con un secreto por defecto si faltaba `JWT_SECRET`.
9. **Sin límite de intentos** en login, cupones ni checkout (fuerza bruta de contraseñas y de códigos; reservas falsas de stock).
10. **Login revelaba qué emails existen** (respuesta distinta para usuario deshabilitado antes de verificar la contraseña).
11. **Un comercio podía asociar productos a categorías de otro** (no se validaba la pertenencia de `category_id`).
12. **URLs sin validar** (`instagram_url`, logo, banner) permitían `javascript:` en enlaces de la tienda pública.

### Pendientes (requieren tu acción o decisión)
- ✅ La cuenta `demo@tienda.com` usaba la contraseña publicada en el repo. Se elimina con el resto de las cuentas de prueba (§9), y el seed ya no tiene contraseñas fijas.
- ✅ `cloudinary` actualizado a 2.x y eliminado `multer-storage-cloudinary`. `npm audit`: 0 vulnerabilidades. Las imágenes se validan por su firma real antes de subirse.
- ✅ CORS limitado a `FRONTEND_URL`, sus vistas previas de Vercel y `ALLOWED_ORIGINS`.
- 🟠 Tokens del panel en `localStorage` (7 días). Mitigado al eliminar el XSS; a mediano plazo, cookie `httpOnly` + refresh token.
- ✅ Credenciales de terceros cifradas en reposo (AES-256-GCM, `SECRETS_KEY`); las existentes se cifran al arrancar.
- ✅ Conexión a MySQL con verificación de certificado si se configura `DB_SSL_CA`.
- 🟡 Precio del ítem en el carrito se toma del momento en que se agregó; el servidor recalcula bien, pero el cliente puede ver un total distinto si el precio cambió.
- 🟡 12 errores de ESLint preexistentes (patrones `setState` dentro de `useEffect`).

## 5. Funcionalidades existentes que necesitan mejoras

| Módulo | Estado | Mejora propuesta |
|---|---|---|
| Checkout | Reparado | Email opcional del cliente, código postal + cotización de envío en vivo (el endpoint `/shipping/quote` existe pero la tienda no lo usa) |
| Pedidos | Funciona | Búsqueda, paginación, filtros por fecha, exportar CSV, cambio de estado masivo, notas internas, historial de cambios |
| Productos | Reparado | Selector de unidad (kg, litro…), reordenar imágenes, duplicar producto, importar/exportar CSV, paginación |
| Envíos | Etiqueta honesta + carga de seguimiento | Alta real de envíos vía API Andreani/MiCorreo (requiere credenciales y contrato del comercio) |
| Mercado Pago | Reparado | Checkout Pro funciona; agregar conciliación y reembolsos desde el panel |
| Dashboard | Funciona | Ventas por día/semana, ticket promedio, productos más vendidos, tasa de abandono |
| Cupones | Funciona | Editar, vencimiento visible, uso por cliente, cupón de primera compra |
| Superadmin | Funciona | Métricas por tienda, plan/fecha de vencimiento, bitácora de impersonaciones |

## 6. Funcionalidades nuevas recomendadas (con propósito concreto)

**Base (todas las tiendas)**
1. **Página de producto con URL propia** (`/t/:slug/p/:producto`) con metadatos Open Graph: hoy un producto no se puede compartir por WhatsApp/Instagram con vista previa. Es el canal principal de venta del público objetivo.
2. **Seguimiento del pedido para el cliente** (`/t/:slug/pedido/:numero`): estado, datos de pago, código de seguimiento. Reduce las consultas "¿y mi pedido?".
3. **Onboarding guiado** con checklist y tienda de ejemplo.
4. **Notificación de pedido nuevo al comercio** (email; WhatsApp cuando haya API oficial).
5. **Clientes:** listado de compradores derivado de los pedidos, con recompra y total gastado.

**Premium**
6. **Precios mayoristas / listas de precio** por cliente o cantidad (muy pedido en el rubro; Tiendanube lo cobra en planes altos).
7. **Punto de venta de mostrador** sobre el mismo stock (el backend ya soporta `delta` de stock para venta física).
8. **Dominio propio** (la columna `custom_domain` ya existe).
9. **Multi-usuario con roles** (el rol `staff` existe pero no hay pantalla para invitar personal).
10. **Recuperación de carritos** vía WhatsApp con link al carrito guardado.

## 7. Inteligencia artificial y automatización (justificadas)

| Oportunidad | Valor | Costo / requisito |
|---|---|---|
| **Redacción de descripciones y títulos** desde foto + 3 palabras | Ahorra el paso más lento del alta de productos | API de un LLM; centavos por producto; requiere clave en el servidor |
| **Importación de catálogo desde foto de lista de precios o Excel** | Onboarding de comercios con cientos de artículos | Igual que arriba; mayor valor comercial |
| **Alertas de reposición** (stock proyectado según ritmo de venta) | Evita quiebres; no requiere IA, solo estadística simple | Sin costo externo; tarea programada diaria |
| **Resumen semanal para el dueño** (ventas, productos estrella, stock crítico) | Retención: el comercio ve valor cada lunes | Email transaccional (Resend/SES) |
| **Asistente de WhatsApp** (el que promete la landing) | Diferencial real si funciona | WhatsApp Cloud API (número verificado, costo por conversación) + LLM. Es el proyecto más caro y con más riesgo; conviene validarlo con 2–3 comercios antes de venderlo |

No se agregó ningún servicio pago ni credencial nueva en este bloque.

## 8. Comparación con el mercado

Referencias principales en Argentina: **Tiendanube** (líder; plan gratuito y pagos con ajuste trimestral por inflación, comisiones por transacción con medios externos según plan, precios mayoristas en planes altos), **Empretienda** (alternativa local de bajo costo), y soluciones de catálogo + WhatsApp (Pedix y similares, orientadas a gastronomía y comercios de barrio). **Mercado Shops cerró a fines de 2025**, lo que dejó vendedores buscando alternativas.

| Capacidad | Este producto | Tiendanube | Catálogos WhatsApp |
|---|---|---|---|
| Tienda personalizable | ✅ (colores/tipos) | ✅✅ (temas) | ⚠️ básica |
| Checkout sin registro | ✅ | ✅ | ✅ |
| Stock por variante con reserva | ✅ | ✅ | ⚠️ |
| Venta fraccionada (kg, 100 g, litro) | ✅ en la base | ⚠️ | ⚠️ |
| Remarcación masiva con redondeo | ✅ | ✅ | ❌ |
| Mostrador / POS | ⚠️ (backend listo) | ✅ (pago extra) | ❌ |
| Etiquetas de envío integradas | ⚠️ (manual) | ✅ | ❌ |
| Onboarding asistido por una persona | ✅ (servicio de MB Software) | ⚠️ | ⚠️ |
| Ecosistema de apps | ❌ | ✅✅ | ❌ |

**Dónde se puede ganar:** comercios de cercanía (vinotecas, almacenes, dietéticas, pet shops, ferreterías) que venden por WhatsApp, cobran por transferencia, venden por peso y necesitan *mostrador + web con un solo stock*. Tiendanube es genérico y cobra por transacción; los catálogos de WhatsApp no tienen gestión de stock seria. La propuesta: **"Tu catálogo, tu mostrador y tu WhatsApp con un solo stock, sin comisión por venta, con alguien que te lo deja andando."**

## 9. Decisiones tomadas (12/12/2026)

1. **Publicación solo con merge.** Al arrancar, el servidor aplica las migraciones pendientes. Si una falla, el proceso termina y Render deja en línea la versión anterior. Se puede desactivar con `SKIP_MIGRATIONS=1`.
2. **Cuentas de prueba eliminadas.** `demo@tienda.com`, `lkasan14@gmail.com` y `gabriel@gmail.com` se borran junto con sus tiendas (Tienda Demo, Nüdo, Vinoteca El Roble), con sus productos, categorías, configuración y pedidos. Corre una sola vez, en el primer deploy después del merge (migración `004`). Las imágenes que esas tiendas subieron a Cloudinary no se borran: hay que eliminarlas desde la consola de Cloudinary, carpeta `saas-retail/store_1`, `store_2` y `store_3`.
3. **Asistente de WhatsApp.** El motor existe en otro proyecto. La promesa de la landing se mantiene; queda pendiente integrarlo con este panel (pedidos del bot → pedidos del panel).
4. **Modelo comercial: mensualidad.** El roadmap prioriza la gestión de abonos en el superadmin: plan, fecha de vencimiento, aviso previo y suspensión automática por falta de pago.
5. **Rediseño completo.** Primero se presentan direcciones visuales para elegir, y después se aplican a todo el sistema.

## 10. Plan de transformación priorizado

| Bloque | Contenido | Estado |
|---|---|---|
| **1. Flujos rotos + seguridad crítica** | Todo §4 "Críticos", migraciones, tests de integración | ✅ hecho, en la rama `mejora/bloque-1-flujos-y-seguridad` |
| **2. Experiencia del comercio** | Onboarding, búsqueda/paginación de productos y pedidos, toasts en vez de `alert`, selector de unidad, aviso de pedidos nuevos, partir `Products.jsx` | Siguiente |
| **3. Experiencia del comprador** | Página de producto con URL y Open Graph, seguimiento de pedido, cotización de envío por CP en el checkout | |
| **4. Plataforma** | `cloudinary` 2.x, cifrado de credenciales, cookie httpOnly, CORS estricto, logs estructurados, CI con tests | |
| **5. Valor premium** | Reportes, mostrador/POS, listas de precio mayoristas, multiusuario, dominio propio | |
| **6. IA** | Descripciones automáticas, importación de catálogo, resumen semanal; asistente WhatsApp tras validar | Requiere tu OK de costos |

## 11. Visión del producto

Un sistema operativo de venta para el comercio de cercanía argentino: el dueño carga sus productos una vez (o los importa desde una foto de su lista de precios), vende en el mostrador, en su tienda web y por WhatsApp con un único stock, cobra por transferencia o Mercado Pago sin comisión de plataforma, imprime la etiqueta y la comanda en un clic, y cada lunes recibe un resumen con qué vendió, qué se le está por terminar y qué conviene remarcar. Simple para quien no es técnico, con alguien de carne y hueso que lo acompaña al empezar.

---

## Registro de cambios — Bloque 1

**Base de datos**
- `backend/database/schema.sql`: esquema base de producción (sin datos, sin `DROP`, con `IF NOT EXISTS`).
- `backend/database/migrate.js` + `migrations/index.js`: migraciones aditivas e idempotentes, con `--dry-run`. Reemplazan los `ALTER TABLE` en tiempo de ejecución.
- El servidor verifica al arrancar que el esquema esté al día y exige `JWT_SECRET` de 32+ caracteres.

**Backend**
- `utils/settings.mapper.js`: único traductor entre nombres de la API y columnas reales; enmascara secretos; valida URLs, colores y tipografías.
- Checkout alineado con las columnas reales (`delivery_method`, `delivery_address`, `customer_notes`, `allow_pickup`…); número de pedido aleatorio no adivinable con reintento.
- Productos: `unit_type`, `min_step` y `compare_at_price` se guardan; validación de categoría propia; eliminado código muerto.
- Configuración: guardado transaccional en `store_settings` + `stores`; solo `store_admin`; secretos vacíos no se pisan.
- Nueva ruta `POST /admin/upload` (logo/banner) y `PATCH /admin/orders/:id/tracking` (código de seguimiento real).
- Cancelar un pedido devuelve stock **y** el uso del cupón; un cancelado no se reactiva.
- Webhook MP: verifica tienda y monto; solo `pending → paid`; avisa si se cobra un pedido cancelado.
- Etiqueta: HTML escapado, sin códigos de seguimiento ni código de barras inventados.
- Límite de intentos en login (10/15 min), checkout y cupones; respuesta de login uniforme.
- Errores 500 sin detalles internos; cabeceras de seguridad; `trust proxy`.
- Impersonación con formato de token correcto, 2 h de vida y registro de auditoría.
- Seed sin contraseñas fijas.

**Frontend**
- Checkout: solo muestra medios de pago y entrega habilitados; elige uno válido cuando carga la tienda; descuento recalculado sin efectos.
- Comanda impresa con datos escapados.
- Panel: secretos guardados se muestran como "guardado — dejá vacío para mantenerlo"; botón para cargar el código de seguimiento; pedidos cancelados bloqueados.

**Verificación**
- 16 tests de integración (`npm test`) contra MySQL real: alta de producto, configuración pública/privada, checkout retiro/envío/efectivo/transferencia, stock insuficiente, aislamiento entre tiendas, cancelación, cupones, XSS en etiqueta, errores internos. Pasan sobre una base nueva y sobre la copia migrada de producción.
- Compra completa por la interfaz con navegador headless (móvil): pedido guardado y stock descontado.
- `vite build` sin errores.
- **No verificado:** Mercado Pago real, Cloudinary real y APIs de Andreani/Correo (requieren credenciales de producción).

## Tanda D — IA y resumen semanal

- **Descripciones con IA**: botón "Escribir con IA / Mejorar con IA" en el formulario de producto. Usa nombre, categoría, unidad de venta, la primera foto y lo ya escrito como notas. El prompt prohíbe inventar origen, marcas, ingredientes o beneficios.
- **Catálogo desde una foto**: Productos → Importar → Desde una foto de tu lista. La IA devuelve los productos en la plantilla CSV; el comercio los revisa, puede corregirlos en Excel, y recién después pasan por la vista previa y la confirmación del importador. Los precios en formato argentino ("12.900", "8.500,50") se interpretan bien; filas sin precio legible se descartan y se listan como dudas.
- **Resumen semanal** (migración 010: `store_settings.weekly_digest`, tabla `weekly_digests` con clave única por tienda y semana). Se puede apagar por comercio.
- Todo lo de IA está apagado sin `ANTHROPIC_API_KEY`, con topes diarios por comercio y sin SDK nuevo (llamada directa con `fetch`).
- Verificado: 43 tests (con un servidor de Claude simulado), E2E en el navegador del botón de descripción y del flujo foto → revisión → importación, y el mail renderizado con datos reales de la base local. **No verificado**: llamadas reales a la API de Claude (requieren tu clave) ni el envío real de mails.
