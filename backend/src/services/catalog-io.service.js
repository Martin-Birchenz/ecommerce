/**
 * Exportar e importar el catálogo en CSV (una fila por variante).
 *
 * Importar:
 *  - Agrupa las filas por nombre de producto.
 *  - Si el producto ya existe (mismo nombre en la tienda), lo actualiza; si no, lo crea.
 *  - Variantes: se buscan por SKU y, si no hay, por el valor de la opción.
 *    Las que no están en el archivo NO se borran.
 *  - Categorías y subcategorías inexistentes se crean.
 *  - Todo corre en una transacción: si hay errores, no se guarda nada.
 *  - Con dryRun se ejecuta igual y se deshace al final: la vista previa es exacta.
 */
const crypto = require("crypto");
const pool = require("../config/db.js");
const { parseCsv, toCsv, parseNumberAR, normalizeKey } = require("../utils/csv.js");

const HEADERS = [
  "nombre", "categoria", "subcategoria", "descripcion", "precio", "precio_tachado",
  "unidad", "paso", "opcion", "valor", "precio_opcion", "stock", "stock_minimo",
  "sku", "activo", "destacado",
];

const HEADER_ALIASES = {
  nombre: ["nombre", "producto", "name"],
  categoria: ["categoria", "category"],
  subcategoria: ["subcategoria", "subcategory"],
  descripcion: ["descripcion", "description"],
  precio: ["precio", "price", "precio de venta"],
  precio_tachado: ["precio_tachado", "precio tachado", "precio anterior", "compare_at_price"],
  unidad: ["unidad", "unidad de venta", "unit"],
  paso: ["paso", "minimo", "cantidad minima", "min_step"],
  opcion: ["opcion", "atributo", "option"],
  valor: ["valor", "variante", "presentacion", "value"],
  precio_opcion: ["precio_opcion", "precio opcion", "precio variante"],
  stock: ["stock", "existencia", "cantidad"],
  stock_minimo: ["stock_minimo", "stock minimo", "alerta"],
  sku: ["sku", "codigo", "codigo interno"],
  activo: ["activo", "visible", "active"],
  destacado: ["destacado", "featured"],
};

const UNIT_ALIASES = {
  unidad: "unidad", u: "unidad", "u.": "unidad", unid: "unidad",
  kg: "kg", kilo: "kg", kilos: "kg", kilogramo: "kg",
  "100g": "100g", "100 g": "100g", "cada 100 g": "100g", "100 gramos": "100g",
  litro: "litro", l: "litro", lt: "litro", litros: "litro",
  metro: "metro", m: "metro", metros: "metro",
  paquete: "paquete", paq: "paquete", "paq.": "paquete",
};

const yesNo = (v, fallback) => {
  const k = normalizeKey(v);
  if (k === "") return fallback;
  if (["si", "sí", "s", "1", "true", "x", "yes"].includes(k)) return 1;
  if (["no", "n", "0", "false"].includes(k)) return 0;
  return null;
};

const slugify = (text) =>
  normalizeKey(text).replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, "").slice(0, 80) || "producto";

