const { z } = require("zod");

const createStoreSchema = z.object({
  name: z.string().min(2).max(120).trim(),
  slug: z
    .string()
    .min(2)
    .max(80)
    .regex(
      /^[a-z0-9-]+$/,
      "El slug solo puede contener minúsculas, números y guiones",
    )
    .trim(),
  business_category: z.string().max(60).optional().default("general"),
  whatsapp_number: z.string().min(8).max(30).trim(),
  admin_name: z.string().min(2).max(100).trim(),
  admin_email: z.string().email().toLowerCase().trim(),
  admin_password: z.string().min(10, "La contraseña inicial debe tener al menos 10 caracteres"),
  // Colores iniciales opcionales
  primary_color: z.string().regex(/^#[0-9a-fA-F]{3,8}$/).optional().default("#111827"),
  secondary_color: z.string().regex(/^#[0-9a-fA-F]{3,8}$/).optional().default("#4F46E5"),
  accent_color: z.string().regex(/^#[0-9a-fA-F]{3,8}$/).optional().default("#10B981"),
});

module.exports = { createStoreSchema };
