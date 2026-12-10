const pool = require("../config/db.js");
const { toPublicSettings } = require("../utils/settings.mapper.js");

const StoreRepository = {
  getBootstrapData: async (storeId) => {
    // 1. Tienda + configuración. Los secretos se leen solo para saber si existen
    //    y nunca salen de toPublicSettings.
    const [storeRows] = await pool.query(
      `SELECT s.id, s.name, s.slug, s.business_category, s.whatsapp_number, s.email, s.address,
              st.*
       FROM stores s
       INNER JOIN store_settings st ON s.id = st.store_id
       WHERE s.id = ? LIMIT 1`,
      [storeId],
    );

    if (storeRows.length === 0) return null;
    const row = storeRows[0];

    // 2. Árbol de categorías y subcategorías activas de esta tienda
    const [catRows] = await pool.query(
      `SELECT
        c.id AS category_id, c.name AS category_name, c.slug AS category_slug,
        sub.id AS subcategory_id, sub.name AS subcategory_name, sub.slug AS subcategory_slug
       FROM categories c
       LEFT JOIN subcategories sub ON c.id = sub.category_id AND sub.is_active = 1
       WHERE c.store_id = ? AND c.is_active = 1
       ORDER BY c.sort_order ASC, c.name ASC, sub.name ASC`,
      [storeId],
    );

    const byId = new Map();
    for (const r of catRows) {
      if (!byId.has(r.category_id)) {
        byId.set(r.category_id, {
          id: r.category_id,
          name: r.category_name,
          slug: r.category_slug,
          subcategories: [],
        });
      }
      if (r.subcategory_id) {
        byId.get(r.category_id).subcategories.push({
          id: r.subcategory_id,
          name: r.subcategory_name,
          slug: r.subcategory_slug,
        });
      }
    }

    return {
      store: {
        id: row.id,
        name: row.name,
        slug: row.slug,
        business_category: row.business_category,
        whatsapp_number: row.whatsapp_number,
        email: row.email,
        address: row.address,
        ...toPublicSettings(row),
        // Compatibilidad con versiones anteriores del frontend
        has_mercadopago: Boolean(row.mp_access_token),
      },
      categories: Array.from(byId.values()),
    };
  },
};

module.exports = StoreRepository;
