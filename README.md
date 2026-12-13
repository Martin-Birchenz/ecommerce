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
