const pool = require("../config/db.js");

const slugify = (text) =>
  text
    .toString()
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");

// Unidades de venta admitidas por la columna products.unit_type
const UNIT_LABELS = {
  unidad: "Unidad",
  kg: "Kg",
  "100g": "100 g",
  litro: "Litro",
  metro: "Metro",
  paquete: "Paquete",
};

/** Acepta unit_type ("kg") o la etiqueta del panel ("Kg", "Unidad") y devuelve el enum. */
const resolveUnitType = (data) => {
  const raw = String(data.unit_type || data.unit_label || "unidad")
    .toLowerCase()
    .replace(/\s+/g, "");
  return Object.prototype.hasOwnProperty.call(UNIT_LABELS, raw) ? raw : "unidad";
};

const withUnitLabel = (p) => ({
  ...p,
  unit_label: UNIT_LABELS[p.unit_type] || "Unidad",
});

const assertCategoryOwnership = async (connection, storeId, data) => {
  const [cats] = await connection.query(
    "SELECT id FROM categories WHERE id = ? AND store_id = ? LIMIT 1",
    [data.category_id, storeId],
  );
  if (cats.length === 0) {
    throw Object.assign(new Error("La categoría seleccionada no existe"), { statusCode: 400 });
  }
  if (data.subcategory_id) {
    const [subs] = await connection.query(
      "SELECT id FROM subcategories WHERE id = ? AND category_id = ? AND store_id = ? LIMIT 1",
      [data.subcategory_id, data.category_id, storeId],
    );
    if (subs.length === 0) {
      throw Object.assign(new Error("La subcategoría no pertenece a la categoría elegida"), { statusCode: 400 });
    }
  }
};

/** Reemplaza los escalones de descuento por cantidad (si vienen en el payload). */
const saveTiers = async (connection, storeId, productId, tiers) => {
  if (!Array.isArray(tiers)) return;
  await connection.query("DELETE FROM price_tiers WHERE product_id = ? AND store_id = ?", [productId, storeId]);
  const seen = new Set();
  for (const t of tiers) {
    const key = Number(t.min_qty);
    if (seen.has(key)) continue;
    seen.add(key);
    await connection.query(
      "INSERT INTO price_tiers (store_id, product_id, min_qty, discount_pct) VALUES (?, ?, ?, ?)",
      [storeId, productId, t.min_qty, t.discount_pct],
    );
  }
};

