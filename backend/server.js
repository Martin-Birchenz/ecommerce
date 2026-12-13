require("dotenv").config();
const app = require("./src/app.js");
const pool = require("./src/config/db.js");
const { REQUIRED_COLUMNS } = require("./database/migrations/index.js");
const { run: runMigrations } = require("./database/migrate.js");
const { encryptLegacySecrets, hasSecretsKey } = require("./src/utils/secrets.js");

const PORT = process.env.PORT || 3000;

const checkEnvironment = () => {
  const secret = process.env.JWT_SECRET || "";
  if (secret.length < 32) {
    console.error(
      "❌ JWT_SECRET falta o es demasiado corto (mínimo 32 caracteres). " +
        "Generá uno con: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"",
    );
    process.exit(1);
  }
  try {
    hasSecretsKey();
  } catch (e) {
    console.error(`❌ ${e.message}`);
    process.exit(1);
  }
  for (const key of ["FRONTEND_URL", "BACKEND_URL"]) {
    if (!process.env[key]) {
      console.warn(`⚠️  ${key} no está configurada (necesaria para Mercado Pago).`);
    }
  }
};

const checkSchema = async () => {
  const missing = [];
  for (const { table, column } of REQUIRED_COLUMNS) {
    const [rows] = await pool.query(
      `SELECT 1 FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
      [table, column],
    );
    if (rows.length === 0) missing.push(`${table}.${column}`);
  }
  if (missing.length > 0) {
    console.error(
      `❌ Faltan columnas en la base: ${missing.join(", ")}.\n` +
        "   Ejecutá `npm run migrate` (cambios solo aditivos, no borra datos).",
    );
  }
  return missing.length === 0;
};

const startServer = async () => {
  checkEnvironment();
  try {
    const connection = await pool.getConnection();
    console.log("✅ Conexión exitosa a MySQL");
    connection.release();

    // Publicar = hacer merge: el deploy aplica solo las migraciones pendientes.
    // Si fallan, el proceso termina y Render mantiene la versión anterior en línea.
    if (process.env.SKIP_MIGRATIONS !== "1") {
      await runMigrations({ log: (m) => console.log(`[migrate] ${m}`) });
    }
    if (!(await checkSchema())) process.exit(1);

    if (hasSecretsKey()) {
      await encryptLegacySecrets(pool);
    } else {
      console.warn(
        "⚠️  SECRETS_KEY no está configurada: las credenciales de Mercado Pago, Andreani y Correo se guardan sin cifrar.",
      );
    }
    if (process.env.DB_SSL === "true" && !process.env.DB_SSL_CA) {
      console.warn(
        "⚠️  DB_SSL_CA no está configurada: la conexión a MySQL está cifrada pero no verifica el certificado del servidor.",
      );
    }

    // Dominios propios de las tiendas para CORS (se refrescan cada minuto)
    await app.locals.refreshStoreDomains();
    setInterval(app.locals.refreshStoreDomains, 60 * 1000).unref();

    // Resumen semanal: se revisa cada hora (envía los lunes desde las 9, una vez por semana)
    const DigestService = require("./src/services/digest.service.js");
    const runDigest = () => DigestService.runDue().catch((e) => console.error("[resumen]", e.message));
    setTimeout(runDigest, 60 * 1000).unref();
    setInterval(runDigest, 60 * 60 * 1000).unref();

    app.listen(PORT, () => {
      console.log(`🚀 API escuchando en el puerto ${PORT}`);
    });
  } catch (error) {
    console.error("❌ Error al iniciar (base de datos o migración):", error.message);
    process.exit(1);
  }
};

startServer();
