/**
 * Tests de integración contra una base MySQL real (nunca producción).
 *
 *   TEST_DB_NAME=ecommerce_test DB_HOST=... DB_USER=... DB_PASSWORD=... \
 *   JWT_SECRET=<32+ chars> npm test
 *
 * La base de prueba debe tener schema.sql aplicado y `npm run migrate` corrido.
 * Cada corrida crea dos tiendas propias con slug aleatorio y las borra al final.
 */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");

if (!process.env.TEST_DB_NAME) {
  test("tests de integración", { skip: "Definí TEST_DB_NAME para correrlos" }, () => {});
  return;
}
process.env.DB_NAME = process.env.TEST_DB_NAME;
process.env.BACKEND_URL = process.env.BACKEND_URL || "http://localhost";
process.env.MAIL_TRANSPORT = "memory";
process.env.FRONTEND_URL = process.env.FRONTEND_URL || "https://tienda.test";

const jwt = require("jsonwebtoken");
const pool = require("../src/config/db.js");
const app = require("../src/app.js");
const MailService = require("../src/services/mail.service.js");

let server;
let base;
const suffix = Math.random().toString(36).slice(2, 8);
const ctx = { a: {}, b: {} };

const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, body: json };
};

const createStore = async (slug) => {
  const [s] = await pool.query(
    "INSERT INTO stores (name, slug, whatsapp_number, plan_status) VALUES (?, ?, '5493430000000', 'active')",
    [`Tienda ${slug}`, slug],
  );
  await pool.query(
    "INSERT INTO store_settings (store_id, hero_title, bank_alias, transfer_enabled, flat_delivery_cost) VALUES (?, 'Hola', 'mi.alias', 1, 1500)",
    [s.insertId],
  );
  const [c] = await pool.query(
    "INSERT INTO categories (store_id, name, slug) VALUES (?, 'General', ?)",
    [s.insertId, `general-${slug}`],
  );
  // Usuarios reales: el middleware verifica en la base que existan y estén activos
  const [owner] = await pool.query(
    "INSERT INTO users (store_id, name, email, password_hash, role) VALUES (?, 'Dueño', ?, 'x', 'store_admin')",
    [s.insertId, `owner-${slug}@test.com`],
  );
  const [staff] = await pool.query(
    "INSERT INTO users (store_id, name, email, password_hash, role) VALUES (?, 'Empleado', ?, 'x', 'staff')",
    [s.insertId, `staff-${slug}@test.com`],
  );
  const token = jwt.sign({ userId: owner.insertId, storeId: s.insertId, role: "store_admin" }, process.env.JWT_SECRET);
  const staffToken = jwt.sign({ userId: staff.insertId, storeId: s.insertId, role: "staff" }, process.env.JWT_SECRET);
  return { id: s.insertId, slug, categoryId: c.insertId, token, staffToken, ownerId: owner.insertId, staffId: staff.insertId };
};

before(async () => {
  ctx.a = await createStore(`test-a-${suffix}`);
  ctx.b = await createStore(`test-b-${suffix}`);
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  // Limpia solo lo creado por esta corrida (pedidos y productos tienen FK RESTRICT).
  for (const s of [ctx.a, ctx.b]) {
    if (!s.id) continue;
    await pool.query("DELETE FROM orders WHERE store_id = ?", [s.id]);
    await pool.query("DELETE FROM products WHERE store_id = ?", [s.id]);
    await pool.query("DELETE FROM stores WHERE id = ?", [s.id]);
  }
  if (ctx.suId) await pool.query("DELETE FROM users WHERE id = ?", [ctx.suId]);
  server?.close();
  await pool.end();
});

