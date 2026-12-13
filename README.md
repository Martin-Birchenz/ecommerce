# MB Software · E-commerce multi-tienda

Plataforma SaaS para que comercios minoristas tengan tienda online, panel de gestión (productos, variantes, stock, pedidos, cupones, diseño) y cobro por transferencia, efectivo o Mercado Pago.

- `backend/`: API REST (Node 22, Express 5, MySQL 8)
- `frontend/`: tienda pública, panel del comercio y consola superadmin (React 19, Vite, Tailwind 4)
- `docs/AUDITORIA.md`: diagnóstico, riesgos, plan y registro de cambios

## Puesta en marcha local

```bash
# 1. Base de datos (MySQL 8)
mysql -e "CREATE DATABASE ecommercedb"
mysql ecommercedb < backend/database/schema.sql

# 2. Backend
cd backend
cp .env.example .env        # completar valores
npm ci
npm run migrate             # aditivo e idempotente; --dry-run para previsualizar
SEED_SUPERADMIN_PASSWORD=... SEED_DEMO_PASSWORD=... node database/seed.js   # opcional
npm run dev

# 3. Frontend
cd ../frontend
npm ci
VITE_API_URL=http://localhost:3000/api npm run dev
```

## Tests

Tests de integración contra una base MySQL **de prueba** (nunca producción):

```bash
mysql -e "CREATE DATABASE ecommerce_test" && mysql ecommerce_test < backend/database/schema.sql
cd backend
DB_NAME=ecommerce_test npm run migrate
TEST_DB_NAME=ecommerce_test npm test
```

## Despliegue

Publicar = hacer merge a `main`. Render despliega el backend, y al arrancar el servidor:
1. aplica las migraciones pendientes (`database/migrations/index.js`), con un candado para que no corran dos veces en paralelo;
2. verifica que el esquema esté completo;
3. si algo falla, termina el proceso y la versión anterior sigue en línea.

Variables obligatorias: ver `backend/.env.example`. El servidor no arranca sin un `JWT_SECRET` de 32 o más caracteres. Con `SKIP_MIGRATIONS=1` no aplica migraciones al arrancar.

## Dominio propio de una tienda

1. En el superadmin, en la fila del comercio: "+ dominio propio" y cargá, por ejemplo, `vinotecaelroble.com.ar`.
2. En Vercel → el proyecto del frontend → Settings → Domains: agregá ese dominio (y `www.` si querés).
3. En el proveedor del dominio, apuntá el DNS como indica Vercel (registro A o CNAME).
4. Si la plataforma también tiene un dominio propio (no `*.vercel.app`), definilo en Vercel como `VITE_APP_HOSTS` (separados por coma) para que no se confunda con el de una tienda.

## Vista previa al compartir links

`frontend/vercel.json` desvía solo a los robots de WhatsApp, Facebook, Telegram, etc. hacia
`/api/public/:slug/share` del backend, que responde con la foto, el nombre y el precio.
**Si la URL del backend en Render cambia, actualizala en `frontend/vercel.json`.**

## Funciones con IA (opcionales)

Se activan solo si el backend tiene `ANTHROPIC_API_KEY` (API de Claude, servicio pago por uso). Sin la clave, los botones no se muestran y nada cambia.

| Función | Dónde | Modelo (configurable) | Costo aproximado por uso | Tope por comercio |
| --- | --- | --- | --- | --- |
| Escribir o mejorar la descripción de un producto | Formulario de producto | `AI_MODEL` = `claude-haiku-5-5` | ≈ US$ 0,001 | 50 por día |
| Armar el catálogo desde una foto de la lista de precios | Productos → Importar → Desde una foto | `AI_MODEL_VISION` = `claude-sonnet-5-5` | ≈ US$ 0,02 a 0,06 | 10 por día |

- La foto **nunca** guarda productos directamente: se muestra lo que se leyó (con las dudas de la IA), se puede bajar a Excel para corregir y después pasa por la misma vista previa del importador.
- Los costos son estimaciones según los precios publicados en https://platform.claude.com/docs/en/about-claude/pricing; conviene poner un límite de gasto mensual en la consola de Anthropic.
- Para probar sin gastar: `ANTHROPIC_BASE_URL` apunta a un servidor simulado (así lo hacen los tests).

## Resumen semanal por mail

Los lunes desde las 9 (hora argentina) cada tienda activa con ventas recibe un mail con lo vendido en la semana (contra la anterior), los productos más vendidos y qué conviene reponer según el ritmo de venta de las últimas 4 semanas. Se manda una sola vez por semana aunque el servidor se reinicie (tabla `weekly_digests`). Necesita `RESEND_API_KEY` y `MAIL_FROM`; cada comercio lo puede apagar en Diseño y cobros → Avisos por mail.

> En el plan gratis de Render el servidor se duerme sin tráfico: el resumen sale cuando se despierta (la primera visita del lunes después de las 9).
