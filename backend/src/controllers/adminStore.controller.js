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

      const [orderStats] = await pool.query(
        `SELECT 
          COUNT(*) AS total_orders,
          COALESCE(SUM(CASE WHEN status IN ('paid', 'preparing', 'completed') THEN total_amount ELSE 0 END), 0) AS confirmed_revenue,
          COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending_orders,
          COALESCE(SUM(CASE WHEN DATE(created_at) = CURDATE() AND status != 'cancelled' THEN 1 ELSE 0 END), 0) AS today_orders
         FROM orders
         WHERE store_id = ?`,
        [storeId],
      );

      const [productStats] = await pool.query(
        `SELECT 
          COUNT(DISTINCT p.id) AS total_products,
          COALESCE(SUM(CASE WHEN p.is_active = 1 THEN 1 ELSE 0 END), 0) AS active_products
         FROM products p
         WHERE p.store_id = ?`,
        [storeId],
      );

      const [lowStockItems] = await pool.query(
        `SELECT pv.id AS variant_id, p.name AS product_name, pv.attribute_value, pv.stock, pv.min_stock_alert
         FROM product_variants pv
         INNER JOIN products p ON pv.product_id = p.id
         WHERE pv.store_id = ? AND p.is_active = 1 AND pv.is_active = 1 AND pv.stock <= pv.min_stock_alert
         ORDER BY pv.stock ASC
         LIMIT 10`,
        [storeId],
      );

      res.status(200).json({
        success: true,
        data: {
          orders: orderStats[0],
          products: productStats[0],
          lowStockItems,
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
