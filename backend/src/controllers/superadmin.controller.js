const bcrypt = require("bcryptjs");
const pool = require("../config/db.js");
const jwt = require("jsonwebtoken");

// Fecha de hoy en Argentina (UTC-3), para vencimientos de abonos
const AR_TODAY = "DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '-03:00'))";

const SuperAdminController = {
  listStores: async (req, res, next) => {
    try {
      const [stores] = await pool.query(
        `SELECT s.id, s.name, s.slug, s.whatsapp_number, s.email, s.plan_status, s.is_active,
                s.monthly_fee, DATE_FORMAT(s.paid_until, '%Y-%m-%d') AS paid_until, s.created_at, s.custom_domain,
                DATEDIFF(s.paid_until, ${AR_TODAY}) AS days_left,
                st.primary_color, st.logo_url,
                (SELECT COUNT(*) FROM products p WHERE p.store_id = s.id) AS total_products,
                (SELECT COUNT(*) FROM orders o WHERE o.store_id = s.id) AS total_orders,
                (SELECT COUNT(*) FROM orders o WHERE o.store_id = s.id
                   AND o.created_at >= UTC_TIMESTAMP() - INTERVAL 30 DAY AND o.status <> 'cancelled') AS orders_30d,
                (SELECT MAX(o.created_at) FROM orders o WHERE o.store_id = s.id) AS last_order_at
         FROM stores s
         LEFT JOIN store_settings st ON st.store_id = s.id
         ORDER BY s.created_at DESC`,
      );

      const active = stores.filter((s) => s.plan_status === "active");
      const summary = {
        active: active.length,
        demo: stores.filter((s) => s.plan_status === "demo").length,
        suspended: stores.filter((s) => s.plan_status === "suspended").length,
        monthly_revenue: active.reduce((a, s) => a + Number(s.monthly_fee || 0), 0),
        overdue: active.filter((s) => s.days_left !== null && s.days_left < 0).length,
        due_soon: active.filter((s) => s.days_left !== null && s.days_left >= 0 && s.days_left <= 7).length,
        without_date: active.filter((s) => s.paid_until === null).length,
      };

      res.status(200).json({ success: true, data: stores, summary });
    } catch (error) {
      next(error);
    }
  },

  // Registrar un pago de abono: extiende el vencimiento N meses desde hoy
  // o desde el vencimiento actual (lo que sea posterior). Reactiva si estaba suspendida.
  registerPayment: async (req, res, next) => {
    const storeId = Number(req.params.id);
    const months = Number(req.body?.months);
    const amount =
      req.body?.amount === undefined || req.body?.amount === null || req.body?.amount === ""
        ? null
        : Number(req.body.amount);
    const note = req.body?.note ? String(req.body.note).trim().slice(0, 255) : null;

    if (!Number.isInteger(months) || months < 1 || months > 24) {
      return res.status(400).json({ success: false, message: "Indicá entre 1 y 24 meses" });
    }
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) {
      return res.status(400).json({ success: false, message: "Monto inválido" });
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.query(
        `SELECT id, plan_status, DATE_FORMAT(paid_until, '%Y-%m-%d') AS paid_until,
                DATE_FORMAT(GREATEST(COALESCE(paid_until, ${AR_TODAY}), ${AR_TODAY}) + INTERVAL ? MONTH, '%Y-%m-%d') AS next_until
         FROM stores WHERE id = ? FOR UPDATE`,
        [months, storeId],
      );
      if (rows.length === 0) {
        await connection.rollback();
        return res.status(404).json({ success: false, message: "Comercio no encontrado" });
      }
      const store = rows[0];

      await connection.query(
        `UPDATE stores SET paid_until = ?,
                plan_status = IF(plan_status = 'suspended', 'active', plan_status),
                is_active = 1
         WHERE id = ?`,
        [store.next_until, storeId],
      );
      await connection.query(
        `INSERT INTO store_payments (store_id, amount, months, paid_until_before, paid_until_after, note, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [storeId, amount, months, store.paid_until, store.next_until, note, req.user.userId],
      );
      await connection.commit();
      console.info(
        `[AUDIT] superadmin ${req.user.userId} registró ${months} mes(es) para la tienda ${storeId}; vence ${store.next_until}`,
      );
      res.status(200).json({
        success: true,
        data: {
          paid_until: store.next_until,
          reactivated: store.plan_status === "suspended",
        },
      });
    } catch (error) {
      await connection.rollback();
      next(error);
    } finally {
      connection.release();
    }
  },

  updateBilling: async (req, res, next) => {
    try {
      const storeId = Number(req.params.id);
      const fields = [];
      const params = [];
      if (Object.prototype.hasOwnProperty.call(req.body || {}, "monthly_fee")) {
        const v = req.body.monthly_fee;
        const n = v === null || v === "" ? null : Number(v);
        if (n !== null && (!Number.isFinite(n) || n < 0)) {
          return res.status(400).json({ success: false, message: "Abono inválido" });
        }
        fields.push("monthly_fee = ?");
        params.push(n);
      }
      if (Object.prototype.hasOwnProperty.call(req.body || {}, "paid_until")) {
        const v = req.body.paid_until;
        if (v !== null && v !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(String(v))) {
          return res.status(400).json({ success: false, message: "Fecha inválida (AAAA-MM-DD)" });
        }
        fields.push("paid_until = ?");
        params.push(v || null);
      }
      if (fields.length === 0) {
        return res.status(400).json({ success: false, message: "Nada para actualizar" });
      }
      const [result] = await pool.query(
        `UPDATE stores SET ${fields.join(", ")} WHERE id = ?`,
        [...params, storeId],
      );
      if (result.affectedRows === 0) {
        return res.status(404).json({ success: false, message: "Comercio no encontrado" });
      }
      res.status(200).json({ success: true, message: "Abono actualizado" });
    } catch (error) {
      next(error);
    }
  },

  // Dominio propio de la tienda (ej. vinotecaelroble.com). Vacío = quitarlo.
  updateDomain: async (req, res, next) => {
    try {
      const raw = String(req.body?.custom_domain || "").trim().toLowerCase()
        .replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
      if (raw && !/^(?=.{4,150}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(raw)) {
        return res.status(400).json({ success: false, message: "Dominio inválido (ej.: mitienda.com.ar)" });
      }
      try {
        await pool.query("UPDATE stores SET custom_domain = ? WHERE id = ?", [raw || null, Number(req.params.id)]);
      } catch (e) {
        if (e.code === "ER_DUP_ENTRY") return res.status(409).json({ success: false, message: "Ese dominio ya está asignado a otra tienda" });
        throw e;
      }
      if (req.app.locals.refreshStoreDomains) await req.app.locals.refreshStoreDomains();
      res.json({ success: true, data: { custom_domain: raw || null } });
    } catch (error) {
      next(error);
    }
  },

  listPayments: async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        `SELECT id, amount, months, DATE_FORMAT(paid_until_before, '%Y-%m-%d') AS paid_until_before,
                DATE_FORMAT(paid_until_after, '%Y-%m-%d') AS paid_until_after, note, created_at
         FROM store_payments WHERE store_id = ? ORDER BY created_at DESC LIMIT 50`,
        [Number(req.params.id)],
      );
      res.status(200).json({ success: true, data: rows });
    } catch (error) {
      next(error);
    }
  },

  createStore: async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const {
        name,
        slug,
        business_category,
        whatsapp_number,
        admin_name,
        admin_email,
        admin_password,
        primary_color,
        secondary_color,
        accent_color,
        monthly_fee,
        first_due_days,
      } = req.body;

      await connection.beginTransaction();

      // 1. Insertar comercio
      const [storeResult] = await connection.query(
        `INSERT INTO stores (name, slug, business_category, whatsapp_number, plan_status, monthly_fee, paid_until)
         VALUES (?, ?, ?, ?, 'active', ?, ${AR_TODAY} + INTERVAL ? DAY)`,
        [name, slug, business_category, whatsapp_number, monthly_fee ?? null, first_due_days ?? 30],
      );
      const storeId = storeResult.insertId;

      // 2. Insertar configuración visual por defecto
      await connection.query(
        `INSERT INTO store_settings (store_id, hero_title, hero_subtitle, primary_color, secondary_color, accent_color)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          storeId,
          `Bienvenidos a ${name}`,
          "Explorá nuestro catálogo online y hacé tu pedido directo",
          primary_color,
          secondary_color,
          accent_color,
        ],
      );

      // 3. Crear usuario administrador del comercio
      const passwordHash = await bcrypt.hash(admin_password, 10);
      await connection.query(
        `INSERT INTO users (store_id, name, email, password_hash, role)
         VALUES (?, ?, ?, ?, 'store_admin')`,
        [storeId, admin_name, admin_email, passwordHash],
      );

      await connection.commit();

      return res.status(201).json({
        success: true,
        message: "Comercio creado e inicializado correctamente",
        data: { storeId, slug, publicUrl: `/t/${slug}` },
      });
    } catch (error) {
      await connection.rollback();
      next(error);
    } finally {
      connection.release();
    }
  },

  toggleStoreStatus: async (req, res, next) => {
    try {
      const storeId = Number(req.params.id);
      const { plan_status } = req.body; // 'demo' | 'active' | 'suspended'

      if (!["demo", "active", "suspended"].includes(plan_status)) {
        return res
          .status(400)
          .json({ success: false, message: "Estado de plan inválido" });
      }

      const isActive = plan_status === "suspended" ? 0 : 1;

      await pool.query(
        "UPDATE stores SET plan_status = ?, is_active = ? WHERE id = ?",
        [plan_status, isActive, storeId],
      );
      console.info(
        `[AUDIT] superadmin ${req.user.userId} cambió la tienda ${storeId} a ${plan_status}`,
      );

      res
        .status(200)
        .json({ success: true, message: "Estado del comercio actualizado" });
    } catch (error) {
      next(error);
    }
  },

  async impersonateStore(req, res, next) {
    try {
      const storeId = Number(req.params.id);
      const [rows] = await pool.query(
        "SELECT id, name, slug FROM stores WHERE id = ? LIMIT 1",
        [storeId],
      );
      const store = rows[0];

      if (!store) {
        return res.status(404).json({
          success: false,
          message: "Tienda no encontrada",
        });
      }

      // El token de impersonación usa el mismo formato que el login normal
      // (userId/storeId/role), así el middleware lo interpreta igual, y deja
      // registrado quién lo emitió.
      const tokenPayload = {
        userId: req.user.userId,
        storeId: store.id,
        role: "store_admin",
        impersonatedBy: req.user.userId,
      };
      const token = jwt.sign(tokenPayload, process.env.JWT_SECRET, {
        expiresIn: "2h",
      });
      console.info(
        `[AUDIT] superadmin ${req.user.userId} impersonó la tienda ${store.id} (${store.slug})`,
      );

      const payload = {
        role: "store_admin",
        storeId: store.id,
        storeSlug: store.slug,
        storeName: store.name,
        impersonatedBySuperAdmin: true,
      };

      return res.status(200).json({
        success: true,
        data: {
          token,
          user: payload,
        },
      });
    } catch (error) {
      next(error);
    }
  },
};

module.exports = SuperAdminController;
