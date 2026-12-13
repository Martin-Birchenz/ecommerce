const mysql = require("mysql2/promise");
require("dotenv").config();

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
  ssl:
    process.env.DB_SSL === "true" ? { rejectUnauthorized: false } : undefined,
});

// Cada conexión trabaja en UTC, sea cual sea la configuración del servidor MySQL.
pool.pool.on("connection", (conn) => {
  conn.query("SET time_zone = '+00:00'");
});

module.exports = pool;
