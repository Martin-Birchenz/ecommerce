const pool = require("../config/db.js");
const { decryptFields, decryptSecret } = require("../utils/secrets.js");
const MailService = require("./mail.service.js");
const crypto = require("crypto");
const { MercadoPagoConfig, Preference, Payment } = require("mercadopago");
const { httpError } = require("../utils/http.js");
const { parseZones } = require("../utils/settings.mapper.js");

// La API pública habla de pickup/delivery; la base guarda el enum delivery_method.
const DELIVERY_METHOD = { pickup: "pickup", delivery: "local_delivery" };

// Ej: 261210-7KQ3M (fecha + 5 caracteres aleatorios). Único por tienda (índice uq_store_order_number).
const generateOrderNumber = () => {
  const d = new Date();
  const ymd = `${String(d.getUTCFullYear()).slice(-2)}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
  const rand = crypto.randomBytes(4).readUInt32BE(0).toString(36).toUpperCase().padStart(5, "0").slice(-5);
  return `${ymd}-${rand}`;
};

const restoreStock = async (connection, storeId, orderId) => {
  const [items] = await connection.query(
    `SELECT oi.variant_id, oi.quantity
     FROM order_items oi
     INNER JOIN orders o ON o.id = oi.order_id
     WHERE oi.order_id = ? AND o.store_id = ?`,
    [orderId, storeId],
  );
  for (const item of items) {
    await connection.query(
      "UPDATE product_variants SET stock = stock + ? WHERE id = ? AND store_id = ?",
      [item.quantity, item.variant_id, storeId],
    );
  }
  // Liberar también el uso del cupón, si lo hubo.
  await connection.query(
    `UPDATE coupons c
     INNER JOIN orders o ON o.store_id = c.store_id AND o.coupon_code = c.code
     SET c.used_count = GREATEST(c.used_count - 1, 0)
     WHERE o.id = ? AND o.store_id = ?`,
    [orderId, storeId],
  );
};


/**
 * Valida y reserva el stock de los ítems de un pedido dentro de una transacción.
 * - Ordena por variante para que los bloqueos FOR UPDATE no se crucen (deadlocks).
 * - Exige que la cantidad respete el mínimo/paso del producto.
 * - Aplica descuentos por cantidad (price_tiers) sumando todas las opciones del mismo producto.
 * Lo usan la compra web y la venta de mostrador: un único stock para los dos canales.
 */
const reserveItems = async (connection, storeId, items) => {
  const qtyByVariant = new Map();
  for (const item of items) {
    qtyByVariant.set(
      item.variant_id,
      Math.round(((qtyByVariant.get(item.variant_id) || 0) + item.quantity) * 1000) / 1000,
    );
  }
  const sortedVariantIds = Array.from(qtyByVariant.keys()).sort((a, b) => a - b);

  const lines = [];
  for (const variantId of sortedVariantIds) {
    const requestedQty = qtyByVariant.get(variantId);
    const [rows] = await connection.query(
      `SELECT pv.id AS variant_id, pv.stock, pv.price_override, pv.attribute_value, pv.is_active AS variant_active,
              p.id AS product_id, p.name AS product_name, p.base_price, p.is_active AS product_active,
              p.unit_type, p.min_step
       FROM product_variants pv
       INNER JOIN products p ON pv.product_id = p.id
       WHERE pv.id = ? AND pv.store_id = ?
       FOR UPDATE`,
      [variantId, storeId],
    );
    if (rows.length === 0 || !rows[0].variant_active || !rows[0].product_active) {
      throw httpError(400, `El producto seleccionado ya no está disponible (variante #${variantId})`);
    }
    const v = rows[0];

    // Se compara en milésimas para evitar errores de coma flotante (ej. de a 0,1 kg)
    const stepMilli = Math.max(1, Math.round(Number(v.min_step || 1) * 1000));
    const qtyMilli = Math.round(requestedQty * 1000);
    if (qtyMilli < stepMilli || qtyMilli % stepMilli !== 0) {
      throw httpError(
        400,
        `La cantidad de "${v.product_name}" tiene que ser múltiplo de ${Number(v.min_step).toLocaleString("es-AR")}`,
      );
    }
    if (v.stock < requestedQty) {
      throw httpError(409, `Stock insuficiente para "${v.product_name} (${v.attribute_value})". Disponible: ${v.stock}`);
    }
    lines.push({ v, requestedQty });
  }

  // Descuento por cantidad: se elige el mayor escalón alcanzado por producto
  const productIds = [...new Set(lines.map((l) => l.v.product_id))];
  const qtyByProduct = new Map();
  for (const l of lines) {
    qtyByProduct.set(l.v.product_id, (qtyByProduct.get(l.v.product_id) || 0) + l.requestedQty);
  }
  const discountByProduct = new Map();
  if (productIds.length > 0) {
    const [tiers] = await connection.query(
      "SELECT product_id, min_qty, discount_pct FROM price_tiers WHERE store_id = ? AND product_id IN (?)",
      [storeId, productIds],
    );
    for (const t of tiers) {
      if (qtyByProduct.get(t.product_id) + 1e-9 >= Number(t.min_qty)) {
        discountByProduct.set(t.product_id, Math.max(discountByProduct.get(t.product_id) || 0, Number(t.discount_pct)));
      }
    }
  }

  let subtotal = 0;
  const resolvedItems = [];
  for (const { v, requestedQty } of lines) {
    const listPrice = v.price_override !== null ? Number(v.price_override) : Number(v.base_price);
    const pct = discountByProduct.get(v.product_id) || 0;
    const unitPrice = Number((listPrice * (1 - pct / 100)).toFixed(2));
    const lineSubtotal = Number((unitPrice * requestedQty).toFixed(2));
    subtotal = Number((subtotal + lineSubtotal).toFixed(2));
    resolvedItems.push({
      product_id: v.product_id,
      variant_id: v.variant_id,
      product_name_snapshot: v.product_name,
      variant_label_snapshot: v.attribute_value,
      quantity: requestedQty,
      unit_type: v.unit_type,
      unit_price: unitPrice,
      list_price: listPrice,
      tier_discount_pct: pct,
      subtotal: lineSubtotal,
    });
    await connection.query(
      "UPDATE product_variants SET stock = stock - ? WHERE id = ? AND store_id = ?",
      [requestedQty, v.variant_id, storeId],
    );
  }
  return { resolvedItems, subtotal };
};

