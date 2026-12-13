/** Unidades de venta: cómo se muestran y de a cuánto se compran. */

const LABEL = {
  unidad: "unidad",
  kg: "kg",
  "100g": "100 g",
  litro: "litro",
  metro: "metro",
  paquete: "paquete",
};

const SHORT = {
  unidad: "u.",
  kg: "kg",
  "100g": "× 100 g",
  litro: "l",
  metro: "m",
  paquete: "paq.",
};

/** Se cuenta por piezas (no por peso o medida). */
export const isCountable = (unit) => !unit || unit === "unidad" || unit === "paquete";

/** Texto para "precio por …": "kg", "100 g", "unidad". */
export const unitLabel = (unit) => LABEL[unit] || "unidad";

/** Paso de compra del producto (ej. 0,1 kg). Nunca menor a 0,001. */
export const stepOf = (product) => {
  const n = Number(product?.min_step);
  return n > 0 ? n : 1;
};

/** Redondea al múltiplo del paso más cercano, trabajando en milésimas. */
export const snapToStep = (qty, step) => {
  const s = Math.max(1, Math.round(step * 1000));
  const q = Math.max(s, Math.round((Math.round(qty * 1000)) / s) * s);
  return q / 1000;
};

/** "0,5 kg", "3 u.", "2 × 100 g" */
export const formatQty = (qty, unit) =>
  `${Number(qty).toLocaleString("es-AR", { maximumFractionDigits: 3 })} ${SHORT[unit] || "u."}`;

export const money = (n) =>
  `$ ${Number(n || 0).toLocaleString("es-AR", { maximumFractionDigits: 2 })}`;

/** Precio de una variante: el propio si lo tiene, si no el del producto. */
export const priceOf = (product, variant) =>
  variant?.price_override !== null && variant?.price_override !== undefined
    ? Number(variant.price_override)
    : Number(product.base_price);
