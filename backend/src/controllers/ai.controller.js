const multer = require("multer");
const pool = require("../config/db.js");
const AiService = require("../services/ai.service.js");
const { looksLikeImage } = require("../config/cloudinary.js");
const { rateLimit } = require("../utils/http.js");

const DAY = 24 * 60 * 60 * 1000;
// Tope diario por comercio para controlar el costo de la API
const describeLimit = rateLimit({ windowMs: DAY, max: 50, keyFn: (req) => `ai-desc:${req.storeId}`, message: "Llegaste al máximo de 50 descripciones con IA por día." });
const catalogLimit = rateLimit({ windowMs: DAY, max: 10, keyFn: (req) => `ai-cat:${req.storeId}`, message: "Llegaste al máximo de 10 fotos de listas por día." });

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) =>
    /^image\/(jpeg|png|webp)$/.test(file.mimetype)
      ? cb(null, true)
      : cb(Object.assign(new Error("Formato no permitido"), { code: "BAD_FORMAT" })),
});

const requireAi = (req, res, next) =>
  AiService.enabled()
    ? next()
    : res.status(503).json({ success: false, message: "La IA no está activada en este servidor" });

const AiController = {
  middlewares: { describeLimit, catalogLimit, imageUpload, requireAi },

  status: (req, res) => res.json({ success: true, data: { enabled: AiService.enabled() } }),

  describe: async (req, res, next) => {
    try {
      const name = String(req.body?.name || "").trim();
      if (name.length < 2) return res.status(400).json({ success: false, message: "Primero escribí el nombre del producto" });
      const imageUrl = typeof req.body?.image_url === "string" && /^https:\/\//.test(req.body.image_url) ? req.body.image_url : null;
      const [[store]] = await pool.query("SELECT name FROM stores WHERE id = ?", [req.storeId]);
      let category = null;
      if (req.body?.category_id) {
        const [[c]] = await pool.query("SELECT name FROM categories WHERE id = ? AND store_id = ?", [Number(req.body.category_id), req.storeId]);
        category = c?.name || null;
      }
      const description = await AiService.describeProduct({
        storeName: store?.name || "",
        name: name.slice(0, 180),
        category,
        unitType: req.body?.unit_type,
        notes: req.body?.notes ? String(req.body.notes).slice(0, 500) : null,
        imageUrl,
      });
      res.json({ success: true, data: { description } });
    } catch (error) {
      next(error);
    }
  },

  catalogFromImage: async (req, res, next) => {
    try {
      if (!req.file || !looksLikeImage(req.file.buffer)) {
        return res.status(400).json({ success: false, message: "Subí una foto en jpg, png o webp" });
      }
      const [cats] = await pool.query("SELECT name FROM categories WHERE store_id = ? AND is_active = 1", [req.storeId]);
      const result = await AiService.catalogFromImage({
        base64: req.file.buffer.toString("base64"),
        mediaType: req.file.mimetype,
        categories: cats.map((c) => c.name),
      });
      if (result.count === 0) {
        return res.status(422).json({
          success: false,
          message: "No pudimos leer productos con precio en esa foto. Probá con una foto más nítida y de frente.",
          data: result,
        });
      }
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },
};

module.exports = AiController;
