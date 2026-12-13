const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const pool = require("../config/db.js");

// Hash de una cadena aleatoria, solo para igualar tiempos de respuesta.
const DUMMY_HASH = bcrypt.hashSync(require("crypto").randomBytes(16).toString("hex"), 10);

const { forgetUser } = require("../middlewares/auth.middleware.js");

const AuthController = {
  // Cambiar la propia contraseña. Cierra las demás sesiones y devuelve un token nuevo.
  changePassword: async (req, res, next) => {
    try {
      const current = String(req.body?.current_password || "");
      const next_ = String(req.body?.new_password || "");
      if (next_.length < 10) {
        return res.status(400).json({ success: false, message: "La nueva contraseña debe tener al menos 10 caracteres" });
      }
      const [[user]] = await pool.query("SELECT id, store_id, role, password_hash FROM users WHERE id = ?", [req.user.userId]);
      if (!user || !(await bcrypt.compare(current, user.password_hash))) {
        return res.status(400).json({ success: false, message: "La contraseña actual no es correcta" });
      }
      await pool.query(
        "UPDATE users SET password_hash = ?, password_changed_at = UTC_TIMESTAMP() WHERE id = ?",
        [await bcrypt.hash(next_, 10), user.id],
      );
      forgetUser(user.id);
      // Un segundo de margen: el token nuevo tiene que ser posterior al cambio
      await new Promise((r) => setTimeout(r, 1100));
      const token = jwt.sign({ userId: user.id, storeId: user.store_id, role: user.role }, process.env.JWT_SECRET, { expiresIn: "7d" });
      res.json({ success: true, data: { token } });
    } catch (error) {
      next(error);
    }
  },

  login: async (req, res, next) => {
    try {
      const { email, password } = req.body;

      const [rows] = await pool.query(
        `SELECT u.id, u.store_id, u.name, u.email, u.password_hash, u.role, u.is_active,
                s.slug AS store_slug, s.name AS store_name
         FROM users u
         LEFT JOIN stores s ON u.store_id = s.id
         WHERE u.email = ? LIMIT 1`,
        [email],
      );

      // Misma respuesta y mismo costo de bcrypt exista o no el usuario,
      // para no revelar qué emails están registrados.
      const user = rows[0];
      const isValidPassword = await bcrypt.compare(
        password,
        user ? user.password_hash : DUMMY_HASH,
      );

      if (!user || !isValidPassword) {
        return res.status(401).json({
          success: false,
          message: "Credenciales incorrectas",
        });
      }

      if (!user.is_active) {
        return res.status(403).json({
          success: false,
          message: "Usuario deshabilitado",
        });
      }

      await pool.query("UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?", [user.id]);

      const token = jwt.sign(
        {
          userId: user.id,
          storeId: user.store_id,
          role: user.role,
        },
        process.env.JWT_SECRET,
        { expiresIn: "7d" },
      );

      return res.status(200).json({
        success: true,
        data: {
          token,
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            storeId: user.store_id,
            storeSlug: user.store_slug,
            storeName: user.store_name,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  },
};

module.exports = AuthController;