const OrderService = {
  createOrder: async (storeId, payload) => {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      // 1. Verificar configuración de medios de pago, envío y zonas de la tienda
      const [settingsRows] = await connection.query(
        `SELECT mp_enabled, mp_access_token, transfer_enabled, cash_pickup_enabled,
                allow_delivery, allow_pickup, flat_delivery_cost,
                free_shipping_min, shipping_zones
         FROM store_settings
         WHERE store_id = ? LIMIT 1`,
        [storeId],
      );
      if (settingsRows.length === 0) {
        const err = new Error("Configuración de tienda no encontrada");
        err.statusCode = 404;
        throw err;
      }
      const settings = settingsRows[0];

      if (
        payload.payment_method === "mercadopago" &&
        (!settings.mp_enabled || !settings.mp_access_token)
      ) {
        const err = new Error("Este comercio no tiene habilitado Mercado Pago");
        err.statusCode = 400;
        throw err;
      }
      if (payload.payment_method === "transfer" && !settings.transfer_enabled) {
        const err = new Error("Este comercio no acepta transferencias");
        err.statusCode = 400;
        throw err;
      }
      if (
        payload.payment_method === "cash_pickup" &&
        !settings.cash_pickup_enabled
      ) {
        const err = new Error("Este comercio no acepta pago en efectivo");
        err.statusCode = 400;
        throw err;
      }
      if (payload.delivery_type === "delivery" && !settings.allow_delivery) {
        throw httpError(400, "Este comercio no realiza envíos a domicilio");
      }
      if (payload.delivery_type === "pickup" && !settings.allow_pickup) {
        throw httpError(400, "Este comercio no ofrece retiro en el local");
      }

      // 2. Validar cantidades, aplicar precios por cantidad y reservar stock (con bloqueo)
      const { resolvedItems, subtotal: itemsSubtotal } = await reserveItems(connection, storeId, payload.items);
      let subtotal = itemsSubtotal;

      // 3. Validar y descontar cupón si fue enviado
      let appliedCouponCode = null;
      let discountAmount = 0;

      if (payload.coupon_code && payload.coupon_code.trim() !== "") {
        const cleanCode = payload.coupon_code.toUpperCase().trim();
        const [couponRows] = await connection.query(
          `SELECT * FROM coupons
           WHERE store_id = ? AND code = ? AND is_active = 1
           FOR UPDATE`,
          [storeId, cleanCode],
        );

        if (couponRows.length === 0) {
          const err = new Error("El cupón ingresado no es válido");
          err.statusCode = 400;
          throw err;
        }

        const coupon = couponRows[0];
        if (coupon.expires_at && new Date(coupon.expires_at) < new Date()) {
          const err = new Error("El cupón ingresado ya venció");
          err.statusCode = 400;
          throw err;
        }
        if (
          coupon.usage_limit !== null &&
          coupon.used_count >= coupon.usage_limit
        ) {
          const err = new Error("El cupón alcanzó su límite de usos");
          err.statusCode = 400;
          throw err;
        }
        if (subtotal < Number(coupon.min_order_amount)) {
          const err = new Error(
            `El monto mínimo para este cupón es $${Number(coupon.min_order_amount).toLocaleString("es-AR")}`,
          );
          err.statusCode = 400;
          throw err;
        }

        appliedCouponCode = coupon.code;
        discountAmount =
          coupon.discount_type === "percentage"
            ? Number(
                ((subtotal * Number(coupon.discount_value)) / 100).toFixed(2),
              )
            : Math.min(subtotal, Number(coupon.discount_value));

        await connection.query(
          "UPDATE coupons SET used_count = used_count + 1 WHERE id = ?",
          [coupon.id],
        );
      }

      // 4. Calcular costo de envío (por zona elegida o tarifa plana, con regla de envío gratis)
      const netMerchandiseTotal = Math.max(
        0,
        Number((subtotal - discountAmount).toFixed(2)),
      );
      let shippingCost = 0;
      let resolvedShippingNotes = payload.shipping_notes || "";

      if (payload.delivery_type === "delivery") {
        let baseShipping = Number(settings.flat_delivery_cost || 0);

        const zones = parseZones(settings.shipping_zones);

        if (
          Array.isArray(zones) &&
          zones.length > 0 &&
          payload.shipping_zone_name
        ) {
          const matchedZone = zones.find(
            (z) =>
              z.name.toLowerCase().trim() ===
              payload.shipping_zone_name.toLowerCase().trim(),
          );
          if (matchedZone) {
            baseShipping = Number(matchedZone.cost || 0);
            resolvedShippingNotes =
              `[Zona: ${matchedZone.name}] ${resolvedShippingNotes}`.trim();
          }
        }

        if (
          settings.free_shipping_min !== null &&
          Number(settings.free_shipping_min) > 0 &&
          netMerchandiseTotal >= Number(settings.free_shipping_min)
        ) {
          shippingCost = 0;
        } else {
          shippingCost = baseShipping;
        }
      }

      const totalAmount = Number(
        (netMerchandiseTotal + shippingCost).toFixed(2),
      );
      // 5. Insertar cabecera del pedido (reintenta si el número aleatorio colisiona)
      let orderNumber;
      let orderResult;
      // Token privado para el link de seguimiento del cliente (no adivinable)
      const publicToken = crypto.randomBytes(18).toString("base64url");
      for (let attempt = 0; attempt < 3; attempt += 1) {
        orderNumber = generateOrderNumber();
        try {
          [orderResult] = await connection.query(
        `INSERT INTO orders
          (store_id, order_number, customer_name, customer_phone, customer_email,
           delivery_method, delivery_address, customer_notes, payment_method, coupon_code,
           status, subtotal, discount_amount, shipping_cost, total_amount, public_token)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?)`,
        [
          storeId,
          orderNumber,
          payload.customer_name,
          payload.customer_phone,
          payload.customer_email || null,
          DELIVERY_METHOD[payload.delivery_type],
          payload.delivery_type === "delivery"
            ? payload.shipping_address
            : null,
          resolvedShippingNotes || null,
          payload.payment_method,
          appliedCouponCode,
          subtotal,
          discountAmount,
          shippingCost,
          totalAmount,
          publicToken,
        ],
          );
          break;
        } catch (insertError) {
          if (insertError.code !== "ER_DUP_ENTRY" || attempt === 2) throw insertError;
        }
      }

      const orderId = orderResult.insertId;

      for (const item of resolvedItems) {
        await connection.query(
          `INSERT INTO order_items
            (order_id, product_id, variant_id, product_name_snapshot, variant_label_snapshot, quantity, unit_price, subtotal)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            orderId,
            item.product_id,
            item.variant_id,
            item.product_name_snapshot,
            item.variant_label_snapshot,
            item.quantity,
            item.unit_price,
            item.subtotal,
          ],
        );
      }

      await connection.commit();

      // Aviso al comercio por mail, sin demorar ni arriesgar la compra del cliente
      setImmediate(() => {
        MailService.notifyNewOrder(storeId, orderId).catch((e) =>
          console.error(`[mail] No se pudo avisar el pedido ${orderNumber}:`, e.message),
        );
      });

      return {
        id: orderId,
        order_number: orderNumber,
        public_token: publicToken,
        status: "pending",
        subtotal,
        discount_amount: discountAmount,
        coupon_code: appliedCouponCode,
        shipping_cost: shippingCost,
        total_amount: totalAmount,
        items: resolvedItems,
      };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

  createMercadoPagoPreference: async (storeId, slug, orderId) => {
    const [orders] = await pool.query(
      "SELECT * FROM orders WHERE id = ? AND store_id = ? LIMIT 1",
      [orderId, storeId],
    );
    if (orders.length === 0) {
      const err = new Error("Pedido no encontrado");
      err.statusCode = 404;
      throw err;
    }
    const order = orders[0];
    if (order.status !== "pending" || order.payment_method !== "mercadopago") {
      throw httpError(409, "Este pedido ya no admite un nuevo link de pago");
    }

    const [settingsRows] = await pool.query(
      "SELECT mp_enabled, mp_access_token FROM store_settings WHERE store_id = ? LIMIT 1",
      [storeId],
    );
    const settings = decryptFields(settingsRows[0], ["mp_access_token"]);
    if (!settings?.mp_enabled || !settings?.mp_access_token) {
      const err = new Error(
        "El comercio no tiene configurado el token de Mercado Pago",
      );
      err.statusCode = 400;
      throw err;
    }

    const client = new MercadoPagoConfig({
      accessToken: settings.mp_access_token,
    });
    const preference = new Preference(client);

    const frontendBase = (
      process.env.FRONTEND_URL || "http://localhost:5173"
    ).replace(/\/$/, "");
    if (!process.env.BACKEND_URL) {
      throw httpError(500, "BACKEND_URL no está configurada en el servidor");
    }
    const backendBase = process.env.BACKEND_URL.replace(/\/$/, "");

    const response = await preference.create({
      body: {
        items: [
          {
            id: String(order.order_number),
            title: `Pedido #${order.order_number}`,
            quantity: 1,
            currency_id: "ARS",
            unit_price: Number(order.total_amount),
          },
        ],
        ...(order.customer_email ? { payer: { email: order.customer_email } } : {}),
        external_reference: `${storeId}:${order.id}`,
        notification_url: `${backendBase}/api/webhooks/mercadopago/${storeId}`,
        back_urls: {
          success: `${frontendBase}/t/${slug}/checkout/success?order=${order.order_number}${order.public_token ? `&seguimiento=${order.public_token}` : ""}`,
          failure: `${frontendBase}/t/${slug}/checkout/failure?order=${order.order_number}${order.public_token ? `&seguimiento=${order.public_token}` : ""}`,
          pending: `${frontendBase}/t/${slug}/checkout/pending?order=${order.order_number}${order.public_token ? `&seguimiento=${order.public_token}` : ""}`,
        },
        auto_return: "approved",
      },
    });

    return {
      preference_id: response.id,
      init_point: response.init_point,
    };
  },

  processMercadoPagoWebhook: async (storeId, paymentId) => {
    const connection = await pool.getConnection();
    try {
      const [settings] = await connection.query(
        "SELECT mp_access_token FROM store_settings WHERE store_id = ? LIMIT 1",
        [storeId],
      );
      if (settings.length === 0 || !settings[0].mp_access_token) return;

      const client = new MercadoPagoConfig({
        accessToken: decryptSecret(settings[0].mp_access_token),
      });
      const paymentApi = new Payment(client);
      const paymentInfo = await paymentApi.get({ id: paymentId });

      if (!paymentInfo?.external_reference) return;

      const [refStoreStr, orderIdStr] = String(paymentInfo.external_reference).split(":");
      const orderId = Number(orderIdStr);
      if (!orderId || Number(refStoreStr) !== Number(storeId)) return;

      await connection.beginTransaction();

      // Bloquear orden para garantizar idempotencia si MP reenvía el webhook
      const [orders] = await connection.query(
        "SELECT id, status, total_amount FROM orders WHERE id = ? AND store_id = ? FOR UPDATE",
        [orderId, storeId],
      );

      if (orders.length === 0) {
        await connection.commit();
        return;
      }

      const currentStatus = orders[0].status;

      if (paymentInfo.status === "approved") {
        const paid = Number(paymentInfo.transaction_amount || 0);
        const expected = Number(orders[0].total_amount);
        if (paid + 0.01 < expected) {
          console.warn(
            `[MP Webhook] Pago ${paymentId} de $${paid} menor al total $${expected} del pedido ${orderId}. No se marca como pagado.`,
          );
        } else if (currentStatus === "pending") {
          // El stock ya fue reservado al crear la orden en createOrder
          await connection.query(
            "UPDATE orders SET status = 'paid', mp_payment_id = ? WHERE id = ? AND store_id = ?",
            [String(paymentId), orderId, storeId],
          );
        } else if (currentStatus === "cancelled") {
          // Pago aprobado sobre un pedido ya cancelado (stock devuelto): requiere revisión manual.
          await connection.query(
            "UPDATE orders SET mp_payment_id = ? WHERE id = ? AND store_id = ?",
            [String(paymentId), orderId, storeId],
          );
          console.warn(
            `[MP Webhook] Pago aprobado ${paymentId} para pedido cancelado ${orderId}. Revisar y reembolsar o reactivar.`,
          );
        }
      } else if (
        (paymentInfo.status === "rejected" ||
          paymentInfo.status === "cancelled") &&
        currentStatus === "pending"
      ) {
        // Devolver stock reservado si el pago fue rechazado o cancelado
        await restoreStock(connection, storeId, orderId);
        await connection.query(
          "UPDATE orders SET status = 'cancelled', mp_payment_id = ? WHERE id = ? AND store_id = ?",
          [String(paymentId), orderId, storeId],
        );
      }

      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },
};

