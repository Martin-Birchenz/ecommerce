/**
 * Cifrado en reposo de credenciales de terceros (Mercado Pago, Andreani, Correo).
 *
 * - AES-256-GCM con la clave SECRETS_KEY (32 bytes en base64 o hex).
 * - Formato guardado: "enc:v1:" + base64(iv[12] | tag[16] | texto cifrado).
 * - Compatible hacia atrás: un valor sin prefijo se considera texto plano
 *   (datos anteriores a esta versión) y se lee tal cual.
 * - Sin SECRETS_KEY el sistema sigue funcionando y guarda en texto plano,
 *   con un aviso al arrancar. Generar una clave:
 *   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
 *
 * Importante: si se pierde o cambia SECRETS_KEY, las credenciales cifradas
 * no se pueden recuperar y cada comercio tendrá que volver a cargarlas.
 */
const crypto = require("crypto");

const PREFIX = "enc:v1:";

const parseKey = (raw) => {
  if (!raw) return null;
  const value = raw.trim();
  const buf = /^[0-9a-f]{64}$/i.test(value)
    ? Buffer.from(value, "hex")
    : Buffer.from(value, "base64");
  if (buf.length !== 32) {
    throw new Error("SECRETS_KEY debe tener 32 bytes (base64 o 64 caracteres hex)");
  }
  return buf;
};

let cachedKey;
const getKey = () => {
  if (cachedKey === undefined) cachedKey = parseKey(process.env.SECRETS_KEY);
  return cachedKey;
};

const isEncrypted = (value) => typeof value === "string" && value.startsWith(PREFIX);

const encryptSecret = (plain) => {
  if (plain === null || plain === undefined || plain === "") return plain;
  if (isEncrypted(plain)) return plain;
  const key = getKey();
  if (!key) return plain;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), enc]).toString("base64");
};

const decryptSecret = (stored) => {
  if (!isEncrypted(stored)) return stored; // texto plano heredado o vacío
  const key = getKey();
  if (!key) {
    throw new Error("Hay credenciales cifradas pero falta SECRETS_KEY en el servidor");
  }
  const raw = Buffer.from(stored.slice(PREFIX.length), "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
};

/** Devuelve una copia de la fila con los campos indicados descifrados. */
const decryptFields = (row, fields) => {
  if (!row) return row;
  const out = { ...row };
  for (const f of fields) out[f] = decryptSecret(row[f]);
  return out;
};

const SECRET_COLUMNS = ["mp_access_token", "andreani_password", "correo_api_key"];

/**
 * Cifra las credenciales que todavía estén en texto plano. Idempotente:
 * solo toca valores sin prefijo. Se ejecuta al arrancar si hay SECRETS_KEY.
 */
const encryptLegacySecrets = async (pool, log = console.log) => {
  if (!getKey()) return 0;
  let changed = 0;
  for (const col of SECRET_COLUMNS) {
    const [rows] = await pool.query(
      `SELECT id, \`${col}\` AS v FROM store_settings
       WHERE \`${col}\` IS NOT NULL AND \`${col}\` <> '' AND \`${col}\` NOT LIKE 'enc:v1:%'`,
    );
    for (const r of rows) {
      await pool.query(
        `UPDATE store_settings SET \`${col}\` = ? WHERE id = ? AND \`${col}\` = ?`,
        [encryptSecret(r.v), r.id, r.v],
      );
      changed += 1;
    }
  }
  if (changed > 0) log(`[secrets] ${changed} credencial(es) existentes cifradas`);
  return changed;
};

module.exports = {
  encryptSecret,
  decryptSecret,
  decryptFields,
  isEncrypted,
  encryptLegacySecrets,
  hasSecretsKey: () => Boolean(getKey()),
  SECRET_COLUMNS,
};
