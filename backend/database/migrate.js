/**
 * Migraciones aditivas e idempotentes.
 *
 * Reglas:
 *  - Nunca se borran tablas, columnas ni filas.
 *  - Cada paso verifica en information_schema si ya está aplicado.
 *  - Se puede correr las veces que haga falta: `npm run migrate`.
 *  - `npm run migrate -- --dry-run` muestra lo que haría sin ejecutar nada.
 */
const pool = require("../src/config/db.js");
const { MIGRATIONS } = require("./migrations/index.js");

const DRY_RUN = process.argv.includes("--dry-run");

const columnExists = async (table, column) => {
  const [rows] = await pool.query(
    `SELECT 1 FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [table, column],
  );
  return rows.length > 0;
};

const indexExists = async (table, index) => {
  const [rows] = await pool.query(
    `SELECT 1 FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
    [table, index],
  );
  return rows.length > 0;
};

const tableExists = async (table) => {
  const [rows] = await pool.query(
    `SELECT 1 FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? LIMIT 1`,
    [table],
  );
  return rows.length > 0;
};

const enumValues = async (table, column) => {
  const [rows] = await pool.query(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [table, column],
  );
  if (rows.length === 0) return [];
  const match = /^enum\((.*)\)$/i.exec(rows[0].COLUMN_TYPE);
  if (!match) return [];
  return match[1].split(",").map((v) => v.trim().replace(/^'|'$/g, ""));
};

const helpers = { columnExists, indexExists, tableExists, enumValues };

const run = async () => {
  let applied = 0;
  for (const migration of MIGRATIONS) {
    for (const step of migration.steps) {
      const done = await step.check(helpers);
      if (done) continue;
      console.log(`${DRY_RUN ? "[dry-run] " : ""}→ ${migration.id}: ${step.description}`);
      if (!DRY_RUN) {
        for (const sql of [].concat(step.sql)) {
          await pool.query(sql);
        }
      }
      applied += 1;
    }
  }
  console.log(
    applied === 0
      ? "✅ Esquema al día, no hay cambios pendientes."
      : `✅ ${applied} paso(s) ${DRY_RUN ? "pendientes" : "aplicados"}.`,
  );
};

if (require.main === module) {
  run()
    .then(() => pool.end())
    .catch(async (err) => {
      console.error("❌ Error en migración:", err.message);
      await pool.end();
      process.exit(1);
    });
}

module.exports = { run, helpers };
