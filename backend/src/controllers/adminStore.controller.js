const pool = require("../config/db.js");
const {
  toAdminSettings,
  fromAdminPayload,
} = require("../utils/settings.mapper.js");

const slugify = (text) =>
  text
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");

const AdminStoreController = {
  getSettings: async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        `SELECT s.id, s.name, s.slug, s.whatsapp_number, s.address, s.email, st.*
         FROM stores s
         INNER JOIN store_settings st ON s.id = st.store_id
         WHERE s.id = ? LIMIT 1`,
        [req.storeId],
      );
      if (rows.length === 0) {
        return res
          .status(404)
          .json({ success: false, message: "Tienda no encontrada" });
      }
      res.status(200).json({ success: true, data: toAdminSettings(rows[0]) });
    } catch (error) {
      next(error);
    }
  },

  updateSettings: async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const { settings, store } = fromAdminPayload(req.body);

      await connection.beginTransaction();

      const settingCols = Object.keys(settings);
      if (settingCols.length > 0) {
        await connection.query(
          `UPDATE store_settings SET ${settingCols.map((c) => `\`${c}\` = ?`).join(", ")}
           WHERE store_id = ?`,
          [...settingCols.map((c) => settings[c]), req.storeId],
        );
      }

      const storeCols = Object.keys(store);
      if (storeCols.length > 0) {
        await connection.query(
          `UPDATE stores SET ${storeCols.map((c) => `\`${c}\` = ?`).join(", ")}
           WHERE id = ?`,
          [...storeCols.map((c) => store[c]), req.storeId],
        );
      }

      await connection.commit();
      res.status(200).json({
        success: true,
        message: "Configuración de tienda actualizada correctamente",
      });
    } catch (error) {
      await connection.rollback();
      next(error);
    } finally {
      connection.release();
    }
  },

  getCategories: async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        "SELECT * FROM categories WHERE store_id = ? ORDER BY sort_order ASC, name ASC",
        [req.storeId],
      );
      res.status(200).json({ success: true, data: rows });
    } catch (error) {
      next(error);
    }
  },

  createCategory: async (req, res, next) => {
    try {
      const { name } = req.body;
      if (!name || name.trim().length < 2) {
        return res
          .status(400)
          .json({ success: false, message: "Nombre de categoría inválido" });
      }
      const slug = `${slugify(name)}-${Date.now().toString().slice(-3)}`;
      const [result] = await pool.query(
        "INSERT INTO categories (store_id, name, slug) VALUES (?, ?, ?)",
        [req.storeId, name.trim(), slug],
      );
      res.status(201).json({
        success: true,
        data: { id: result.insertId, name: name.trim(), slug },
      });
    } catch (error) {
      next(error);
    }
  },

  getSubcategories: async (req, res, next) => {
    try {
      const { category_id } = req.query;
      let query = "SELECT * FROM subcategories WHERE store_id = ?";
      const params = [req.storeId];

      if (category_id) {
        query += " AND category_id = ?";
        params.push(Number(category_id));
      }
      query += " ORDER BY name ASC";

      const [rows] = await pool.query(query, params);
      res.status(200).json({ success: true, data: rows });
    } catch (error) {
      next(error);
    }
  },

  createSubcategory: async (req, res, next) => {
    try {
      const { category_id, name } = req.body;
      if (!category_id || !name || name.trim().length < 2) {
        return res.status(400).json({
          success: false,
          message: "Categoría y nombre son obligatorios",
        });
      }
      const slug = `${slugify(name)}-${Date.now().toString().slice(-3)}`;
      const [result] = await pool.query(
        "INSERT INTO subcategories (store_id, category_id, name, slug) VALUES (?, ?, ?, ?)",
        [req.storeId, Number(category_id), name.trim(), slug],
      );
      res.status(201).json({
        success: true,
        data: {
          id: result.insertId,
          category_id: Number(category_id),
          name: name.trim(),
          slug,
        },
      });
    } catch (error) {
      next(error);
    }
  },

  getDashboardStats: async (req, res, next) => {
    try {
      const storeId = req.storeId;
      // La base guarda UTC; el comercio vive en hora argentina (UTC-3, sin horario de verano).
      const LOCAL = "CONVERT_TZ(created_at, '+00:00', '-03:00')";
      const TODAY = "DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '-03:00'))";
      const VALID = "status <> 'cancelled'";

      const [[orders]] = await pool.query(
        `SELECT
          COUNT(*) AS total_orders,
          COALESCE(SUM(CASE WHEN status IN ('paid','preparing','completed') THEN total_amount ELSE 0 END), 0) AS confirmed_revenue,
          COALESCE(SUM(status = 'pending'), 0) AS pending_orders,
          COALESCE(SUM(status IN ('pending','paid','preparing')), 0) AS to_prepare,
          COALESCE(SUM(DATE(${LOCAL}) = ${TODAY} AND ${VALID}), 0) AS today_orders,
          COALESCE(SUM(CASE WHEN DATE(${LOCAL}) = ${TODAY} AND ${VALID} THEN total_amount ELSE 0 END), 0) AS today_revenue,
          COALESCE(SUM(CASE WHEN DATE(${LOCAL}) = ${TODAY} - INTERVAL 7 DAY AND ${VALID} THEN total_amount ELSE 0 END), 0) AS same_day_last_week_revenue,
          COALESCE(AVG(CASE WHEN DATE(${LOCAL}) > ${TODAY} - INTERVAL 7 DAY AND ${VALID} THEN total_amount END), 0) AS avg_ticket_7d
         FROM orders
         WHERE store_id = ?`,
        [storeId],
      );

      const [dailyRows] = await pool.query(
        `SELECT DATE_FORMAT(DATE(${LOCAL}), '%Y-%m-%d') AS day, SUM(total_amount) AS revenue, COUNT(*) AS orders
         FROM orders
         WHERE store_id = ? AND ${VALID} AND DATE(${LOCAL}) > ${TODAY} - INTERVAL 14 DAY
         GROUP BY day`,
        [storeId],
      );
      const [[{ today }]] = await pool.query(
        `SELECT DATE_FORMAT(${TODAY}, '%Y-%m-%d') AS today`,
      );
      const byDay = new Map(dailyRows.map((r) => [r.day, r]));
      const daily = [];
      for (let i = 13; i >= 0; i -= 1) {
        const d = new Date(`${today}T12:00:00Z`);
        d.setUTCDate(d.getUTCDate() - i);
        const key = d.toISOString().slice(0, 10);
        const row = byDay.get(key);
        daily.push({
          day: key,
          revenue: row ? Number(row.revenue) : 0,
          orders: row ? Number(row.orders) : 0,
        });
      }

      const [toPrepare] = await pool.query(
        `SELECT id, order_number, customer_name, status, payment_method, total_amount,
                CASE WHEN delivery_method = 'pickup' THEN 'pickup' ELSE 'delivery' END AS delivery_type,
                shipping_carrier, created_at
         FROM orders
         WHERE store_id = ? AND status IN ('pending','paid','preparing')
         ORDER BY created_at ASC
         LIMIT 6`,
        [storeId],
      );

      const [[products]] = await pool.query(
        `SELECT COUNT(*) AS total_products, COALESCE(SUM(is_active = 1), 0) AS active_products
         FROM products WHERE store_id = ?`,
        [storeId],
      );

      const [lowStockItems] = await pool.query(
        `SELECT pv.id AS variant_id, p.id AS product_id, p.name AS product_name, pv.attribute_value,
                pv.stock, pv.min_stock_alert, p.unit_type
         FROM product_variants pv
         INNER JOIN products p ON pv.product_id = p.id
         WHERE pv.store_id = ? AND p.is_active = 1 AND pv.is_active = 1 AND pv.stock <= pv.min_stock_alert
         ORDER BY pv.stock ASC
         LIMIT 8`,
        [storeId],
      );

      const [[setup]] = await pool.query(
        `SELECT st.logo_url, st.transfer_enabled, st.mp_enabled, st.mp_access_token IS NOT NULL AND st.mp_access_token <> '' AS has_mp,
                st.cash_pickup_enabled, s.plan_status,
                DATE_FORMAT(s.paid_until, '%Y-%m-%d') AS paid_until,
                DATEDIFF(s.paid_until, ${TODAY}) AS days_left
         FROM store_settings st INNER JOIN stores s ON s.id = st.store_id
         WHERE st.store_id = ?`,
        [storeId],
      );

      const checklist = [
        { key: "products", label: "Cargá tu primer producto", done: Number(products.active_products) > 0, to: "/admin/products" },
        { key: "logo", label: "Subí el logo de tu comercio", done: Boolean(setup?.logo_url), to: "/admin/design" },
        { key: "payments", label: "Activá al menos un medio de pago", done: Boolean(setup?.transfer_enabled || setup?.cash_pickup_enabled || (setup?.mp_enabled && setup?.has_mp)), to: "/admin/design" },
        { key: "mercadopago", label: "Conectá Mercado Pago para cobrar con tarjeta", done: Boolean(setup?.mp_enabled && setup?.has_mp), to: "/admin/design" },
        { key: "first_order", label: "Recibí tu primer pedido", done: Number(orders.total_orders) > 0, to: "/admin/orders" },
      ];

      res.status(200).json({
        success: true,
        data: {
          orders: Object.fromEntries(
            Object.entries(orders).map(([k, v]) => [k, Number(v)]),
          ),
          products: { total_products: Number(products.total_products), active_products: Number(products.active_products) },
          daily,
          toPrepare,
          lowStockItems,
          checklist,
          plan_status: setup?.plan_status || null,
          plan: {
            status: setup?.plan_status || null,
            paid_until: setup?.paid_until || null,
            days_left: setup?.days_left ?? null,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  },

  updateCategory: async (req, res, next) => {
    try {
      const { name, sort_order, is_active } = req.body;
      await pool.query(
        `UPDATE categories SET
          name = COALESCE(?, name),
          sort_order = COALESCE(?, sort_order),
          is_active = COALESCE(?, is_active)
         WHERE id = ? AND store_id = ?`,
        [
          name ?? null,
          sort_order ?? null,
          is_active ?? null,
          Number(req.params.id),
          req.storeId,
        ],
      );
      res.status(200).json({ success: true });
    } catch (error) {
      next(error);
    }
  },

  deleteCategory: async (req, res, next) => {
    try {
      await pool.query("DELETE FROM categories WHERE id = ? AND store_id = ?", [
        Number(req.params.id),
        req.storeId,
      ]);
      res.status(200).json({ success: true });
    } catch (error) {
      if (error.code === "ER_ROW_IS_REFERENCED_2") {
        return res.status(400).json({
          success: false,
          message:
            "No podés eliminar esta categoría porque tiene productos asociados. Ocultala o reasigná sus productos.",
        });
      }
      next(error);
    }
  },

  deleteSubcategory: async (req, res, next) => {
    try {
      await pool.query(
        "DELETE FROM subcategories WHERE id = ? AND store_id = ?",
        [Number(req.params.id), req.storeId],
      );
      res.status(200).json({ success: true });
    } catch (error) {
      next(error);
    }
  },
};

module.exports = AdminStoreController;
