const jwt = require("jsonwebtoken");
const pool = require("../config/db.js");

/**
 * Además de validar la firma del token, se verifica contra la base que el usuario
 * siga activo, que su rol y su tienda coincidan, y que el token sea posterior al
 * último cambio de contraseña. Así, desactivar a alguien o cambiar la clave corta
 * las sesiones abiertas (con una demora máxima de CACHE_MS).
 */
const CACHE_MS = 15 * 1000;
const cache = new Map();

const loadUser = async (userId) => {
  const hit = cache.get(userId);
  if (hit && hit.expires > Date.now()) return hit.user;
  const [[user]] = await pool.query(
    `SELECT id, store_id, role, is_active,
            UNIX_TIMESTAMP(password_changed_at) AS pwd_changed
     FROM users WHERE id = ? LIMIT 1`,
    [userId],
  );
  cache.set(userId, { user: user || null, expires: Date.now() + CACHE_MS });
  if (cache.size > 5000) cache.delete(cache.keys().next().value);
  return user || null;
};

/** Para llamar después de desactivar o cambiar la contraseña de alguien. */
const forgetUser = (userId) => cache.delete(Number(userId));

const unauthorized = (res, message = "Tu sesión ya no es válida. Ingresá de nuevo.") =>
  res.status(401).json({ success: false, message });

const verifyToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return unauthorized(res, "Token de autenticación requerido");
  }

  let decoded;
  try {
    decoded = jwt.verify(authHeader.split(" ")[1], process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });
  } catch {
    return unauthorized(res, "Token inválido o expirado");
  }

  try {
    const user = await loadUser(Number(decoded.userId));
    if (!user || !user.is_active) return unauthorized(res);
    if (user.pwd_changed && decoded.iat && decoded.iat < Number(user.pwd_changed)) {
      return unauthorized(res);
    }

    if (decoded.impersonatedBy) {
      // Token de soporte: lo emite un superadmin para entrar a una tienda
      if (user.role !== "superadmin" || Number(decoded.impersonatedBy) !== user.id) {
        return unauthorized(res);
      }
    } else if (user.role !== decoded.role || (user.store_id ?? null) !== (decoded.storeId ?? null)) {
      return unauthorized(res);
    }
  } catch (error) {
    return next(error);
  }

  req.user = {
    userId: decoded.userId,
    storeId: decoded.storeId, // null si es superadmin
    role: decoded.role,
    impersonatedBy: decoded.impersonatedBy || null,
  };
  if (decoded.storeId) req.storeId = decoded.storeId;
  return next();
};

const requireRole = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "No tenés permisos suficientes para realizar esta acción",
      });
    }
    next();
  };
};

module.exports = { verifyToken, requireRole, forgetUser };