/**
 * Venta de mostrador: mismo stock que la web, queda entregada y cobrada en el acto.
 * No manda mails ni genera link de seguimiento.
 */
OrderService.createCounterSale = async (storeId, userId, payload) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const { resolvedItems, subtotal } = await reserveItems(connection, storeId, payload.items);
    const discount = Math.min(subtotal, Math.max(0, Number(payload.discount_amount) || 0));
    const total = Number((subtotal - discount).toFixed(2));

    let orderNumber;
    let orderResult;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      orderNumber = generateOrderNumber();
      try {
        [orderResult] = await connection.query(
          `INSERT INTO orders
            (store_id, order_number, customer_name, customer_phone, delivery_method, customer_notes,
             payment_method, status, subtotal, discount_amount, shipping_cost, total_amount, channel, created_by)
           VALUES (?, ?, ?, ?, 'pickup', ?, ?, 'completed', ?, ?, 0, ?, 'counter', ?)`,
          [
            storeId,
            orderNumber,
            payload.customer_name || "Venta de mostrador",
            payload.customer_phone || "",
            payload.note || null,
            payload.payment_method,
            subtotal,
            discount,
            total,
            userId,
          ],
        );
        break;
      } catch (e) {
        if (e.code !== "ER_DUP_ENTRY" || attempt === 2) throw e;
      }
    }
    for (const item of resolvedItems) {
      await connection.query(
        `INSERT INTO order_items
          (order_id, product_id, variant_id, product_name_snapshot, variant_label_snapshot, quantity, unit_price, subtotal)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [orderResult.insertId, item.product_id, item.variant_id, item.product_name_snapshot,
          item.variant_label_snapshot, item.quantity, item.unit_price, item.subtotal],
      );
    }
    await connection.commit();
    return {
      id: orderResult.insertId,
      order_number: orderNumber,
      subtotal,
      discount_amount: discount,
      total_amount: total,
      items: resolvedItems,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

OrderService.restoreStock = restoreStock;
OrderService.reserveItems = reserveItems;

module.exports = OrderService;
