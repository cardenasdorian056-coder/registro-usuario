const mysql = require("mysql2/promise");

let pool;

function getPool() {
  if (pool) return pool;
  const required = ["DB_HOST", "DB_NAME", "DB_USER"];
  const missing = required.filter(key => !process.env[key]);
  if (missing.length) throw new Error(`Faltan variables de base de datos: ${missing.join(", ")}`);
  pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || "",
    waitForConnections: true,
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT) || 10,
    queueLimit: 0,
    charset: "utf8mb4",
    timezone: "Z",
    dateStrings: true
  });
  return pool;
}

async function closePool() {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end();
}

module.exports = { getPool, closePool };