const ProductRepository = {
  findAllByStore: async (
    storeId,
    { onlyActive = true, categorySlug, subcategorySlug, search, featured } = {},
  ) => {
    let query = `
      SELECT p.*, c.name AS category_name, c.slug AS category_slug,
             sub.name AS subcategory_name, sub.slug AS subcategory_slug
      FROM products p
      INNER JOIN categories c ON p.category_id = c.id
      LEFT JOIN subcategories sub ON p.subcategory_id = sub.id
      WHERE p.store_id = ?
    `;
    const params = [storeId];

    if (onlyActive) {
      query += " AND p.is_active = 1 AND c.is_active = 1";
    }
    if (categorySlug) {
      query += " AND c.slug = ?";
      params.push(categorySlug);
    }
    if (featured === "true") {
      query += " AND p.is_featured = 1";
    }
    if (search) {
      query += " AND (p.name LIKE ? OR p.description LIKE ?)";
      const term = `%${String(search).slice(0, 100).replace(/[%_\\]/g, "\\$&")}%`;
      params.push(term, term);
    }
    if (subcategorySlug) {
      query += " AND sub.slug = ?";
      params.push(subcategorySlug);
    }

    query += " ORDER BY p.is_featured DESC, p.created_at DESC";
    const [products] = await pool.query(query, params);

    if (products.length === 0) return [];

    const productIds = products.map((p) => p.id);

    const [variants] = await pool.query(
      `SELECT * FROM product_variants 
       WHERE store_id = ? AND product_id IN (?) ${onlyActive ? "AND is_active = 1" : ""}
       ORDER BY id ASC`,
      [storeId, productIds],
    );

    const [tiers] = await pool.query(
      "SELECT product_id, min_qty, discount_pct FROM price_tiers WHERE store_id = ? AND product_id IN (?) ORDER BY min_qty",
      [storeId, productIds],
    );
    const [images] = await pool.query(
      `SELECT * FROM product_images 
       WHERE store_id = ? AND product_id IN (?)
       ORDER BY is_primary DESC, sort_order ASC, id ASC`,
      [storeId, productIds],
    );

    return products.map((prod) => ({
      ...withUnitLabel(prod),
      variants: variants.filter((v) => v.product_id === prod.id),
      images: images.filter((img) => img.product_id === prod.id),
      price_tiers: tiers
        .filter((t) => t.product_id === prod.id)
        .map((t) => ({ min_qty: Number(t.min_qty), discount_pct: Number(t.discount_pct) })),
    }));
  },

  createWithRelations: async (storeId, data) => {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await assertCategoryOwnership(connection, storeId, data);

      const uniqueSlug = `${slugify(data.name)}-${Date.now().toString().slice(-4)}`;

      const [prodResult] = await connection.query(
        `INSERT INTO products 
         (store_id, category_id, subcategory_id, name, slug, description, base_price, compare_at_price, unit_type, min_step, is_featured, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          storeId,
          data.category_id,
          data.subcategory_id || null,
          data.name,
          uniqueSlug,
          data.description || null,
          data.base_price,
          data.compare_at_price ?? null,
          resolveUnitType(data),
          data.min_step ?? 1,
          data.is_featured ? 1 : 0,
          data.is_active ? 1 : 0,
        ],
      );

      const productId = prodResult.insertId;

      for (const v of data.variants) {
        await connection.query(
          `INSERT INTO product_variants 
           (store_id, product_id, sku, attribute_name, attribute_value, price_override, stock, min_stock_alert, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            storeId,
            productId,
            v.sku || null,
            v.attribute_name,
            v.attribute_value,
            v.price_override ?? null,
            v.stock,
            v.min_stock_alert,
            v.is_active ? 1 : 0,
          ],
        );
      }

      if (data.images && data.images.length > 0) {
        for (let i = 0; i < data.images.length; i++) {
          const img = data.images[i];
          await connection.query(
            `INSERT INTO product_images (store_id, product_id, image_url, public_id, is_primary, sort_order)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
              storeId,
              productId,
              img.image_url,
              img.public_id || null,
              i === 0 || img.is_primary ? 1 : 0,
              i,
            ],
          );
        }
      }

      await saveTiers(connection, storeId, productId, data.price_tiers);
      await connection.commit();
      return productId;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

  updateVariantStock: async (storeId, variantId, newStock) => {
    const [result] = await pool.query(
      "UPDATE product_variants SET stock = ? WHERE id = ? AND store_id = ?",
      [newStock, variantId, storeId],
    );
    return result.affectedRows > 0;
  },

  toggleFlags: async (storeId, productId, field, value) => {
    const allowedFields = ["is_active", "is_featured"];
    if (!allowedFields.includes(field)) throw new Error("Campo no permitido");

    const [result] = await pool.query(
      `UPDATE products SET ${field} = ? WHERE id = ? AND store_id = ?`,
      [value ? 1 : 0, productId, storeId],
    );
    return result.affectedRows > 0;
  },

  updateWithRelations: async (storeId, productId, data) => {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      // 1. Verificar pertenencia al comercio
      const [existing] = await connection.query(
        "SELECT id FROM products WHERE id = ? AND store_id = ? LIMIT 1",
        [productId, storeId],
      );
      if (existing.length === 0) {
        throw Object.assign(new Error("Producto no encontrado"), {
          statusCode: 404,
        });
      }

      await assertCategoryOwnership(connection, storeId, data);

      // 2. Actualizar cabecera del producto
      await connection.query(
        `UPDATE products SET
          category_id = ?,
          subcategory_id = ?,
          name = ?,
          description = ?,
          base_price = ?,
          compare_at_price = ?,
          unit_type = ?,
          min_step = ?,
          is_featured = ?,
          is_active = ?
         WHERE id = ? AND store_id = ?`,
        [
          data.category_id,
          data.subcategory_id || null,
          data.name,
          data.description || null,
          data.base_price,
          data.compare_at_price ?? null,
          resolveUnitType(data),
          data.min_step ?? 1,
          data.is_featured ? 1 : 0,
          data.is_active ? 1 : 0,
          productId,
          storeId,
        ],
      );

      // 3. Sincronizar variantes sin romper claves foráneas de pedidos históricos
      const incomingIds = data.variants.filter((v) => v.id).map((v) => v.id);

      if (incomingIds.length > 0) {
        await connection.query(
          `UPDATE product_variants SET is_active = 0 
           WHERE product_id = ? AND store_id = ? AND id NOT IN (?)`,
          [productId, storeId, incomingIds],
        );
      } else {
        await connection.query(
          `UPDATE product_variants SET is_active = 0 
           WHERE product_id = ? AND store_id = ?`,
          [productId, storeId],
        );
      }

      for (const v of data.variants) {
        if (v.id) {
          await connection.query(
            `UPDATE product_variants SET
              sku = ?, attribute_name = ?, attribute_value = ?,
              price_override = ?, stock = ?, min_stock_alert = ?, is_active = 1
             WHERE id = ? AND product_id = ? AND store_id = ?`,
            [
              v.sku || null,
              v.attribute_name,
              v.attribute_value,
              v.price_override ?? null,
              v.stock,
              v.min_stock_alert,
              v.id,
              productId,
              storeId,
            ],
          );
        } else {
          await connection.query(
            `INSERT INTO product_variants
             (store_id, product_id, sku, attribute_name, attribute_value, price_override, stock, min_stock_alert, is_active)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
            [
              storeId,
              productId,
              v.sku || null,
              v.attribute_name,
              v.attribute_value,
              v.price_override ?? null,
              v.stock,
              v.min_stock_alert,
            ],
          );
        }
      }

      // 4. Reemplazar imágenes si se enviaron
      if (Array.isArray(data.images)) {
        await connection.query(
          "DELETE FROM product_images WHERE product_id = ? AND store_id = ?",
          [productId, storeId],
        );
        for (let i = 0; i < data.images.length; i++) {
          const img = data.images[i];
          await connection.query(
            `INSERT INTO product_images (store_id, product_id, image_url, public_id, is_primary, sort_order)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
              storeId,
              productId,
              img.image_url,
              img.public_id || null,
              i === 0 || img.is_primary ? 1 : 0,
              i,
            ],
          );
        }
      }

      await saveTiers(connection, storeId, productId, data.price_tiers);
      await connection.commit();
      return true;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

};

module.exports = ProductRepository;
