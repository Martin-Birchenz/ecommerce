const pool = require("../config/db.js");
const { escapeHtml: e } = require("../utils/http.js");

const money = (n) => `$ ${Number(n || 0).toLocaleString("es-AR", { maximumFractionDigits: 2 })}`;
const UNIT = { unidad: "unidad", kg: "kg", "100g": "100 g", litro: "litro", metro: "metro", paquete: "paquete" };

/**
 * Vista previa para WhatsApp, Facebook, Telegram, etc. Vercel desvía a esta ruta
 * solo a esos robots (por user-agent); las personas ven la tienda normal.
 */
const ShareController = {
  storePreview: async (req, res, next) => {
    try {
      const store = req.store;
      const [[st]] = await pool.query(
        `SELECT logo_url, banner_desktop_url, hero_title, hero_subtitle FROM store_settings WHERE store_id = ?`,
        [store.id],
      );
      const frontend = (process.env.FRONTEND_URL || "").replace(/\/$/, "");
      let title = st?.hero_title || store.name;
      let description = st?.hero_subtitle || `Hacé tu pedido online en ${store.name}.`;
      let image = st?.banner_desktop_url || st?.logo_url || null;
      let url = `${frontend}/t/${store.slug}`;

      const productSlug = typeof req.query.producto === "string" ? req.query.producto.slice(0, 200) : null;
      if (productSlug) {
        const [[p]] = await pool.query(
          `SELECT p.id, p.name, p.slug, p.description, p.base_price, p.unit_type,
                  (SELECT image_url FROM product_images i WHERE i.product_id = p.id ORDER BY is_primary DESC, sort_order LIMIT 1) AS image_url,
                  (SELECT MIN(COALESCE(v.price_override, p.base_price)) FROM product_variants v WHERE v.product_id = p.id AND v.is_active = 1) AS min_price
           FROM products p WHERE p.store_id = ? AND p.slug = ? AND p.is_active = 1 LIMIT 1`,
          [store.id, productSlug],
        );
        if (p) {
          title = `${p.name} · ${money(p.min_price ?? p.base_price)} por ${UNIT[p.unit_type] || "unidad"}`;
          description = (p.description || `Pedilo online en ${store.name}.`).slice(0, 200);
          image = p.image_url || image;
          url = `${frontend}/t/${store.slug}?producto=${encodeURIComponent(p.slug)}`;
        }
      }

      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Cache-Control", "public, max-age=300");
      res.send(`<!doctype html><html lang="es"><head><meta charset="utf-8">
<title>${e(title)}</title>
<meta name="description" content="${e(description)}">
<meta property="og:type" content="${productSlug ? "product" : "website"}">
<meta property="og:site_name" content="${e(store.name)}">
<meta property="og:title" content="${e(title)}">
<meta property="og:description" content="${e(description)}">
<meta property="og:url" content="${e(url)}">
${image ? `<meta property="og:image" content="${e(image)}">\n<meta name="twitter:card" content="summary_large_image">` : '<meta name="twitter:card" content="summary">'}
<link rel="canonical" href="${e(url)}">
</head><body><h1>${e(title)}</h1><p>${e(description)}</p><p><a href="${e(url)}">Ver en ${e(store.name)}</a></p></body></html>`);
    } catch (error) {
      next(error);
    }
  },

  // Dominio propio → tienda (lo usa el frontend al abrirse desde un dominio que no es el de la plataforma)
  resolveDomain: async (req, res, next) => {
    try {
      const host = String(req.query.host || "").toLowerCase().replace(/^www\./, "").replace(/:\d+$/, "");
      if (!/^[a-z0-9.-]{3,150}$/.test(host)) return res.status(404).json({ success: false });
      const [[s]] = await pool.query(
        "SELECT slug FROM stores WHERE custom_domain = ? AND is_active = 1 AND plan_status <> 'suspended' LIMIT 1",
        [host],
      );
      if (!s) return res.status(404).json({ success: false, message: "Dominio no asociado a ninguna tienda" });
      res.setHeader("Cache-Control", "public, max-age=300");
      res.json({ success: true, data: { slug: s.slug } });
    } catch (error) {
      next(error);
    }
  },
};

module.exports = ShareController;