test("crear producto con variantes y precio de lista", async () => {
  const res = await call("POST", "/admin/products", {
    token: ctx.a.token,
    body: {
      category_id: ctx.a.categoryId,
      name: "Malbec Reserva",
      base_price: 10000,
      compare_at_price: 12000,
      unit_label: "Unidad",
      variants: [
        { attribute_name: "Tamaño", attribute_value: "750 ml", stock: 5 },
        { attribute_name: "Tamaño", attribute_value: "1.5 L", stock: 2, price_override: 18000 },
      ],
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  ctx.a.productId = res.body.data.id;

  const list = await call("GET", `/public/${ctx.a.slug}/products`);
  const prod = list.body.data.find((p) => p.id === ctx.a.productId);
  assert.equal(prod.compare_at_price, 12000);
  assert.equal(prod.unit_label, "Unidad");
  assert.equal(prod.variants.length, 2);
  ctx.a.variantId = prod.variants[0].id;
  ctx.a.variant2Id = prod.variants[1].id;
});

test("no se puede crear un producto en una categoría de otra tienda", async () => {
  const res = await call("POST", "/admin/products", {
    token: ctx.a.token,
    body: {
      category_id: ctx.b.categoryId,
      name: "Intruso",
      base_price: 1,
      variants: [{ attribute_value: "x", stock: 1 }],
    },
  });
  assert.equal(res.status, 400);
});

test("guardar configuración y verla reflejada en la tienda pública", async () => {
  const save = await call("PUT", "/admin/settings", {
    token: ctx.a.token,
    body: {
      hero_title: "Bienvenidos",
      banner_url: "https://example.com/banner.jpg",
      instagram_url: "https://instagram.com/tienda",
      business_hours: "Lun a Sáb 9 a 20",
      transfer_alias: "nuevo.alias",
      transfer_holder: "Juan Pérez",
      pickup_enabled: true,
      delivery_enabled: true,
      cash_pickup_enabled: true,
      mp_enabled: true,
      mp_access_token: "APP_USR-secreto",
      shipping_zones: [{ name: "Centro", cost: 900 }],
      free_shipping_min: "",
      whatsapp_number: "5493431111111",
      address: "San Martín 100",
    },
  });
  assert.equal(save.status, 200, JSON.stringify(save.body));

  const pub = await call("GET", `/public/${ctx.a.slug}/bootstrap`);
  const s = pub.body.data.store;
  assert.equal(s.hero_title, "Bienvenidos");
  assert.equal(s.banner_url, "https://example.com/banner.jpg");
  assert.equal(s.transfer_alias, "nuevo.alias");
  assert.equal(s.mp_enabled, true);
  assert.equal(s.whatsapp_number, "5493431111111");
  assert.deepEqual(s.shipping_zones, [{ name: "Centro", cost: 900 }]);
  assert.equal(JSON.stringify(pub.body).includes("APP_USR-secreto"), false, "el token no debe ser público");
});

test("el panel nunca devuelve secretos y un guardado vacío no los borra", async () => {
  const get = await call("GET", "/admin/settings", { token: ctx.a.token });
  assert.equal(get.body.data.mp_access_token, "");
  assert.equal(get.body.data.has_mp_access_token, true);

  await call("PUT", "/admin/settings", {
    token: ctx.a.token,
    body: { mp_access_token: "", hero_title: "Otro" },
  });
  const [rows] = await pool.query("SELECT mp_access_token FROM store_settings WHERE store_id = ?", [ctx.a.id]);
  const { decryptSecret, hasSecretsKey } = require("../src/utils/secrets.js");
  assert.equal(decryptSecret(rows[0].mp_access_token), "APP_USR-secreto");
  if (hasSecretsKey()) {
    assert.ok(rows[0].mp_access_token.startsWith("enc:v1:"), "con SECRETS_KEY se guarda cifrado");
  }
});

test("el personal (staff) no accede a credenciales", async () => {
  const res = await call("GET", "/admin/settings", { token: ctx.a.staffToken });
  assert.equal(res.status, 403);
});

test("URLs con javascript: se rechazan", async () => {
  const res = await call("PUT", "/admin/settings", {
    token: ctx.a.token,
    body: { instagram_url: "javascript:alert(1)" },
  });
  assert.equal(res.status, 400);
});

test("checkout completo: retiro + transferencia descuenta stock", async () => {
  const res = await call("POST", `/public/${ctx.a.slug}/orders`, {
    body: {
      customer_name: "Ana",
      customer_phone: "3434000000",
      delivery_type: "pickup",
      payment_method: "transfer",
      items: [{ variant_id: ctx.a.variantId, quantity: 2 }],
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.data.total_amount, 20000);
  assert.match(res.body.data.order_number, /^\d{6}-[0-9A-Z]{5}$/);
  ctx.a.orderId = res.body.data.id;

  const [[v]] = await pool.query("SELECT stock FROM product_variants WHERE id = ?", [ctx.a.variantId]);
  assert.equal(Number(v.stock), 3);
});

test("pedido nuevo: link de seguimiento, mail al comercio y al cliente", async () => {
  MailService.outbox.length = 0;
  await pool.query("UPDATE stores SET email = ? WHERE id = ?", [`dueno-${suffix}@test.com`, ctx.a.id]);
  const res = await call("POST", `/public/${ctx.a.slug}/orders`, {
    body: {
      customer_name: "Marta <b>Ríos</b>",
      customer_phone: "3434000011",
      customer_email: "marta@test.com",
      delivery_type: "pickup",
      payment_method: "transfer",
      items: [{ variant_id: ctx.a.variantId, quantity: 1 }],
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const token = res.body.data.public_token;
  assert.match(token, /^[A-Za-z0-9_-]{20,40}$/);

  const track = await call("GET", `/public/${ctx.a.slug}/track/${token}`);
  assert.equal(track.status, 200);
  assert.equal(track.body.data.order_number, res.body.data.order_number);
  assert.equal(track.body.data.items.length, 1);
  assert.equal(track.body.data.customer_phone, undefined, "no expone el teléfono");
  assert.equal(track.body.data.id, undefined);

  assert.equal((await call("GET", `/public/${ctx.b.slug}/track/${token}`)).status, 404, "el token es de otra tienda");
  assert.equal((await call("GET", `/public/${ctx.a.slug}/track/${"x".repeat(24)}`)).status, 404);

  // Los mails se envían en segundo plano
  for (let i = 0; i < 50 && MailService.outbox.length < 2; i += 1) await new Promise((r) => setTimeout(r, 20));
  const toStore = MailService.outbox.find((m) => m.to.includes(`dueno-${suffix}@test.com`));
  const toCustomer = MailService.outbox.find((m) => m.to.includes("marta@test.com"));
  assert.ok(toStore, "aviso al comercio");
  assert.ok(toStore.subject.includes(res.body.data.order_number));
  assert.ok(!toStore.html.includes("<b>Ríos</b>"), "datos del cliente escapados");
  assert.ok(toCustomer.html.includes(`/t/${ctx.a.slug}/pedido/${token}`), "el cliente recibe su link");
  await call("PATCH", `/admin/orders/${res.body.data.id}/status`, { token: ctx.a.token, body: { status: "cancelled" } });
});

test("checkout con envío por zona y efectivo", async () => {
  const res = await call("POST", `/public/${ctx.a.slug}/orders`, {
    body: {
      customer_name: "Beto",
      customer_phone: "3434000001",
      delivery_type: "delivery",
      shipping_zone_name: "Centro",
      shipping_address: "Urquiza 200",
      payment_method: "cash_pickup",
      items: [{ variant_id: ctx.a.variant2Id, quantity: 1 }],
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.data.shipping_cost, 900);
  assert.equal(res.body.data.total_amount, 18900);
  ctx.a.deliveryOrderId = res.body.data.id;
});

test("venta por peso: acepta fracciones según el paso y rechaza las que no", async () => {
  const create = await call("POST", "/admin/products", {
    token: ctx.a.token,
    body: {
      category_id: ctx.a.categoryId,
      name: "Queso por kilo",
      base_price: 9000,
      unit_type: "kg",
      min_step: 0.25,
      variants: [{ attribute_value: "Horma", stock: 3 }],
    },
  });
  assert.equal(create.status, 201, JSON.stringify(create.body));
  const list = await call("GET", `/public/${ctx.a.slug}/products`);
  const prod = list.body.data.find((p) => p.id === create.body.data.id);
  const variantId = prod.variants[0].id;
  const base = { customer_name: "Pesos", customer_phone: "3434000009", delivery_type: "pickup", payment_method: "transfer" };

  const ok = await call("POST", `/public/${ctx.a.slug}/orders`, {
    body: { ...base, items: [{ variant_id: variantId, quantity: 0.75 }] },
  });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.data.total_amount, 6750);

  const bad = await call("POST", `/public/${ctx.a.slug}/orders`, {
    body: { ...base, items: [{ variant_id: variantId, quantity: 0.3 }] },
  });
  assert.equal(bad.status, 400);

  const [[v]] = await pool.query("SELECT stock FROM product_variants WHERE id = ?", [variantId]);
  assert.equal(Number(v.stock), 2.25);
});

test("por unidad no se aceptan fracciones", async () => {
  const res = await call("POST", `/public/${ctx.a.slug}/orders`, {
    body: { customer_name: "Frac", customer_phone: "3434000010", delivery_type: "pickup", payment_method: "transfer", items: [{ variant_id: ctx.a.variantId, quantity: 1.5 }] },
  });
  assert.equal(res.status, 400);
});

test("no se puede comprar más que el stock", async () => {
  const res = await call("POST", `/public/${ctx.a.slug}/orders`, {
    body: {
      customer_name: "Carla",
      customer_phone: "3434000002",
      delivery_type: "pickup",
      payment_method: "transfer",
      items: [{ variant_id: ctx.a.variantId, quantity: 99 }],
    },
  });
  assert.equal(res.status, 409);
});

test("no se pueden comprar variantes de otra tienda", async () => {
  const res = await call("POST", `/public/${ctx.b.slug}/orders`, {
    body: {
      customer_name: "Dani",
      customer_phone: "3434000003",
      delivery_type: "pickup",
      payment_method: "transfer",
      items: [{ variant_id: ctx.a.variantId, quantity: 1 }],
    },
  });
  assert.equal(res.status, 400);
});

test("el panel lista pedidos con los campos que espera la interfaz", async () => {
  const res = await call("GET", "/admin/orders", { token: ctx.a.token });
  const order = res.body.data.find((o) => o.id === ctx.a.deliveryOrderId);
  assert.equal(order.delivery_type, "delivery");
  assert.equal(order.shipping_address, "Urquiza 200");
  assert.equal(order.items.length, 1);

  const other = await call("GET", "/admin/orders", { token: ctx.b.token });
  assert.equal(other.body.data.some((o) => o.id === ctx.a.orderId), false);
});

test("pedidos: paginación, búsqueda y conteos por estado", async () => {
  const page1 = await call("GET", "/admin/orders?page_size=1&page=1", { token: ctx.a.token });
  assert.equal(page1.status, 200);
  assert.equal(page1.body.data.length, 1);
  assert.ok(page1.body.meta.pages >= 2);
  assert.equal(page1.body.meta.counts.all, page1.body.meta.total);

  const page2 = await call("GET", "/admin/orders?page_size=1&page=2", { token: ctx.a.token });
  assert.notEqual(page2.body.data[0].id, page1.body.data[0].id);

  const search = await call("GET", "/admin/orders?q=Beto", { token: ctx.a.token });
  assert.ok(search.body.data.length >= 1);
  assert.ok(search.body.data.every((o) => o.customer_name === "Beto"));

  const wildcard = await call("GET", "/admin/orders?q=%25", { token: ctx.a.token });
  assert.equal(wildcard.body.meta.total, 0, "% se busca literal, no como comodín");
});

test("cancelar devuelve stock y un cancelado no se reactiva", async () => {
  const cancel = await call("PATCH", `/admin/orders/${ctx.a.orderId}/status`, {
    token: ctx.a.token,
    body: { status: "cancelled" },
  });
  assert.equal(cancel.status, 200);
  const [[v]] = await pool.query("SELECT stock FROM product_variants WHERE id = ?", [ctx.a.variantId]);
  assert.equal(Number(v.stock), 5);

  const revive = await call("PATCH", `/admin/orders/${ctx.a.orderId}/status`, {
    token: ctx.a.token,
    body: { status: "pending" },
  });
  assert.equal(revive.status, 409);
});

test("otra tienda no puede tocar pedidos ni stock ajenos", async () => {
  const st = await call("PATCH", `/admin/orders/${ctx.a.deliveryOrderId}/status`, {
    token: ctx.b.token,
    body: { status: "cancelled" },
  });
  assert.equal(st.status, 404);
  const stock = await call("PATCH", `/admin/variants/${ctx.a.variantId}/stock`, {
    token: ctx.b.token,
    body: { stock: 0 },
  });
  assert.equal(stock.status, 404);
});

test("la etiqueta escapa datos del cliente y no inventa seguimiento", async () => {
  await pool.query("UPDATE orders SET customer_name = ? WHERE id = ?", [
    '<img src=x onerror="alert(1)">',
    ctx.a.deliveryOrderId,
  ]);
  const gen = await call("POST", `/admin/orders/${ctx.a.deliveryOrderId}/shipping-label`, {
    token: ctx.a.token,
    body: { carrier: "andreani" },
  });
  assert.equal(gen.status, 200, JSON.stringify(gen.body));
  assert.equal(gen.body.data.shipping_tracking_code, null);

  const html = await call("GET", `/admin/orders/${ctx.a.deliveryOrderId}/shipping-label/print`, {
    token: ctx.a.token,
  });
  assert.equal(html.body.includes("<img src=x"), false);
  assert.ok(html.body.includes("&lt;img"));
  assert.ok(html.body.includes("REF. INTERNA"));

  const track = await call("PATCH", `/admin/orders/${ctx.a.deliveryOrderId}/tracking`, {
    token: ctx.a.token,
    body: { carrier: "andreani", tracking_code: "360000123456789" },
  });
  assert.equal(track.status, 200);
});

test("cupón: alta, aplicación en el pedido y liberación al cancelar", async () => {
  const create = await call("POST", "/admin/coupons", {
    token: ctx.a.token,
    body: { code: "hola10", discount_type: "percentage", discount_value: 10 },
  });
  assert.equal(create.status, 201);

  const order = await call("POST", `/public/${ctx.a.slug}/orders`, {
    body: {
      customer_name: "Eva",
      customer_phone: "3434000004",
      delivery_type: "pickup",
      payment_method: "transfer",
      coupon_code: "HOLA10",
      items: [{ variant_id: ctx.a.variantId, quantity: 1 }],
    },
  });
  assert.equal(order.status, 201, JSON.stringify(order.body));
  assert.equal(order.body.data.discount_amount, 1000);

  await call("PATCH", `/admin/orders/${order.body.data.id}/status`, {
    token: ctx.a.token,
    body: { status: "cancelled" },
  });
  const [[c]] = await pool.query("SELECT used_count FROM coupons WHERE store_id = ? AND code = 'HOLA10'", [ctx.a.id]);
  assert.equal(c.used_count, 0);
});

test("abonos: registrar pago extiende el vencimiento y reactiva la tienda", async () => {
  const [suRow] = await pool.query(
    "INSERT INTO users (store_id, name, email, password_hash, role) VALUES (NULL, 'SU test', ?, 'x', 'superadmin')",
    [`su-${suffix}@test.com`],
  );
  ctx.suId = suRow.insertId;
  const su = jwt.sign({ userId: suRow.insertId, storeId: null, role: "superadmin" }, process.env.JWT_SECRET);
  await pool.query("UPDATE stores SET plan_status = 'suspended', is_active = 0, paid_until = NULL WHERE id = ?", [ctx.b.id]);

  const blocked = await call("GET", `/public/${ctx.b.slug}/bootstrap`);
  assert.equal(blocked.status, 403, "una tienda suspendida no se ve");

  const pay = await call("POST", `/superadmin/stores/${ctx.b.id}/payments`, {
    token: su,
    body: { months: 2, amount: 30000, note: "Transferencia" },
  });
  assert.equal(pay.status, 200, JSON.stringify(pay.body));
  assert.equal(pay.body.data.reactivated, true);

  const [[row]] = await pool.query(
    "SELECT plan_status, DATEDIFF(paid_until, DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '-03:00'))) AS d FROM stores WHERE id = ?",
    [ctx.b.id],
  );
  assert.equal(row.plan_status, "active");
  assert.ok(row.d >= 58 && row.d <= 62, `vence en ~2 meses (fueron ${row.d} días)`);

  const again = await call("POST", `/superadmin/stores/${ctx.b.id}/payments`, { token: su, body: { months: 1 } });
  assert.equal(again.status, 200);
  const history = await call("GET", `/superadmin/stores/${ctx.b.id}/payments`, { token: su });
  assert.equal(history.body.data.length, 2);
  assert.equal(history.body.data[1].paid_until_after, history.body.data[0].paid_until_before, "el segundo pago parte del vencimiento anterior");

  const list = await call("GET", "/superadmin/stores", { token: su });
  assert.equal(list.status, 200);
  assert.ok(list.body.summary.active >= 1);

  const forbidden = await call("POST", `/superadmin/stores/${ctx.b.id}/payments`, { token: ctx.a.token, body: { months: 1 } });
  assert.equal(forbidden.status, 403, "un comercio no puede registrarse pagos");
});

test("los errores internos no exponen SQL", async () => {
  const res = await call("GET", "/admin/orders?status=%27", { token: ctx.a.token });
  assert.ok(res.status < 500 || !/SQL|column|syntax/i.test(res.body.message));
});

test("productos: duplicar copia opciones con stock 0 y queda pausado", async () => {
  const res = await call("POST", `/admin/products/${ctx.a.productId}/duplicate`, { token: ctx.a.token });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const [[copy]] = await pool.query("SELECT name, is_active FROM products WHERE id = ?", [res.body.data.id]);
  assert.equal(copy.name, "Malbec Reserva (copia)");
  assert.equal(copy.is_active, 0);
  const [vars] = await pool.query("SELECT stock FROM product_variants WHERE product_id = ?", [res.body.data.id]);
  assert.equal(vars.length, 2);
  assert.ok(vars.every((v) => Number(v.stock) === 0));
  assert.equal((await call("POST", `/admin/products/${ctx.a.productId}/duplicate`, { token: ctx.b.token })).status, 404);
});

test("catálogo: exportar, vista previa sin guardar, importar y actualizar", async () => {
  const exp = await fetch(`${base}/admin/products/export`, { headers: { authorization: `Bearer ${ctx.a.token}` } });
  assert.equal(exp.status, 200);
  const bytes = Buffer.from(await exp.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf], "BOM UTF-8 para que Excel lea los acentos");
  const text = bytes.toString("utf8");
  assert.ok(text.includes("nombre;categoria"), "separador ; para Excel en castellano");
  assert.ok(text.includes("Malbec Reserva"));

  const csv = [
    "Nombre;Categoría;Precio;Unidad;Paso;Opción;Valor;Stock;Activo",
    "Aceitunas negras;Almacén;3.200;unidad;;Tamaño;Frasco 300 g;12;si",
    "Aceitunas negras;Almacén;3.200;unidad;;Tamaño;Frasco 500 g;5;si",
    "Queso azul;Fiambrería;18.900,50;kg;0,1;Presentación;Horma;2,5;si",
    "Malbec Reserva;General;11000;;;Tamaño;750 ml;40;si",
  ].join("\n");

  const preview = await call("POST", "/admin/products/import", { token: ctx.a.token, body: { csv } });
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.equal(preview.body.data.dryRun, true);
  assert.equal(preview.body.data.summary.productos_nuevos, 2);
  assert.equal(preview.body.data.summary.productos_actualizados, 1);
  const [[{ n: before }]] = await pool.query("SELECT COUNT(*) AS n FROM products WHERE store_id = ? AND name = 'Queso azul'", [ctx.a.id]);
  assert.equal(before, 0, "la vista previa no guarda nada");

  const real = await call("POST", "/admin/products/import", { token: ctx.a.token, body: { csv, dry_run: false } });
  assert.equal(real.status, 200);
  const [[queso]] = await pool.query("SELECT base_price, unit_type, min_step FROM products WHERE store_id = ? AND name = 'Queso azul'", [ctx.a.id]);
  assert.equal(Number(queso.base_price), 18900.5);
  assert.equal(queso.unit_type, "kg");
  assert.equal(Number(queso.min_step), 0.1);
  const [[malbec]] = await pool.query(
    "SELECT p.base_price, v.stock FROM products p JOIN product_variants v ON v.product_id = p.id WHERE p.id = ? AND v.attribute_value = '750 ml'",
    [ctx.a.productId],
  );
  assert.equal(Number(malbec.base_price), 11000, "actualizó el precio del existente");
  assert.equal(Number(malbec.stock), 40);

  const bad = await call("POST", "/admin/products/import", {
    token: ctx.a.token,
    body: { csv: "nombre;categoria;precio\n;Almacén;100\nPan;Panadería;abc\nVino;Bebidas;100;;;" },
  });
  assert.equal(bad.status, 422);
  assert.deepEqual(bad.body.data.errors.map((e) => e.fila), [2, 3]);
});

test("equipo: el dueño suma personal; el personal no ve equipo ni reportes", async () => {
  const create = await call("POST", "/admin/team", {
    token: ctx.a.token,
    body: { name: "Caja", email: `caja-${suffix}@test.com`, password: "clave-larga-123", role: "staff" },
  });
  assert.equal(create.status, 201, JSON.stringify(create.body));
  const dup = await call("POST", "/admin/team", {
    token: ctx.a.token,
    body: { name: "Caja", email: `caja-${suffix}@test.com`, password: "clave-larga-123" },
  });
  assert.equal(dup.status, 409);
  assert.equal((await call("GET", "/admin/team", { token: ctx.a.staffToken })).status, 403);
  assert.equal((await call("GET", "/admin/reports", { token: ctx.a.staffToken })).status, 403);
  assert.equal((await call("GET", "/admin/orders", { token: ctx.a.staffToken })).status, 200, "el personal sí ve pedidos");
  const self = await call("PATCH", `/admin/team/${ctx.a.ownerId}`, { token: ctx.a.token, body: { is_active: false } });
  assert.equal(self.status, 400, "el dueño no se puede desactivar a sí mismo");
  const other = await call("PATCH", `/admin/team/${ctx.b.staffId}`, { token: ctx.a.token, body: { is_active: false } });
  assert.equal(other.status, 404, "no puede tocar usuarios de otra tienda");
});

test("sesiones: desactivar a alguien corta su sesión al instante", async () => {
  assert.equal((await call("GET", "/admin/orders", { token: ctx.a.staffToken })).status, 200);
  const off = await call("PATCH", `/admin/team/${ctx.a.staffId}`, { token: ctx.a.token, body: { is_active: false } });
  assert.equal(off.status, 200);
  assert.equal((await call("GET", "/admin/orders", { token: ctx.a.staffToken })).status, 401);
  await call("PATCH", `/admin/team/${ctx.a.staffId}`, { token: ctx.a.token, body: { is_active: true } });
  assert.equal((await call("GET", "/admin/orders", { token: ctx.a.staffToken })).status, 200);
});

test("sesiones: cambiar la contraseña invalida los tokens anteriores", async () => {
  const bcrypt = require("bcryptjs");
  await pool.query("UPDATE users SET password_hash = ? WHERE id = ?", [await bcrypt.hash("vieja-clave-123", 10), ctx.b.ownerId]);
  const wrong = await call("PATCH", "/auth/password", { token: ctx.b.token, body: { current_password: "mal", new_password: "nueva-clave-456" } });
  assert.equal(wrong.status, 400);
  await new Promise((r) => setTimeout(r, 1100)); // el token viejo tiene que ser de un segundo anterior
  const ok = await call("PATCH", "/auth/password", { token: ctx.b.token, body: { current_password: "vieja-clave-123", new_password: "nueva-clave-456" } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal((await call("GET", "/admin/orders", { token: ctx.b.token })).status, 401, "el token viejo ya no sirve");
  assert.equal((await call("GET", "/admin/orders", { token: ok.body.data.token })).status, 200, "el nuevo sí");
  ctx.b.token = ok.body.data.token;
});

test("un token con rol o tienda alterados se rechaza", async () => {
  const forged = jwt.sign({ userId: ctx.a.staffId, storeId: ctx.a.id, role: "store_admin" }, process.env.JWT_SECRET);
  assert.equal((await call("GET", "/admin/team", { token: forged })).status, 401);
  const otherStore = jwt.sign({ userId: ctx.a.ownerId, storeId: ctx.b.id, role: "store_admin" }, process.env.JWT_SECRET);
  assert.equal((await call("GET", "/admin/orders", { token: otherStore })).status, 401);
});

test("reportes: totales, productos y clientes del período", async () => {
  const res = await call("GET", "/admin/reports?days=30", { token: ctx.a.token });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const d = res.body.data;
  const [[real]] = await pool.query(
    "SELECT COUNT(*) AS n, SUM(total_amount) AS t FROM orders WHERE store_id = ? AND status <> 'cancelled'",
    [ctx.a.id],
  );
  assert.equal(d.totals.orders, Number(real.n));
  assert.equal(d.totals.revenue, Number(real.t));
  assert.ok(d.top_products.length >= 1);
  assert.ok(d.top_customers.length >= 1);
  assert.equal(d.by_payment.reduce((a, r) => a + r.orders, 0), d.totals.orders);
  const csv = await fetch(`${base}/admin/reports/orders.csv?days=30`, { headers: { authorization: `Bearer ${ctx.a.token}` } });
  assert.equal(csv.status, 200);
  assert.ok((await csv.text()).includes("Pedido;Fecha;Estado"));
});

test("subir un archivo que no es imagen se rechaza antes de llegar a Cloudinary", async () => {
  const form = new FormData();
  form.append("image", new Blob(["<svg onload=alert(1)>"], { type: "image/png" }), "foto.png");
  const res = await fetch(`${base}/admin/upload`, {
    method: "POST",
    headers: { authorization: `Bearer ${ctx.a.token}` },
    body: form,
  });
  assert.equal(res.status, 400);
});

test("mayorista: descuento por cantidad sumando opciones del mismo producto", async () => {
  const create = await call("POST", "/admin/products", {
    token: ctx.a.token,
    body: {
      category_id: ctx.a.categoryId,
      name: "Gaseosa 2,25 L",
      base_price: 2000,
      price_tiers: [{ min_qty: 6, discount_pct: 10 }, { min_qty: 12, discount_pct: 15 }],
      variants: [
        { attribute_name: "Sabor", attribute_value: "Cola", stock: 30 },
        { attribute_name: "Sabor", attribute_value: "Lima", stock: 30 },
      ],
    },
  });
  assert.equal(create.status, 201, JSON.stringify(create.body));
  const list = await call("GET", `/public/${ctx.a.slug}/products`);
  const prod = list.body.data.find((p) => p.id === create.body.data.id);
  assert.deepEqual(prod.price_tiers, [{ min_qty: 6, discount_pct: 10 }, { min_qty: 12, discount_pct: 15 }]);
  const [cola, lima] = prod.variants;
  ctx.a.tierVariants = [cola.id, lima.id];

  const base = { customer_name: "Kiosco", customer_phone: "3434000020", delivery_type: "pickup", payment_method: "transfer" };
  const five = await call("POST", `/public/${ctx.a.slug}/orders`, { body: { ...base, items: [{ variant_id: cola.id, quantity: 5 }] } });
  assert.equal(five.body.data.total_amount, 10000, "5 u. sin descuento");
  const six = await call("POST", `/public/${ctx.a.slug}/orders`, {
    body: { ...base, items: [{ variant_id: cola.id, quantity: 3 }, { variant_id: lima.id, quantity: 3 }] },
  });
  assert.equal(six.body.data.total_amount, 10800, "3 + 3 del mismo producto = 6 u. → 10%");
  const twelve = await call("POST", `/public/${ctx.a.slug}/orders`, { body: { ...base, items: [{ variant_id: lima.id, quantity: 12 }] } });
  assert.equal(twelve.body.data.total_amount, 20400, "12 u. → 15%");
  for (const o of [five, six, twelve]) {
    await call("PATCH", `/admin/orders/${o.body.data.id}/status`, { token: ctx.a.token, body: { status: "cancelled" } });
  }
});

test("mostrador: descuenta del mismo stock, queda entregada y no manda mails", async () => {
  MailService.outbox.length = 0;
  const [cola] = ctx.a.tierVariants;
  const [[before]] = await pool.query("SELECT stock FROM product_variants WHERE id = ?", [cola]);
  const sale = await call("POST", "/admin/counter-sales", {
    token: ctx.a.staffToken,
    body: { items: [{ variant_id: cola, quantity: 2 }], payment_method: "card", discount_amount: 500 },
  });
  assert.equal(sale.status, 201, JSON.stringify(sale.body));
  assert.equal(sale.body.data.total_amount, 3500);
  const [[after]] = await pool.query("SELECT stock FROM product_variants WHERE id = ?", [cola]);
  assert.equal(Number(after.stock), Number(before.stock) - 2);
  const [[o]] = await pool.query("SELECT status, channel, payment_method, created_by FROM orders WHERE id = ?", [sale.body.data.id]);
  assert.deepEqual({ ...o }, { status: "completed", channel: "counter", payment_method: "card", created_by: ctx.a.staffId });
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(MailService.outbox.length, 0);

  const tooMuch = await call("POST", "/admin/counter-sales", {
    token: ctx.a.token,
    body: { items: [{ variant_id: cola, quantity: 9999 }], payment_method: "cash_pickup" },
  });
  assert.equal(tooMuch.status, 409);
  const otherStore = await call("POST", "/admin/counter-sales", {
    token: ctx.b.token,
    body: { items: [{ variant_id: cola, quantity: 1 }], payment_method: "cash_pickup" },
  });
  assert.equal(otherStore.status, 400, "no vende variantes de otra tienda");
});

test("vista previa para WhatsApp: título, precio e imagen escapados", async () => {
  await pool.query("UPDATE products SET name = ? WHERE id = ?", ['Malbec "Reserva" <b>', ctx.a.productId]);
  const [[p]] = await pool.query("SELECT slug FROM products WHERE id = ?", [ctx.a.productId]);
  await pool.query("UPDATE products SET is_active = 1 WHERE id = ?", [ctx.a.productId]);
  const res = await fetch(`${base}/public/${ctx.a.slug}/share?producto=${p.slug}`);
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.ok(html.includes('property="og:title"'));
  assert.ok(html.includes("Malbec &quot;Reserva&quot; &lt;b&gt;"), "escapado");
  assert.ok(!html.includes("<b>"));
  assert.ok(html.includes("por unidad"));
  await pool.query("UPDATE products SET name = 'Malbec Reserva' WHERE id = ?", [ctx.a.productId]);
});

test("dominio propio: el superadmin lo asigna y la tienda se resuelve por dominio", async () => {
  const su = jwt.sign({ userId: ctx.suId, storeId: null, role: "superadmin" }, process.env.JWT_SECRET);
  const domain = `tienda-${suffix}.com.ar`;
  const set = await call("PATCH", `/superadmin/stores/${ctx.a.id}/domain`, { token: su, body: { custom_domain: `https://www.${domain}/` } });
  assert.equal(set.status, 200, JSON.stringify(set.body));
  assert.equal(set.body.data.custom_domain, domain);
  const dup = await call("PATCH", `/superadmin/stores/${ctx.b.id}/domain`, { token: su, body: { custom_domain: domain } });
  assert.equal(dup.status, 409);
  const bad = await call("PATCH", `/superadmin/stores/${ctx.b.id}/domain`, { token: su, body: { custom_domain: "no es un dominio" } });
  assert.equal(bad.status, 400);

  const resolved = await call("GET", `/domains/resolve?host=www.${domain}`);
  assert.equal(resolved.body.data.slug, ctx.a.slug);
  assert.equal((await call("GET", "/domains/resolve?host=otro.com")).status, 404);

  const cors = await fetch(`${base}/health`, { headers: { origin: `https://${domain}` } });
  assert.equal(cors.headers.get("access-control-allow-origin"), `https://${domain}`, "CORS acepta el dominio de la tienda");
  await call("PATCH", `/superadmin/stores/${ctx.a.id}/domain`, { token: su, body: { custom_domain: "" } });
});

// ---------- IA (servidor de Claude simulado) ----------
const http = require("node:http");

const withFakeClaude = async (reply, fn) => {
  const seen = [];
  const fake = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      seen.push({ headers: req.headers, body: JSON.parse(raw) });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ content: [{ type: "text", text: reply }] }));
    });
  });
  await new Promise((r) => fake.listen(0, r));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${fake.address().port}`;
  process.env.ANTHROPIC_API_KEY = "sk-ant-prueba";
  try {
    await fn(seen);
  } finally {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_BASE_URL;
    fake.close();
  }
};

test("IA: sin ANTHROPIC_API_KEY queda desactivada", async () => {
  const st = await call("GET", "/admin/ai/status", { token: ctx.a.token });
  assert.equal(st.body.data.enabled, false);
  const r = await call("POST", "/admin/ai/describe", { token: ctx.a.token, body: { name: "Yerba" } });
  assert.equal(r.status, 503);
});

test("IA: genera la descripción con los datos del producto", async () => {
  await withFakeClaude('"Yerba suave, ideal para el mate de todos los días."', async (seen) => {
    const r = await call("POST", "/admin/ai/describe", {
      token: ctx.a.token,
      body: { name: "Yerba Suave 1 kg", unit_type: "unidad", image_url: "https://res.cloudinary.com/x/y.jpg" },
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.description, "Yerba suave, ideal para el mate de todos los días.");
    const sent = seen[0];
    assert.equal(sent.headers["x-api-key"], "sk-ant-prueba");
    assert.equal(sent.headers["anthropic-version"], "2023-06-01");
    assert.equal(sent.body.model, "claude-haiku-5-5");
    assert.equal(sent.body.messages[0].content[0].source.url, "https://res.cloudinary.com/x/y.jpg");
    assert.ok(sent.body.messages[0].content[1].text.includes("Yerba Suave 1 kg"));
    assert.equal((await call("POST", "/admin/ai/describe", { token: ctx.a.token, body: { name: "" } })).status, 400);
  });
});

test("IA: foto de lista de precios → CSV para la vista previa (no guarda nada)", async () => {
  const reply = 'Acá va:\n```json\n{"productos":[{"nombre":"Queso cremoso","categoria":"Fiambres","precio":"8.500,5","unidad":"kg"},' +
    '{"nombre":"Café","categoria":"Almacén","precio":4200,"unidad":"unidad","opcion":"Presentación","valor":"250 g"},' +
    '{"nombre":"Sin precio","precio":0}],"dudas":["El precio de la manteca no se lee"]}\n```';
  await withFakeClaude(reply, async (seen) => {
    const [[before]] = await pool.query("SELECT COUNT(*) AS n FROM products WHERE store_id = ?", [ctx.a.id]);
    // PNG mínimo válido (firma correcta)
    const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");
    const form = new FormData();
    form.append("image", new Blob([png], { type: "image/png" }), "lista.png");
    const res = await fetch(`${base}/admin/ai/catalog-from-image`, {
      method: "POST",
      headers: { authorization: `Bearer ${ctx.a.token}` },
      body: form,
    });
    const body = await res.json();
    assert.equal(res.status, 200, JSON.stringify(body));
    // "8.500,5" se interpreta en formato argentino; el de precio 0 se descarta
    assert.equal(body.data.count, 2);
    assert.ok(body.data.csv.includes("Queso cremoso;Fiambres;;;8500,5;;kg"));
    assert.ok(body.data.csv.includes("Café;Almacén"));
    assert.ok(body.data.csv.includes("250 g"));
    assert.deepEqual(body.data.dudas, ["El precio de la manteca no se lee"]);
    assert.equal(seen[0].body.model, "claude-sonnet-5-5");
    assert.equal(seen[0].body.messages[0].content[0].source.type, "base64");
    const [[after]] = await pool.query("SELECT COUNT(*) AS n FROM products WHERE store_id = ?", [ctx.a.id]);
    assert.equal(after.n, before.n, "no guarda productos sin confirmación");

    const bad = new FormData();
    bad.append("image", new Blob([Buffer.from("hola")], { type: "image/png" }), "x.png");
    const r2 = await fetch(`${base}/admin/ai/catalog-from-image`, { method: "POST", headers: { authorization: `Bearer ${ctx.a.token}` }, body: bad });
    assert.equal(r2.status, 400);
  });
});

test("resumen semanal: ventas, reposición y una sola vez por semana", async () => {
  const DigestService = require("../src/services/digest.service.js");
  // Fijamos un lunes 10:00 de Argentina (13:00 UTC) cerca de las ventas de la prueba
  const now = new Date();
  const ar = new Date(now.getTime() - 3 * 3600 * 1000);
  const daysToNextMonday = (8 - ar.getUTCDay()) % 7 || 7;
  const monday = new Date(Date.UTC(ar.getUTCFullYear(), ar.getUTCMonth(), ar.getUTCDate() + daysToNextMonday, 13));
  const weekStart = new Date(monday.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);

  // Otra tienda no debe recibir nada si está desactivada
  await pool.query("UPDATE store_settings SET weekly_digest = 0 WHERE store_id = ?", [ctx.b.id]);
  const data = await DigestService.build(ctx.a.id, weekStart);
  assert.ok(data.orders >= 1, "cuenta las ventas de la semana");
  assert.ok(data.revenue > 0);
  assert.ok(data.top.length >= 1);
  const mail = DigestService.render(`Tienda <b>`, data);
  assert.ok(mail.html.includes("Tienda &lt;b&gt;"));

  // Martes: no se envía
  assert.equal(await DigestService.runDue(new Date(monday.getTime() + 24 * 3600 * 1000)), 0);
  // Lunes 8 AM Argentina: todavía no
  assert.equal(await DigestService.runDue(new Date(monday.getTime() - 2 * 3600 * 1000)), 0);

  MailService.outbox.length = 0;
  await DigestService.runDue(monday);
  const mine = MailService.outbox.filter((m) => m.subject.includes(`Tienda ${ctx.a.slug}`));
  assert.equal(mine.length, 1, "un resumen para la tienda A");
  assert.ok(!MailService.outbox.some((m) => m.subject.includes(`Tienda ${ctx.b.slug}`)), "B lo tiene desactivado");
  await DigestService.runDue(monday);
  assert.equal(MailService.outbox.filter((m) => m.subject.includes(`Tienda ${ctx.a.slug}`)).length, 1, "no se repite");
  await pool.query("DELETE FROM weekly_digests WHERE week_start = ?", [weekStart]);
  await pool.query("UPDATE store_settings SET weekly_digest = 1 WHERE store_id = ?", [ctx.b.id]);
});
