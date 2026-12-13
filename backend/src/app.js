const express = require("express");
const cors = require("cors");
const ShareController = require("./controllers/share.controller.js");
const pool = require("./config/db.js");
require("dotenv").config();

const publicRoutes = require("./routes/public.routes.js");
const authRoutes = require("./routes/auth.routes.js");
const superadminRoutes = require("./routes/superadmin.routes.js");
const adminRoutes = require("./routes/admin.routes.js");
const OrderController = require("./controllers/order.controller.js");

const app = express();

// Render / Vercel ponen un proxy delante: necesario para que req.ip sea la IP real
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  next();
});

// CORS configurado sin barras finales
const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:3000",
  process.env.FRONTEND_URL,
]
  .concat((process.env.ALLOWED_ORIGINS || "").split(","))
  .filter(Boolean)
  .map((url) => url.trim().replace(/\/$/, ""))
  .filter(Boolean);

// Antes se aceptaba cualquier *.vercel.app (también sitios de terceros).
// Ahora solo las vistas previas del MISMO proyecto que FRONTEND_URL:
// https://mi-proyecto.vercel.app  →  https://mi-proyecto-<lo-que-sea>.vercel.app
const previewPatterns = allowedOrigins
  .map((o) => /^https:\/\/([a-z0-9-]+)\.vercel\.app$/i.exec(o))
  .filter(Boolean)
  .map(([, project]) => new RegExp(`^https:\\/\\/${project}-[a-z0-9-]+\\.vercel\\.app$`, "i"));

// Dominios propios de las tiendas: se leen de la base y se refrescan cada minuto
let storeDomains = new Set();
const refreshStoreDomains = () =>
  pool
    .query("SELECT custom_domain FROM stores WHERE custom_domain IS NOT NULL AND is_active = 1")
    .then(([rows]) => {
      storeDomains = new Set(rows.map((r) => r.custom_domain.toLowerCase()));
    })
    .catch(() => {});
const isStoreDomain = (origin) => {
  const m = /^https:\/\/(?:www\.)?([a-z0-9.-]+)$/i.exec(origin);
  return Boolean(m && storeDomains.has(m[1].toLowerCase()));
};
app.locals.refreshStoreDomains = refreshStoreDomains;

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);

      const isAllowed =
        allowedOrigins.includes(origin) ||
        previewPatterns.some((re) => re.test(origin)) ||
        isStoreDomain(origin);

      if (isAllowed) {
        return callback(null, true);
      }

      return callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-store-slug"],
  }),
);

app.use(express.json({ limit: "5mb" }));

// Health check para Render / monitoreo
app.get("/api/health", (req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

// Rutas públicas multi-tenant (/api/public/:slug/...)
app.get("/api/domains/resolve", ShareController.resolveDomain);
app.use("/api/public/:slug", publicRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/superadmin", superadminRoutes);
app.use("/api/admin", adminRoutes);
app.post(
  "/api/webhooks/mercadopago/:storeId",
  OrderController.mercadoPagoWebhook,
);

app.use("/api", (req, res) => {
  res.status(404).json({ success: false, message: "Recurso no encontrado" });
});

// Manejador global de errores
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.name === "MulterError" || /allowed|format/i.test(err.message || "")) {
    return res.status(400).json({
      success: false,
      message:
        err.code === "LIMIT_FILE_SIZE"
          ? "La imagen supera los 5 MB"
          : "Formato de imagen no admitido (jpg, png o webp)",
    });
  }

  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ success: false, message: "JSON inválido" });
  }

  const status = err.statusCode || 500;
  if (status >= 500) console.error("[ERROR]:", err);

  if (err.code === "ER_DUP_ENTRY") {
    return res.status(409).json({
      success: false,
      message: "Ya existe un registro con ese identificador único (slug/email)",
    });
  }

  // Los errores 500 no exponen detalles internos (SQL, rutas, stack) al cliente.
  return res.status(status).json({
    success: false,
    message:
      status >= 500
        ? "Ocurrió un error interno. Si persiste, contactá a soporte."
        : err.message,
  });
});

module.exports = app;
