const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const pool = require("../config/db.js");

// Hash de una cadena aleatoria, solo para igualar tiempos de respuesta.
const DUMMY_HASH = bcrypt.hashSync(require("crypto").randomBytes(16).toString("hex"), 10);

const AuthController = {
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
