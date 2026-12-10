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

  // Admin: listar pedidos del comercio con sus ítems
  getAdminOrders: async (req, res, next) => {
    try {
      const { status } = req.query;
      // Alias para el panel: delivery_type / shipping_address / shipping_notes
      let sql = `SELECT o.*,
                        CASE WHEN o.delivery_method = 'pickup' THEN 'pickup' ELSE 'delivery' END AS delivery_type,
                        o.delivery_address AS shipping_address,
                        o.customer_notes AS shipping_notes
                 FROM orders o WHERE o.store_id = ?`;
      const params = [req.storeId];

      if (status && status !== "all") {
        sql += " AND o.status = ?";
        params.push(status);
      }
      sql += " ORDER BY o.created_at DESC LIMIT 200";

      const [orders] = await pool.query(sql, params);

      if (orders.length === 0) {
        return res.status(200).json({ success: true, data: [] });
      }

      const orderIds = orders.map((o) => o.id);
      const [items] = await pool.query(
        `SELECT * FROM order_items WHERE order_id IN (?)`,
        [orderIds],
      );

      const enriched = orders.map((order) => ({
        ...order,
        items: items.filter((i) => i.order_id === order.id),
      }));

      res.status(200).json({ success: true, data: enriched });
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
