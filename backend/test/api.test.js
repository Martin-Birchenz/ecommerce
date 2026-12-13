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
  const token = jwt.sign(
    { userId: 999999, storeId: s.insertId, role: "store_admin" },
    process.env.JWT_SECRET,
  );
  const staffToken = jwt.sign(
    { userId: 999998, storeId: s.insertId, role: "staff" },
    process.env.JWT_SECRET,
  );
  return { id: s.insertId, slug, categoryId: c.insertId, token, staffToken };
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
  const su = jwt.sign({ userId: 999997, storeId: null, role: "superadmin" }, process.env.JWT_SECRET);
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
