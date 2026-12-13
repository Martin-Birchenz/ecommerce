/** Utilidades HTTP compartidas: errores tipados, escape HTML y límite de intentos. */

const httpError = (statusCode, message) =>
  Object.assign(new Error(message), { statusCode });

const HTML_ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
/** Escapa texto para insertarlo en HTML. Todo dato de un cliente pasa por acá. */
const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);

/**
 * Límite de intentos en memoria por ventana deslizante.
 * Suficiente para una sola instancia (Render free/starter). Si se escala a varias
 * instancias, reemplazar el Map por Redis manteniendo la misma interfaz.
 */
const rateLimit = ({ windowMs, max, keyFn, message }) => {
  const hits = new Map();

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  }, windowMs);
  sweep.unref();

  return (req, res, next) => {
    const key = keyFn ? keyFn(req) : req.ip;
    const now = Date.now();
    const entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    entry.count += 1;
    if (entry.count > max) {
      res.setHeader("Retry-After", Math.ceil((entry.resetAt - now) / 1000));
      return res.status(429).json({
        success: false,
        message: message || "Demasiados intentos. Probá de nuevo en unos minutos.",
      });
    }
    return next();
  };
};

module.exports = { httpError, escapeHtml, rateLimit };