const CatalogIO = {
  HEADERS,

  exportCsv: async (storeId) => {
    const [rows] = await pool.query(
      `SELECT p.name, c.name AS category, sub.name AS subcategory, p.description,
              p.base_price, p.compare_at_price, p.unit_type, p.min_step,
              v.attribute_name, v.attribute_value, v.price_override, v.stock, v.min_stock_alert,
              v.sku, p.is_active, p.is_featured
       FROM products p
       INNER JOIN categories c ON c.id = p.category_id
       LEFT JOIN subcategories sub ON sub.id = p.subcategory_id
       LEFT JOIN product_variants v ON v.product_id = p.id AND v.is_active = 1
       WHERE p.store_id = ?
       ORDER BY c.sort_order, c.name, p.name, v.id`,
      [storeId],
    );
    const num = (n) => (n === null || n === undefined ? "" : String(Number(n)).replace(".", ","));
    return toCsv([
      HEADERS,
      ...rows.map((r) => [
        r.name, r.category, r.subcategory || "", r.description || "",
        num(r.base_price), num(r.compare_at_price), r.unit_type, num(r.min_step),
        r.attribute_name || "", r.attribute_value || "", num(r.price_override),
        num(r.stock), num(r.min_stock_alert), r.sku || "",
        r.is_active ? "si" : "no", r.is_featured ? "si" : "no",
      ]),
    ]);
  },

  /** Devuelve { ok, dryRun, summary, rows:[{fila, producto, accion, detalle}], errors:[{fila, mensaje}] } */
  importCsv: async (storeId, csvText, { dryRun = true } = {}) => {
    const table = parseCsv(csvText);
    if (table.length < 2) {
      return { ok: false, dryRun, errors: [{ fila: 1, mensaje: "El archivo está vacío o no tiene filas de productos" }], rows: [], summary: {} };
    }
    if (table.length > 5001) {
      return { ok: false, dryRun, errors: [{ fila: 1, mensaje: "Máximo 5.000 filas por archivo" }], rows: [], summary: {} };
    }

    // Mapear encabezados
    const header = table[0].map(normalizeKey);
    const col = {};
    for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
      const idx = header.findIndex((h) => aliases.includes(h));
      if (idx >= 0) col[key] = idx;
    }
    const missing = ["nombre", "categoria", "precio"].filter((k) => col[k] === undefined);
    if (missing.length) {
      return { ok: false, dryRun, errors: [{ fila: 1, mensaje: `Faltan columnas obligatorias: ${missing.join(", ")}` }], rows: [], summary: {} };
    }

    const errors = [];
    const get = (r, k) => (col[k] === undefined ? "" : String(r[col[k]] ?? "").trim());

    // Validar y agrupar por producto
    const groups = new Map();
    table.slice(1).forEach((r, i) => {
      const fila = i + 2;
      const name = get(r, "nombre");
      const category = get(r, "categoria");
      const price = parseNumberAR(get(r, "precio"));
      const rowErr = (m) => errors.push({ fila, mensaje: m });
      if (!name) return rowErr("Falta el nombre");
      if (name.length > 180) return rowErr("El nombre supera 180 caracteres");
      if (!category) return rowErr("Falta la categoría");
      if (price === null || Number.isNaN(price) || price < 0) return rowErr(`Precio inválido: "${get(r, "precio")}"`);

      const unitRaw = normalizeKey(get(r, "unidad"));
      const unit = unitRaw === "" ? "unidad" : UNIT_ALIASES[unitRaw];
      if (!unit) return rowErr(`Unidad desconocida: "${get(r, "unidad")}" (usá unidad, kg, 100g, litro, metro o paquete)`);

      const nums = {};
      for (const k of ["precio_tachado", "paso", "precio_opcion", "stock", "stock_minimo"]) {
        const v = parseNumberAR(get(r, k));
        if (Number.isNaN(v) || (v !== null && v < 0)) return rowErr(`Valor inválido en ${k}: "${get(r, k)}"`);
        nums[k] = v;
      }
      if (nums.paso !== null && nums.paso <= 0) return rowErr("El paso tiene que ser mayor a 0");
      const active = yesNo(get(r, "activo"), 1);
      const featured = yesNo(get(r, "destacado"), 0);
      if (active === null || featured === null) return rowErr("En activo y destacado usá si o no");

      const key = normalizeKey(name);
      if (!groups.has(key)) {
        groups.set(key, {
          fila, name, category, subcategory: get(r, "subcategoria"),
          description: get(r, "descripcion"), price, compare: nums.precio_tachado,
          unit, step: nums.paso, active, featured, variants: [],
        });
      }
      groups.get(key).variants.push({
        fila,
        attribute_name: get(r, "opcion") || "Presentación",
        attribute_value: get(r, "valor") || "Única",
        price_override: nums.precio_opcion,
        stock: nums.stock,
        min_stock_alert: nums.stock_minimo,
        sku: get(r, "sku") || null,
      });
    });

    if (errors.length) {
      return { ok: false, dryRun, errors, rows: [], summary: { filas: table.length - 1 } };
    }

    const conn = await pool.getConnection();
    const result = [];
    const summary = { productos_nuevos: 0, productos_actualizados: 0, variantes_nuevas: 0, variantes_actualizadas: 0, categorias_nuevas: 0 };
    try {
      await conn.beginTransaction();

      const [cats] = await conn.query("SELECT id, name FROM categories WHERE store_id = ?", [storeId]);
      const catByName = new Map(cats.map((c) => [normalizeKey(c.name), c.id]));
      const [subs] = await conn.query("SELECT id, name, category_id FROM subcategories WHERE store_id = ?", [storeId]);
      const subByKey = new Map(subs.map((s) => [`${s.category_id}|${normalizeKey(s.name)}`, s.id]));
      const [prods] = await conn.query("SELECT id, name FROM products WHERE store_id = ?", [storeId]);
      const prodByName = new Map(prods.map((p) => [normalizeKey(p.name), p.id]));

      const ensureCategory = async (name) => {
        const k = normalizeKey(name);
        if (catByName.has(k)) return catByName.get(k);
        const [r] = await conn.query(
          "INSERT INTO categories (store_id, name, slug) VALUES (?, ?, ?)",
          [storeId, name.slice(0, 80), `${slugify(name)}-${crypto.randomBytes(2).toString("hex")}`],
        );
        catByName.set(k, r.insertId);
        summary.categorias_nuevas += 1;
        return r.insertId;
      };
      const ensureSub = async (categoryId, name) => {
        if (!name) return null;
        const k = `${categoryId}|${normalizeKey(name)}`;
        if (subByKey.has(k)) return subByKey.get(k);
        const [r] = await conn.query(
          "INSERT INTO subcategories (store_id, category_id, name, slug) VALUES (?, ?, ?, ?)",
          [storeId, categoryId, name.slice(0, 80), `${slugify(name)}-${crypto.randomBytes(2).toString("hex")}`],
        );
        subByKey.set(k, r.insertId);
        return r.insertId;
      };

      for (const g of groups.values()) {
        const categoryId = await ensureCategory(g.category);
        const subId = await ensureSub(categoryId, g.subcategory);
        let productId = prodByName.get(normalizeKey(g.name));
        const isNew = !productId;

        if (isNew) {
          const [r] = await conn.query(
            `INSERT INTO products (store_id, category_id, subcategory_id, name, slug, description, base_price,
                                   compare_at_price, unit_type, min_step, is_featured, is_active)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [storeId, categoryId, subId, g.name, `${slugify(g.name)}-${crypto.randomBytes(3).toString("hex")}`,
              g.description || null, g.price, g.compare, g.unit, g.step ?? 1, g.featured, g.active],
          );
          productId = r.insertId;
          prodByName.set(normalizeKey(g.name), productId);
          summary.productos_nuevos += 1;
        } else {
          await conn.query(
            `UPDATE products SET category_id = ?, subcategory_id = ?, base_price = ?, compare_at_price = ?,
                    unit_type = ?, min_step = COALESCE(?, min_step), is_featured = ?, is_active = ?,
                    description = COALESCE(NULLIF(?, ''), description)
             WHERE id = ? AND store_id = ?`,
            [categoryId, subId, g.price, g.compare, g.unit, g.step, g.featured, g.active, g.description, productId, storeId],
          );
          summary.productos_actualizados += 1;
        }

        const [existing] = await conn.query(
          "SELECT id, sku, attribute_value FROM product_variants WHERE product_id = ? AND store_id = ?",
          [productId, storeId],
        );
        let created = 0;
        let updated = 0;
        for (const v of g.variants) {
          const match =
            (v.sku && existing.find((e) => e.sku && e.sku === v.sku)) ||
            existing.find((e) => normalizeKey(e.attribute_value) === normalizeKey(v.attribute_value));
          if (match) {
            await conn.query(
              `UPDATE product_variants SET attribute_name = ?, attribute_value = ?, price_override = ?,
                      stock = COALESCE(?, stock), min_stock_alert = COALESCE(?, min_stock_alert),
                      sku = COALESCE(?, sku), is_active = 1
               WHERE id = ? AND store_id = ?`,
              [v.attribute_name, v.attribute_value, v.price_override, v.stock, v.min_stock_alert, v.sku, match.id, storeId],
            );
            updated += 1;
          } else {
            await conn.query(
              `INSERT INTO product_variants (store_id, product_id, sku, attribute_name, attribute_value,
                                             price_override, stock, min_stock_alert, is_active)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
              [storeId, productId, v.sku, v.attribute_name, v.attribute_value, v.price_override, v.stock ?? 0, v.min_stock_alert ?? 3],
            );
            created += 1;
          }
        }
        summary.variantes_nuevas += created;
        summary.variantes_actualizadas += updated;
        result.push({
          fila: g.fila,
          producto: g.name,
          accion: isNew ? "crear" : "actualizar",
          detalle: [created && `${created} variante(s) nueva(s)`, updated && `${updated} actualizada(s)`].filter(Boolean).join(", "),
        });
      }

      if (dryRun) await conn.rollback();
      else await conn.commit();
      return { ok: true, dryRun, summary, rows: result, errors: [] };
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  },
};

module.exports = CatalogIO;
