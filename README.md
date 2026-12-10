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

1. Antes de desplegar una versión nueva del backend: `npm run migrate` contra la base de producción (los cambios son solo aditivos).
2. Variables obligatorias: ver `backend/.env.example`. El servidor no arranca sin `JWT_SECRET` de 32+ caracteres.
