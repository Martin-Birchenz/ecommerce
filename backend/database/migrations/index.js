/**
 * Lista ordenada de migraciones. Cada paso tiene:
 *  - description: qué hace, en castellano
 *  - check(helpers): devuelve true si ya está aplicado
 *  - sql: sentencia(s) a ejecutar si no lo está
 *
 * Todas son aditivas: agregan columnas, índices o valores de enum.
 */

const addColumn = (table, column, definition, extraSql = []) => ({
  description: `Agregar ${table}.${column}`,
  check: ({ columnExists }) => columnExists(table, column),
  sql: [`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`, ...extraSql],
});

const addIndex = (table, index, columns) => ({
  description: `Crear índice ${index} en ${table}`,
  check: ({ indexExists }) => indexExists(table, index),
  sql: `CREATE INDEX \`${index}\` ON \`${table}\` (${columns})`,
});

const MIGRATIONS = [
  {
    id: "001_columnas_de_envio",
    steps: [
      // Estas columnas ya existen en producción (las creaba ensureShippingSchema
      // en tiempo de ejecución). Se incluyen para instalaciones nuevas.
      addColumn("store_settings", "origin_postal_code", "VARCHAR(16) NULL"),
      addColumn("store_settings", "andreani_enabled", "TINYINT(1) NOT NULL DEFAULT 0"),
      addColumn("store_settings", "andreani_user", "VARCHAR(120) NULL"),
      addColumn("store_settings", "andreani_password", "VARCHAR(180) NULL"),
      addColumn("store_settings", "andreani_contract", "VARCHAR(80) NULL"),
      addColumn("store_settings", "correo_enabled", "TINYINT(1) NOT NULL DEFAULT 0"),
      addColumn("store_settings", "correo_api_key", "VARCHAR(255) NULL"),
      addColumn("store_settings", "correo_agreement", "VARCHAR(80) NULL"),
      addColumn("orders", "shipping_carrier", "VARCHAR(40) NULL"),
      addColumn("orders", "shipping_tracking_code", "VARCHAR(100) NULL"),
      addColumn("orders", "shipping_label_url", "TEXT NULL"),
    ],
  },
  {
    id: "002_medios_de_pago_y_datos_de_contacto",
    steps: [
      // Interruptores de medios de pago que el panel ya mostraba pero no se guardaban.
      // Valor inicial deducido de los datos ya cargados, para no cambiar lo que ve el cliente.
      addColumn("store_settings", "transfer_enabled", "TINYINT(1) NOT NULL DEFAULT 0", [
        "UPDATE store_settings SET transfer_enabled = 1 WHERE (bank_alias IS NOT NULL AND bank_alias <> '') OR (bank_cbu IS NOT NULL AND bank_cbu <> '')",
      ]),
      addColumn("store_settings", "mp_enabled", "TINYINT(1) NOT NULL DEFAULT 0", [
        "UPDATE store_settings SET mp_enabled = 1 WHERE mp_access_token IS NOT NULL AND mp_access_token <> ''",
      ]),
      addColumn("store_settings", "cash_pickup_enabled", "TINYINT(1) NOT NULL DEFAULT 1"),
      addColumn("store_settings", "instagram_url", "VARCHAR(255) NULL"),
      addColumn("store_settings", "business_hours", "VARCHAR(255) NULL"),
      {
        description: "Agregar 'cash_pickup' al enum orders.payment_method (sin quitar valores)",
        check: async ({ enumValues }) =>
          (await enumValues("orders", "payment_method")).includes("cash_pickup"),
        sql: "ALTER TABLE orders MODIFY payment_method ENUM('whatsapp','transfer','mercadopago','cash_pickup') NOT NULL DEFAULT 'whatsapp'",
      },
    ],
  },
  {
    id: "003_indices_de_consulta",
    steps: [
      addIndex("product_variants", "idx_variants_store_product", "store_id, product_id"),
      addIndex("product_images", "idx_images_store_product", "store_id, product_id"),
    ],
  },
  {
    id: "004_borrar_cuentas_de_prueba",
    steps: [
      {
        // Pedido del dueño (12/12/2026): eliminar las 3 cuentas de prueba y sus tiendas.
        // Se ejecuta una sola vez (queda registrado en schema_migrations).
        // Cada condición exige id + slug + email exactos: si alguno no coincide,
        // esa fila no se toca.
        description: "Eliminar tiendas de prueba demo, nudo y vinoteca-el-roble con sus usuarios",
        once: true,
        sql: [
          // Con clave primaria: Aiven exige sql_require_primary_key.
          "CREATE TEMPORARY TABLE tmp_test_stores (id INT NOT NULL PRIMARY KEY)",
          `INSERT INTO tmp_test_stores (id)
             SELECT DISTINCT s.id FROM stores s
             INNER JOIN users u ON u.store_id = s.id
             WHERE (s.id, s.slug, u.email) IN (
               (1, 'demo', 'demo@tienda.com'),
               (2, 'nudo', 'lkasan14@gmail.com'),
               (3, 'vinoteca-el-roble', 'gabriel@gmail.com')
             )`,
          // Orden necesario por las claves foráneas RESTRICT
          // (order_items → products, products → categories).
          "DELETE FROM orders WHERE store_id IN (SELECT id FROM tmp_test_stores)",
          "DELETE FROM products WHERE store_id IN (SELECT id FROM tmp_test_stores)",
          "DELETE FROM categories WHERE store_id IN (SELECT id FROM tmp_test_stores)",
          "DELETE FROM users WHERE role <> 'superadmin' AND store_id IN (SELECT id FROM tmp_test_stores)",
          "DELETE FROM stores WHERE id IN (SELECT id FROM tmp_test_stores)",
          "DROP TEMPORARY TABLE tmp_test_stores",
        ],
      },
    ],
  },
  {
    id: "005_abonos_mensuales",
    steps: [
      addColumn("stores", "monthly_fee", "DECIMAL(10,2) NULL"),
      addColumn("stores", "paid_until", "DATE NULL"),
      {
        description: "Crear tabla store_payments (historial de abonos)",
        check: ({ tableExists }) => tableExists("store_payments"),
        sql: `CREATE TABLE store_payments (
          id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
          store_id INT NOT NULL,
          amount DECIMAL(10,2) NULL,
          months INT NOT NULL,
          paid_until_before DATE NULL,
          paid_until_after DATE NOT NULL,
          note VARCHAR(255) NULL,
          created_by INT NULL,
          created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
          KEY idx_store_payments_store (store_id, created_at),
          CONSTRAINT fk_store_payments_store FOREIGN KEY (store_id) REFERENCES stores (id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
      },
    ],
  },
  {
    id: "006_columnas_para_credenciales_cifradas",
    // Ensanchar un VARCHAR no pierde datos. El texto cifrado ocupa más que el original.
    steps: ["mp_access_token", "andreani_password", "correo_api_key"].map((col) => ({
      description: `Ensanchar store_settings.${col} a 512 caracteres`,
      check: async ({ columnLength }) => (await columnLength("store_settings", col)) >= 512,
      sql: `ALTER TABLE store_settings MODIFY \`${col}\` VARCHAR(512) COLLATE utf8mb4_unicode_ci NULL`,
    })),
  },
  {
    id: "007_link_de_seguimiento",
    steps: [
      addColumn("orders", "public_token", "VARCHAR(40) NULL"),
      {
        description: "Índice único para orders.public_token",
        check: ({ indexExists }) => indexExists("orders", "uq_orders_public_token"),
        sql: "CREATE UNIQUE INDEX uq_orders_public_token ON orders (public_token)",
      },
    ],
  },
  {
    id: "008_sesiones_y_equipo",
    steps: [
      // Los tokens emitidos antes de esta fecha dejan de valer (cambio de contraseña)
      addColumn("users", "password_changed_at", "TIMESTAMP NULL"),
      addColumn("users", "last_login_at", "TIMESTAMP NULL"),
    ],
  },
  {
    id: "009_mostrador_y_mayoristas",
    steps: [
      addColumn("orders", "channel", "ENUM('web','counter') NOT NULL DEFAULT 'web'"),
      addColumn("orders", "created_by", "INT NULL"),
      {
        description: "Agregar 'card' (débito/crédito en el local) al enum orders.payment_method",
        check: async ({ enumValues }) => (await enumValues("orders", "payment_method")).includes("card"),
        sql: "ALTER TABLE orders MODIFY payment_method ENUM('whatsapp','transfer','mercadopago','cash_pickup','card') NOT NULL DEFAULT 'whatsapp'",
      },
      {
        description: "Crear tabla price_tiers (descuento por cantidad)",
        check: ({ tableExists }) => tableExists("price_tiers"),
        sql: `CREATE TABLE price_tiers (
          id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
          store_id INT NOT NULL,
          product_id INT NOT NULL,
          min_qty DECIMAL(10,3) NOT NULL,
          discount_pct DECIMAL(5,2) NOT NULL,
          UNIQUE KEY uq_price_tier (product_id, min_qty),
          KEY idx_price_tiers_store (store_id),
          CONSTRAINT fk_price_tiers_product FOREIGN KEY (product_id) REFERENCES products (id) ON DELETE CASCADE,
          CONSTRAINT fk_price_tiers_store FOREIGN KEY (store_id) REFERENCES stores (id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
      },
    ],
  },
  {
    id: "010_resumen_semanal",
    steps: [
      addColumn("store_settings", "weekly_digest", "TINYINT(1) NOT NULL DEFAULT 1"),
      {
        description: "Crear tabla weekly_digests (un resumen por tienda y semana)",
        check: ({ tableExists }) => tableExists("weekly_digests"),
        sql: `CREATE TABLE weekly_digests (
          id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
          store_id INT NOT NULL,
          week_start DATE NOT NULL,
          sent_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY uq_weekly_digest (store_id, week_start),
          CONSTRAINT fk_weekly_digest_store FOREIGN KEY (store_id) REFERENCES stores (id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
      },
    ],
  },
];

/** Columnas que el código necesita para funcionar. Se verifican al arrancar. */
const REQUIRED_COLUMNS = MIGRATIONS.flatMap((m) =>
  m.steps
    .map((s) => /^Agregar (\w+)\.(\w+)$/.exec(s.description))
    .filter(Boolean)
    .map(([, table, column]) => ({ table, column })),
);

module.exports = { MIGRATIONS, REQUIRED_COLUMNS };
