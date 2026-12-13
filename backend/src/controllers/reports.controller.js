const pool = require("../config/db.js");
const { toCsv } = require("../utils/csv.js");

const LOCAL = "CONVERT_TZ(o.created_at, '+00:00', '-03:00')";
const TODAY = "DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '-03:00'))";
const VALID = "o.status <> 'cancelled'";

/** Rango en días (hora argentina): de hoy hacia atrás. */
const rangeDays = (req) => {
  const d = Number(req.query.days);
  return [7, 30, 90, 365].includes(d) ? d : 30;
};

const ReportsController = {
  summary: async (req, res, next) => {
    try {
      const days = rangeDays(req);
      const inRange = `DATE(${LOCAL}) > ${TODAY} - INTERVAL ? DAY`;
      const inPrev = `DATE(${LOCAL}) <= ${TODAY} - INTERVAL ? DAY AND DATE(${LOCAL}) > ${TODAY} - INTERVAL ? DAY`;
      const sid = req.storeId;

      const [[cur]] = await pool.query(
        `SELECT COUNT(*) AS orders, COALESCE(SUM(o.total_amount),0) AS revenue, COALESCE(AVG(o.total_amount),0) AS avg_ticket,
                COUNT(DISTINCT o.customer_phone) AS customers
         FROM orders o WHERE o.store_id = ? AND ${VALID} AND ${inRange}`,
        [sid, days],
      );
      const [[prev]] = await pool.query(
        `SELECT COUNT(*) AS orders, COALESCE(SUM(o.total_amount),0) AS revenue
         FROM orders o WHERE o.store_id = ? AND ${VALID} AND ${inPrev}`,
        [sid, days, days * 2],
      );
      const [series] = await pool.query(
        `SELECT DATE_FORMAT(DATE(${LOCAL}), '%Y-%m-%d') AS day, SUM(o.total_amount) AS revenue, COUNT(*) AS orders
         FROM orders o WHERE o.store_id = ? AND ${VALID} AND ${inRange}
         GROUP BY day ORDER BY day`,
        [sid, days],
      );
      const [topProducts] = await pool.query(
        `SELECT oi.product_id, MAX(oi.product_name_snapshot) AS name, MAX(p.unit_type) AS unit_type,
                SUM(oi.quantity) AS quantity, SUM(oi.subtotal) AS revenue, COUNT(DISTINCT o.id) AS orders
         FROM order_items oi INNER JOIN orders o ON o.id = oi.order_id
         LEFT JOIN products p ON p.id = oi.product_id
         WHERE o.store_id = ? AND ${VALID} AND ${inRange}
         GROUP BY oi.product_id ORDER BY revenue DESC LIMIT 10`,
        [sid, days],
      );
      const [topCustomers] = await pool.query(
        `SELECT o.customer_phone AS phone, MAX(o.customer_name) AS name, COUNT(*) AS orders,
                SUM(o.total_amount) AS revenue, MAX(o.created_at) AS last_order_at
         FROM orders o WHERE o.store_id = ? AND ${VALID} AND ${inRange}
         GROUP BY o.customer_phone ORDER BY revenue DESC LIMIT 10`,
        [sid, days],
      );
      const [byPayment] = await pool.query(
        `SELECT o.payment_method AS method, COUNT(*) AS orders, SUM(o.total_amount) AS revenue
         FROM orders o WHERE o.store_id = ? AND ${VALID} AND ${inRange}
         GROUP BY o.payment_method ORDER BY revenue DESC`,
        [sid, days],
      );
      const [byDelivery] = await pool.query(
        `SELECT IF(o.delivery_method = 'pickup', 'pickup', 'delivery') AS type, COUNT(*) AS orders, SUM(o.total_amount) AS revenue
         FROM orders o WHERE o.store_id = ? AND ${VALID} AND ${inRange}
         GROUP BY type`,
        [sid, days],
      );
      const [[{ cancelled }]] = await pool.query(
        `SELECT COUNT(*) AS cancelled FROM orders o WHERE o.store_id = ? AND o.status = 'cancelled' AND ${inRange}`,
        [sid, days],
      );
      const [[{ returning }]] = await pool.query(
        `SELECT COUNT(*) AS returning FROM (
           SELECT o.customer_phone FROM orders o
           WHERE o.store_id = ? AND ${VALID} AND ${inRange}
           GROUP BY o.customer_phone HAVING COUNT(*) > 1) t`,
        [sid, days],
      );

      const n = (v) => Number(v || 0);
      res.json({
        success: true,
        data: {
          days,
          totals: {
            revenue: n(cur.revenue), orders: n(cur.orders), avg_ticket: n(cur.avg_ticket),
            customers: n(cur.customers), returning_customers: n(returning), cancelled: n(cancelled),
            prev_revenue: n(prev.revenue), prev_orders: n(prev.orders),
          },
          series: series.map((r) => ({ day: r.day, revenue: n(r.revenue), orders: n(r.orders) })),
          top_products: topProducts.map((r) => ({ ...r, quantity: n(r.quantity), revenue: n(r.revenue), orders: n(r.orders) })),
          top_customers: topCustomers.map((r) => ({ ...r, orders: n(r.orders), revenue: n(r.revenue) })),
          by_payment: byPayment.map((r) => ({ ...r, orders: n(r.orders), revenue: n(r.revenue) })),
          by_delivery: byDelivery.map((r) => ({ ...r, orders: n(r.orders), revenue: n(r.revenue) })),
        },
      });
    } catch (error) {
      next(error);
    }
  },

  exportOrders: async (req, res, next) => {
    try {
      const days = rangeDays(req);
      const [rows] = await pool.query(
        `SELECT o.order_number, DATE_FORMAT(${LOCAL}, '%d/%m/%Y %H:%i') AS fecha, o.status, o.customer_name,
                o.customer_phone, o.customer_email, o.payment_method,
                IF(o.delivery_method = 'pickup', 'Retiro', 'Envío') AS entrega, o.delivery_address,
                o.subtotal, o.discount_amount, o.coupon_code, o.shipping_cost, o.total_amount,
                (SELECT GROUP_CONCAT(CONCAT(TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM oi.quantity)), ' x ', oi.product_name_snapshot, ' (', oi.variant_label_snapshot, ')') SEPARATOR ' | ')
                 FROM order_items oi WHERE oi.order_id = o.id) AS productos
         FROM orders o
         WHERE o.store_id = ? AND DATE(${LOCAL}) > ${TODAY} - INTERVAL ? DAY
         ORDER BY o.created_at DESC`,
        [req.storeId, days],
      );
      const STATUS = { pending: "Nuevo", paid: "Pagado", preparing: "Preparando", completed: "Entregado", cancelled: "Cancelado" };
      const PAY = { mercadopago: "Mercado Pago", transfer: "Transferencia", cash_pickup: "Efectivo", card: "Tarjeta", whatsapp: "A coordinar" };
      const num = (v) => String(Number(v || 0)).replace(".", ",");
      const csv = toCsv([
        ["Pedido", "Fecha", "Estado", "Cliente", "Teléfono", "Email", "Pago", "Entrega", "Dirección", "Productos", "Subtotal", "Descuento", "Cupón", "Envío", "Total"],
        ...rows.map((r) => [
          r.order_number, r.fecha, STATUS[r.status] || r.status, r.customer_name, r.customer_phone, r.customer_email || "",
          PAY[r.payment_method] || r.payment_method, r.entrega, r.delivery_address || "", r.productos || "",
          num(r.subtotal), num(r.discount_amount), r.coupon_code || "", num(r.shipping_cost), num(r.total_amount),
        ]),
      ]);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="pedidos-ultimos-${days}-dias.csv"`);
      res.send(csv);
    } catch (error) {
      next(error);
    }
  },
};

module.exports = ReportsController;
