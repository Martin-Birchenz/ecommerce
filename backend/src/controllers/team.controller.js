const bcrypt = require("bcryptjs");
const pool = require("../config/db.js");
const { forgetUser } = require("../middlewares/auth.middleware.js");

const ROLES = ["store_admin", "staff"];
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

/** Equipo del comercio: solo el dueño (store_admin) lo administra. */
const TeamController = {
  list: async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        `SELECT id, name, email, role, is_active, created_at, last_login_at
         FROM users WHERE store_id = ? ORDER BY role = 'store_admin' DESC, name`,
        [req.storeId],
      );
      res.json({ success: true, data: rows.map((u) => ({ ...u, is_me: u.id === req.user.userId })) });
    } catch (error) {
      next(error);
    }
  },

  create: async (req, res, next) => {
    try {
      const name = String(req.body?.name || "").trim();
      const email = String(req.body?.email || "").trim().toLowerCase();
      const password = String(req.body?.password || "");
      const role = ROLES.includes(req.body?.role) ? req.body.role : "staff";
      if (name.length < 2 || name.length > 100) return res.status(400).json({ success: false, message: "Ingresá el nombre" });
      if (!emailOk(email)) return res.status(400).json({ success: false, message: "Email inválido" });
      if (password.length < 10) return res.status(400).json({ success: false, message: "La contraseña inicial debe tener al menos 10 caracteres" });

      const hash = await bcrypt.hash(password, 10);
      try {
        const [r] = await pool.query(
          "INSERT INTO users (store_id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)",
          [req.storeId, name, email, hash, role],
        );
        res.status(201).json({ success: true, data: { id: r.insertId } });
      } catch (e) {
        if (e.code === "ER_DUP_ENTRY") {
          return res.status(409).json({ success: false, message: "Ese email ya tiene una cuenta" });
        }
        throw e;
      }
    } catch (error) {
      next(error);
    }
  },

  update: async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (id === req.user.userId && (req.body?.is_active === false || (req.body?.role && req.body.role !== "store_admin"))) {
        return res.status(400).json({ success: false, message: "No podés desactivarte ni quitarte el rol de dueño" });
      }
      const fields = [];
      const params = [];
      if (typeof req.body?.is_active === "boolean") {
        fields.push("is_active = ?");
        params.push(req.body.is_active ? 1 : 0);
      }
      if (req.body?.role !== undefined) {
        if (!ROLES.includes(req.body.role)) return res.status(400).json({ success: false, message: "Rol inválido" });
        fields.push("role = ?");
        params.push(req.body.role);
      }
      if (req.body?.password !== undefined) {
        if (String(req.body.password).length < 10) {
          return res.status(400).json({ success: false, message: "La contraseña debe tener al menos 10 caracteres" });
        }
        fields.push("password_hash = ?", "password_changed_at = UTC_TIMESTAMP()");
        params.push(await bcrypt.hash(String(req.body.password), 10));
      }
      if (fields.length === 0) return res.status(400).json({ success: false, message: "Nada para actualizar" });

      const [r] = await pool.query(
        `UPDATE users SET ${fields.join(", ")} WHERE id = ? AND store_id = ? AND role IN ('store_admin','staff')`,
        [...params, id, req.storeId],
      );
      if (r.affectedRows === 0) return res.status(404).json({ success: false, message: "Usuario no encontrado" });
      forgetUser(id);
      console.info(`[AUDIT] usuario ${req.user.userId} modificó al usuario ${id} de la tienda ${req.storeId}: ${Object.keys(req.body || {}).filter((k) => k !== "password").concat(req.body?.password ? ["password"] : []).join(", ")}`);
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  },
};

module.exports = TeamController;
