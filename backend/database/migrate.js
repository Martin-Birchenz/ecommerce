/**
 * Migraciones idempotentes. Se ejecutan solas al arrancar el servidor
 * (publicar = hacer merge) y también a mano con `npm run migrate`.
 *
 * Reglas:
 *  - Los pasos de esquema son aditivos: agregan columnas, índices o valores de enum.
 *  - Cada paso verifica en information_schema si ya está aplicado.
 *  - Los pasos de datos (`once: true`) se registran en schema_migrations y
 *    no se repiten nunca, aunque los datos vuelvan a parecerse.
 *  - Un candado (GET_LOCK) evita que dos instancias migren a la vez.
 *  - `npm run migrate -- --dry-run` muestra lo que haría sin ejecutar nada.
 */
const pool = require("../src/config/db.js");
const { MIGRATIONS } = require("./migrations/index.js");

const LOCK_NAME = "ecommerce_schema_migrate";

const makeHelpers = (conn) => {
  const one = async (sql, params) => {
    const [rows] = await conn.query(sql, params);
    return rows;
  };
  return {
    columnExists: async (table, column) =>
      (
        await one(
          `SELECT 1 FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
          [table, column],
        )
      ).length > 0,
    indexExists: async (table, index) =>
      (
        await one(
          `SELECT 1 FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
          [table, index],
        )
      ).length > 0,
    tableExists: async (table) =>
      (
        await one(
          `SELECT 1 FROM information_schema.TABLES
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? LIMIT 1`,
          [table],
        )
      ).length > 0,
    enumValues: async (table, column) => {
      const rows = await one(
        `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
        [table, column],
      );
      const match = rows.length ? /^enum\((.*)\)$/i.exec(rows[0].COLUMN_TYPE) : null;
      return match
        ? match[1].split(",").map((v) => v.trim().replace(/^'|'$/g, ""))
        : [];
    },
    columnLength: async (table, column) => {
      const rows = await one(
        `SELECT CHARACTER_MAXIMUM_LENGTH AS len FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
        [table, column],
      );
      return rows.length ? Number(rows[0].len) : 0;
    },
    wasApplied: async (key) =>
      (await one("SELECT 1 FROM schema_migrations WHERE id = ? LIMIT 1", [key]))
        .length > 0,
  };
};

const run = async ({ dryRun = false, log = console.log } = {}) => {
  const conn = await pool.getConnection();
  try {
    const [[lock]] = await conn.query("SELECT GET_LOCK(?, 60) AS ok", [LOCK_NAME]);
    if (!lock.ok) throw new Error("No se obtuvo el candado de migración");

    await conn.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         id VARCHAR(120) NOT NULL PRIMARY KEY,
         applied_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    );

    const helpers = makeHelpers(conn);
    let applied = 0;

    for (const migration of MIGRATIONS) {
      for (const step of migration.steps) {
        const key = `${migration.id}:${step.description}`;
        const done = step.once
          ? await helpers.wasApplied(key)
          : await step.check(helpers);
        if (done) continue;

        log(`${dryRun ? "[dry-run] " : ""}→ ${migration.id}: ${step.description}`);
        applied += 1;
        if (dryRun) continue;

        if (step.once) {
          // Pasos de datos: todo o nada, y quedan registrados.
          await conn.beginTransaction();
          try {
            for (const sql of [].concat(step.sql)) await conn.query(sql);
            await conn.query("INSERT INTO schema_migrations (id) VALUES (?)", [key]);
            await conn.commit();
          } catch (err) {
            await conn.rollback();
            throw err;
          }
        } else {
          for (const sql of [].concat(step.sql)) await conn.query(sql);
        }
      }
    }

    log(
      applied === 0
        ? "✅ Esquema al día, no hay cambios pendientes."
        : `✅ ${applied} paso(s) ${dryRun ? "pendientes" : "aplicados"}.`,
    );
    return applied;
  } finally {
    await conn.query("SELECT RELEASE_LOCK(?)", [LOCK_NAME]).catch(() => {});
    conn.release();
  }
};

if (require.main === module) {
  run({ dryRun: process.argv.includes("--dry-run") })
    .then(() => pool.end())
    .catch(async (err) => {
      console.error("❌ Error en migración:", err.message);
      await pool.end();
      process.exit(1);
    });
}

module.exports = { run };
