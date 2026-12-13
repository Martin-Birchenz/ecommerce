const mysql = require("mysql2/promise");
require("dotenv").config();

const fs = require("fs");

/**
 * SSL de la conexión a MySQL.
 * - DB_SSL=true y DB_SSL_CA con el certificado CA (el "CA certificate" que da
 *   Aiven): cifra Y verifica que el servidor sea el real.
 * - DB_SSL_CA puede ser el texto PEM (con saltos reales o "\n") o la ruta a un archivo.
 * - Sin DB_SSL_CA se mantiene el comportamiento anterior (cifra sin verificar)
 *   para no cortar el servicio; el servidor lo avisa al arrancar.
 */
const sslConfig = () => {
  if (process.env.DB_SSL !== "true") return undefined;
  const raw = process.env.DB_SSL_CA;
  if (!raw) return { rejectUnauthorized: false };
  const ca = raw.trim().startsWith("-----BEGIN")
    ? raw.replace(/\\n/g, "\n")
    : fs.readFileSync(raw.trim(), "utf8");
  return { ca, rejectUnauthorized: true };
};

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  decimalNumbers: true,
  // La base guarda las fechas en UTC. Sin esto, mysql2 las interpreta con la zona
  // horaria del proceso Node y, si el servidor corre en hora argentina, todo
  // queda corrido 3 horas.
  timezone: "Z",
  ssl: sslConfig(),
});

// Cada conexión trabaja en UTC, sea cual sea la configuración del servidor MySQL.
pool.pool.on("connection", (conn) => {
  conn.query("SET time_zone = '+00:00'");
});

module.exports = pool;
