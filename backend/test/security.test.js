/**
 * Tests de seguridad que no necesitan base de datos.
 *   JWT_SECRET=<32+ chars> npm test
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");

process.env.SECRETS_KEY = crypto.randomBytes(32).toString("base64");
process.env.FRONTEND_URL = "https://mi-tienda.vercel.app";
process.env.JWT_SECRET = process.env.JWT_SECRET || "x".repeat(40);

const secrets = require("../src/utils/secrets.js");
const { fromAdminPayload } = require("../src/utils/settings.mapper.js");
const { looksLikeImage } = require("../src/config/cloudinary.js");

test("las credenciales se cifran y se descifran", () => {
  const enc = secrets.encryptSecret("APP_USR-123-secreto");
  assert.ok(enc.startsWith("enc:v1:"));
  assert.ok(!enc.includes("secreto"));
  assert.equal(secrets.decryptSecret(enc), "APP_USR-123-secreto");
  assert.notEqual(secrets.encryptSecret("igual"), secrets.encryptSecret("igual"), "IV aleatorio");
  assert.equal(secrets.encryptSecret(enc), enc, "no se cifra dos veces");
});

test("los valores viejos en texto plano se siguen leyendo", () => {
  assert.equal(secrets.decryptSecret("APP_USR-viejo"), "APP_USR-viejo");
  assert.equal(secrets.decryptSecret(null), null);
});

test("un texto cifrado alterado se rechaza", () => {
  const enc = secrets.encryptSecret("token");
  const raw = Buffer.from(enc.slice(7), "base64");
  raw[raw.length - 1] ^= 1;
  assert.throws(() => secrets.decryptSecret(`enc:v1:${raw.toString("base64")}`));
});

test("el guardado de configuración cifra el token de Mercado Pago", () => {
  const { settings } = fromAdminPayload({ mp_access_token: "APP_USR-abc" });
  assert.ok(secrets.isEncrypted(settings.mp_access_token));
  assert.equal(secrets.decryptSecret(settings.mp_access_token), "APP_USR-abc");
  const { settings: empty } = fromAdminPayload({ mp_access_token: "" });
  assert.equal("mp_access_token" in empty, false, "vacío = mantener el actual");
});

test("se reconocen imágenes reales por su firma y no por la extensión", () => {
  const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
  const jpg = Buffer.from("ffd8ffe000104a464946000101000001", "hex");
  const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 ")]);
  const html = Buffer.from("<html><script>alert(1)</script></html>");
  assert.equal(looksLikeImage(png), true);
  assert.equal(looksLikeImage(jpg), true);
  assert.equal(looksLikeImage(webp), true);
  assert.equal(looksLikeImage(html), false);
});

test("CORS: solo el frontend propio y sus vistas previas", async () => {
  const app = require("../src/app.js");
  const server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}/api/health`;
  const allowed = async (origin) =>
    (await fetch(base, { headers: { origin } })).headers.get("access-control-allow-origin") === origin;
  try {
    assert.equal(await allowed("https://mi-tienda.vercel.app"), true);
    assert.equal(await allowed("https://mi-tienda-git-rama-equipo.vercel.app"), true);
    assert.equal(await allowed("https://cualquiera.vercel.app"), false);
    assert.equal(await allowed("https://mi-tienda.vercel.app.atacante.com"), false);
  } finally {
    server.close();
  }
});

test("subir un archivo que no es imagen se rechaza antes de llegar a Cloudinary", async () => {
  const jwt = require("jsonwebtoken");
  const app = require("../src/app.js");
  const server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  try {
    const token = jwt.sign({ userId: 1, storeId: 1, role: "store_admin" }, process.env.JWT_SECRET);
    const form = new FormData();
    form.append("image", new Blob(["<svg onload=alert(1)>"], { type: "image/png" }), "foto.png");
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/admin/upload`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });
    assert.equal(res.status, 400);
  } finally {
    server.close();
  }
});
