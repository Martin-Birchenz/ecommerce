const pool = require("../config/db.js");
const OrderService = require("../services/order.service.js");
const ShippingService = require("../services/shipping.service.js");

const OrderController = {
  createPublicOrder: async (req, res, next) => {
    try {
      const result = await OrderService.createOrder(req.storeId, req.body);
      res.status(201).json({
        success: true,
        message: "Pedido registrado correctamente",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  },

  quotePublicShipping: async (req, res, next) => {
    try {
      const quotes = await ShippingService.quoteRates(req.storeId, req.body);
      res.status(200).json({ success: true, data: quotes });
    } catch (error) {
      next(error);
    }
  },

  createMercadoPagoPreference: async (req, res, next) => {
    try {
      const orderId = Number(req.body.order_id);
      if (!orderId) {
        return res
          .status(400)
          .json({ success: false, message: "order_id requerido" });
      }
      const data = await OrderService.createMercadoPagoPreference(
        req.storeId,
        req.params.slug,
        orderId,
      );
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },

  // Webhook público de Mercado Pago por tienda
  mercadoPagoWebhook: async (req, res) => {
    try {
      const storeId = Number(req.params.storeId);
      const paymentId =
        req.body?.data?.id || req.query?.["data.id"] || req.query?.id;

      if (storeId && paymentId) {
        await OrderService.processMercadoPagoWebhook(storeId, paymentId);
      }
      res.sendStatus(200);
    } catch (error) {
      console.error("[MP Webhook Error]:", error.message);
      res.sendStatus(200);
    }
  },

  // Público: seguimiento de un pedido con su token privado
  trackPublicOrder: async (req, res, next) => {
    try {
      const token = String(req.params.token || "");
      if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) {
        return res.status(404).json({ success: false, message: "No encontramos ese pedido" });
      }
      const [[order]] = await pool.query(
        `SELECT id, order_number, status, payment_method, delivery_method, customer_name,
                subtotal, discount_amount, coupon_code, shipping_cost, total_amount,
                shipping_carrier, shipping_tracking_code, created_at, updated_at
         FROM orders WHERE public_token = ? AND store_id = ? LIMIT 1`,
        [token, req.storeId],
      );
      if (!order) {
        return res.status(404).json({ success: false, message: "No encontramos ese pedido" });
      }
      const [items] = await pool.query(
        `SELECT oi.product_name_snapshot, oi.variant_label_snapshot, oi.quantity, oi.unit_price, oi.subtotal, p.unit_type
         FROM order_items oi LEFT JOIN products p ON p.id = oi.product_id
         WHERE oi.order_id = ?`,
        [order.id],
      );
      const { id, customer_name: customerName, delivery_method: dm, ...rest } = order;
      res.status(200).json({
        success: true,
        data: {
          ...rest,
          customer_first_name: String(customerName).split(" ")[0],
          delivery_type: dm === "pickup" ? "pickup" : "delivery",
          items,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  // Admin: venta de mostrador
  createCounterSale: async (req, res, next) => {
    try {
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      const parsed = items.map((i) => ({
        variant_id: Number(i.variant_id),
        quantity: Math.round(Number(i.quantity) * 1000) / 1000,
      }));
      if (parsed.length === 0 || parsed.length > 100 || parsed.some((i) => !Number.isInteger(i.variant_id) || !(i.quantity > 0))) {
        return res.status(400).json({ success: false, message: "Revisá los productos de la venta" });
      }
      const method = req.body?.payment_method;
      if (!["cash_pickup", "transfer", "mercadopago", "card"].includes(method)) {
        return res.status(400).json({ success: false, message: "Elegí cómo pagó el cliente" });
      }
      const sale = await OrderService.createCounterSale(req.storeId, req.user.userId, {
        items: parsed,
        payment_method: method,
        discount_amount: req.body?.discount_amount,
        customer_name: req.body?.customer_name ? String(req.body.customer_name).trim().slice(0, 120) : null,
        customer_phone: req.body?.customer_phone ? String(req.body.customer_phone).trim().slice(0, 40) : null,
        note: req.body?.note ? String(req.body.note).trim().slice(0, 500) : null,
      });
      res.status(201).json({ success: true, data: sale });
    } catch (error) {
      next(error);
    }
  },

  // Admin: listar pedidos con paginación, búsqueda y conteo por estado
  getAdminOrders: async (req, res, next) => {
    try {
      const STATUSES = ["pending", "paid", "preparing", "completed", "cancelled"];
      const status = STATUSES.includes(req.query.status) ? req.query.status : null;
      const pageSize = Math.min(Math.max(Number(req.query.page_size) || 20, 1), 100);
      const page = Math.max(Number(req.query.page) || 1, 1);
      const q = String(req.query.q || "").trim().slice(0, 80);

      const where = ["o.store_id = ?"];
      const params = [req.storeId];
      if (q) {
        const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
        where.push("(o.order_number LIKE ? OR o.customer_name LIKE ? OR o.customer_phone LIKE ?)");
        params.push(like, like, like);
      }

      // Conteos por estado (respetan la búsqueda, no el filtro de estado)
      const [countRows] = await pool.query(
        `SELECT o.status, COUNT(*) AS n FROM orders o WHERE ${where.join(" AND ")} GROUP BY o.status`,
        params,
      );
      const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
      for (const r of countRows) counts[r.status] = Number(r.n);
      counts.all = STATUSES.reduce((a, s) => a + counts[s], 0);

      if (status) {
        where.push("o.status = ?");
        params.push(status);
      }
      const total = status ? counts[status] : counts.all;

      // Alias para el panel: delivery_type / shipping_address / shipping_notes
      const [orders] = await pool.query(
        `SELECT o.*,
                CASE WHEN o.delivery_method = 'pickup' THEN 'pickup' ELSE 'delivery' END AS delivery_type,
                o.delivery_address AS shipping_address,
                o.customer_notes AS shipping_notes
         FROM orders o
         WHERE ${where.join(" AND ")}
         ORDER BY o.created_at DESC, o.id DESC
         LIMIT ? OFFSET ?`,
        [...params, pageSize, (page - 1) * pageSize],
      );

      let enriched = [];
      if (orders.length > 0) {
        const [items] = await pool.query(
          "SELECT * FROM order_items WHERE order_id IN (?)",
          [orders.map((o) => o.id)],
        );
        enriched = orders.map((order) => ({
          ...order,
          items: items.filter((i) => i.order_id === order.id),
        }));
      }

      res.status(200).json({
        success: true,
        data: enriched,
        meta: {
          page,
          page_size: pageSize,
          total,
          pages: Math.max(1, Math.ceil(total / pageSize)),
          counts,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  // Admin: generar etiqueta de envío Correo Argentino / Andreani
  generateShippingLabel: async (req, res, next) => {
    try {
      const orderId = Number(req.params.id);
      const { carrier } = req.body || {};
      const labelData = await ShippingService.generateOrderLabel(
        req.storeId,
        orderId,
        carrier,
      );
      res.status(200).json({
        success: true,
        message: "Etiqueta de envío generada correctamente",
        data: labelData,
      });
    } catch (error) {
      next(error);
    }
  },

  // Admin: cargar el código de seguimiento real que entregó el transportista
  setTracking: async (req, res, next) => {
    try {
      const orderId = Number(req.params.id);
      const carrier = String(req.body?.carrier || "").trim();
      const code = String(req.body?.tracking_code || "").trim();
      if (!["andreani", "correo_argentino", "propio"].includes(carrier)) {
        return res.status(400).json({ success: false, message: "Transportista no válido" });
      }
      if (code.length < 4 || code.length > 100 || !/^[A-Za-z0-9-]+$/.test(code)) {
        return res.status(400).json({
          success: false,
          message: "El código de seguimiento solo puede tener letras, números y guiones",
        });
      }
      const [result] = await pool.query(
        `UPDATE orders SET shipping_carrier = ?, shipping_tracking_code = ?
         WHERE id = ? AND store_id = ? AND delivery_method <> 'pickup'`,
        [carrier, code, orderId, req.storeId],
      );
      if (result.affectedRows === 0) {
        return res.status(404).json({ success: false, message: "Pedido con envío no encontrado" });
      }
      res.status(200).json({ success: true, message: "Seguimiento guardado" });
    } catch (error) {
      next(error);
    }
  },

  // Admin: HTML imprimible 10x15cm de etiqueta
  printShippingLabel: async (req, res, next) => {
    try {
      const orderId = Number(req.params.id);
      const html = await ShippingService.getPrintableLabelHtml(
        req.storeId,
        orderId,
      );
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.status(200).send(html);
    } catch (error) {
      next(error);
    }
  },

  // Admin: actualizar estado (y devolver stock si se cancela)
  updateOrderStatus: async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const orderId = Number(req.params.id);
      const { status } = req.body;

      await connection.beginTransaction();

      const [orders] = await connection.query(
        "SELECT id, status FROM orders WHERE id = ? AND store_id = ? FOR UPDATE",
        [orderId, req.storeId],
      );

      if (orders.length === 0) {
        await connection.rollback();
        return res
          .status(404)
          .json({ success: false, message: "Pedido no encontrado" });
      }

      const currentOrder = orders[0];

      // Un pedido cancelado ya devolvió su stock: reactivarlo lo duplicaría.
      if (currentOrder.status === "cancelled" && status !== "cancelled") {
        await connection.rollback();
        return res.status(409).json({
          success: false,
          message:
            "Un pedido cancelado no se puede reactivar. Creá un pedido nuevo si el cliente vuelve a comprar.",
        });
      }

      if (status === "cancelled" && currentOrder.status !== "cancelled") {
        await OrderService.restoreStock(connection, req.storeId, orderId);
      }

      await connection.query(
        "UPDATE orders SET status = ? WHERE id = ? AND store_id = ?",
        [status, orderId, req.storeId],
      );

      await connection.commit();
      res
        .status(200)
        .json({ success: true, message: "Estado del pedido actualizado" });
    } catch (error) {
      await connection.rollback();
      next(error);
    } finally {
      connection.release();
    }
  },
};

module.exports = OrderController;
