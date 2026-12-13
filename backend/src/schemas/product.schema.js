const { z } = require("zod");

const variantSchema = z.object({
  id: z.coerce.number().int().positive().optional(),
  sku: z.string().max(80).trim().optional().nullable(),
  attribute_name: z.string().max(60).trim().default("Opción"),
  attribute_value: z
    .string()
    .min(1, "El valor de variante es requerido")
    .max(100)
    .trim(),
  price_override: z.coerce.number().nonnegative().optional().nullable(),
  stock: z.coerce.number().int().nonnegative().default(0),
  min_stock_alert: z.coerce.number().int().nonnegative().default(3),
  is_active: z.boolean().optional().default(true),
});

const createProductSchema = z.object({
  category_id: z.coerce.number().int().positive("Seleccioná una categoría"),
  subcategory_id: z.coerce.number().int().positive().optional().nullable(),
  name: z.string().min(2, "El nombre es obligatorio").max(180).trim(),
  description: z.string().max(2000).trim().optional().nullable(),
  base_price: z.coerce
    .number()
    .nonnegative("El precio debe ser mayor o igual a 0"),
  compare_at_price: z.coerce.number().nonnegative().optional().nullable(),
  unit_label: z.string().max(30).trim().default("Unidad"),
  unit_type: z
    .enum(["unidad", "kg", "100g", "litro", "metro", "paquete"])
    .optional(),
  min_step: z.coerce.number().positive().max(1000).optional(),
  is_featured: z.boolean().optional().default(false),
  is_active: z.boolean().optional().default(true),
  images: z
    .array(
      z.object({
        image_url: z
          .string()
          .max(255)
          .regex(/^https:\/\/[^\s"'<>]+$/i, "La imagen debe ser una URL https"),
        public_id: z.string().max(150).optional().nullable(),
        is_primary: z.boolean().optional().default(false),
      }),
    )
    .optional()
    .default([]),
  // Descuento por cantidad (mayorista): desde X unidades, Y% menos
  price_tiers: z
    .array(
      z.object({
        min_qty: z.coerce.number().positive("La cantidad mínima tiene que ser mayor a 0").max(100000),
        discount_pct: z.coerce.number().gt(0, "El descuento tiene que ser mayor a 0").max(90, "Máximo 90%"),
      }),
    )
    .max(5, "Hasta 5 escalones por producto")
    .optional(),
  variants: z
    .array(variantSchema)
    .min(1, "El producto debe tener al menos una variante o stock inicial"),
});

const updateProductSchema = createProductSchema.partial();

module.exports = {
  createProductSchema,
  updateProductSchema,
};
