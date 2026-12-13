/**
 * Traducción única entre los nombres que usa el frontend y las columnas reales.
 *
 * El frontend habla de transfer_alias / pickup_enabled / banner_url; la base guarda
 * bank_alias / allow_pickup / banner_desktop_url. Antes cada parte usaba nombres
 * distintos y los guardados fallaban con "Unknown column". Todo pasa por acá.
 */

const { encryptSecret } = require("./secrets.js");

const SECRET_FIELDS = ["mp_access_token", "andreani_password", "correo_api_key"];

const badRequest = (message) =>
  Object.assign(new Error(message), { statusCode: 400 });

const toBool = (v) => v === true || v === 1 || v === "1";

const parseZones = (raw) => {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string" && raw.trim() !== "") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

/** Campos públicos para la tienda (sin ningún secreto). */
const toPublicSettings = (row) => ({
  logo_url: row.logo_url,
  banner_url: row.banner_desktop_url,
  banner_desktop_url: row.banner_desktop_url,
  banner_mobile_url: row.banner_mobile_url,
  hero_title: row.hero_title,
  hero_subtitle: row.hero_subtitle,
  primary_color: row.primary_color,
  secondary_color: row.secondary_color,
  accent_color: row.accent_color,
  background_color: row.background_color,
  surface_color: row.surface_color,
  text_color: row.text_color,
  font_heading: row.font_heading,
  font_body: row.font_body,
  border_radius: row.border_radius,
  instagram_url: row.instagram_url ?? null,
  business_hours: row.business_hours ?? null,
  pickup_enabled: toBool(row.allow_pickup),
  delivery_enabled: toBool(row.allow_delivery),
  flat_delivery_cost: Number(row.flat_delivery_cost || 0),
  free_shipping_min:
    row.free_shipping_min === null || row.free_shipping_min === undefined
      ? null
      : Number(row.free_shipping_min),
  shipping_zones: parseZones(row.shipping_zones),
  // Mercado Pago solo se ofrece si está activado Y hay token cargado.
  mp_enabled: toBool(row.mp_enabled) && Boolean(row.mp_access_token),
  transfer_enabled: toBool(row.transfer_enabled),
  cash_pickup_enabled: toBool(row.cash_pickup_enabled),
  transfer_alias: row.bank_alias,
  transfer_cbu: row.bank_cbu,
  transfer_holder: row.bank_holder_name,
});

/** Campos para el panel del comercio: lo público + datos operativos, secretos enmascarados. */
const toAdminSettings = (row) => {
  const base = {
    ...toPublicSettings(row),
    name: row.name,
    slug: row.slug,
    whatsapp_number: row.whatsapp_number,
    address: row.address,
    email: row.email,
    // El interruptor tal como está guardado (sin exigir token), para el formulario.
    mp_enabled: toBool(row.mp_enabled),
    origin_postal_code: row.origin_postal_code,
    andreani_enabled: toBool(row.andreani_enabled),
    andreani_user: row.andreani_user,
    andreani_contract: row.andreani_contract,
    correo_enabled: toBool(row.correo_enabled),
    correo_agreement: row.correo_agreement,
    weekly_digest: row.weekly_digest === undefined ? true : toBool(row.weekly_digest),
  };
  // Los secretos nunca vuelven al navegador: solo se informa si están cargados.
  for (const field of SECRET_FIELDS) {
    base[field] = "";
    base[`has_${field}`] = Boolean(row[field]);
  }
  return base;
};

const nullIfBlank = (v) =>
  v === undefined || v === null || (typeof v === "string" && v.trim() === "")
    ? null
    : typeof v === "string"
      ? v.trim()
      : v;

const boolOrNull = (v) => (v === undefined || v === null ? null : v ? 1 : 0);

/**
 * Convierte el body del panel en { settings: {col: val}, store: {col: val} }.
 * Solo incluye lo que vino en el body. Los secretos vacíos se ignoran
 * (vacío = "mantener el actual"); para borrar uno se envía clear_<campo>: true.
 */
const fromAdminPayload = (body = {}) => {
  const settings = {};
  const store = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);

  const textMap = {
    logo_url: "logo_url",
    banner_url: "banner_desktop_url",
    banner_mobile_url: "banner_mobile_url",
    hero_title: "hero_title",
    hero_subtitle: "hero_subtitle",
    primary_color: "primary_color",
    secondary_color: "secondary_color",
    accent_color: "accent_color",
    background_color: "background_color",
    surface_color: "surface_color",
    text_color: "text_color",
    font_heading: "font_heading",
    font_body: "font_body",
    border_radius: "border_radius",
    instagram_url: "instagram_url",
    business_hours: "business_hours",
    transfer_alias: "bank_alias",
    transfer_cbu: "bank_cbu",
    transfer_holder: "bank_holder_name",
    origin_postal_code: "origin_postal_code",
    andreani_user: "andreani_user",
    andreani_contract: "andreani_contract",
    correo_agreement: "correo_agreement",
  };
  for (const [key, col] of Object.entries(textMap)) {
    if (has(key)) settings[col] = nullIfBlank(body[key]);
  }

  // Las URLs terminan en src/href de la tienda pública: solo http(s), nunca javascript:.
  for (const col of ["logo_url", "banner_desktop_url", "banner_mobile_url", "instagram_url"]) {
    if (settings[col] && !/^https?:\/\/[^\s"'<>]+$/i.test(settings[col])) {
      throw badRequest(`La URL de ${col} no es válida (debe empezar con https://)`);
    }
  }
  for (const col of ["primary_color", "secondary_color", "accent_color", "background_color", "surface_color", "text_color"]) {
    if (settings[col] && !/^#[0-9a-f]{3,8}$/i.test(settings[col])) {
      throw badRequest(`El color ${col} debe tener formato hexadecimal (#RRGGBB)`);
    }
  }
  for (const col of ["font_heading", "font_body"]) {
    if (settings[col] && !/^[A-Za-z0-9 ]{2,60}$/.test(settings[col])) {
      throw badRequest(`La tipografía ${col} no es válida`);
    }
  }
  if (settings.border_radius && !/^\d{1,2}(\.\d{1,2})?(rem|px)$/.test(settings.border_radius)) {
    throw badRequest("El radio de bordes no es válido (ej: 0.5rem)");
  }

  // Colores, tipografías y radio no aceptan null (columnas NOT NULL).
  for (const col of [
    "primary_color",
    "secondary_color",
    "accent_color",
    "background_color",
    "surface_color",
    "text_color",
    "font_heading",
    "font_body",
    "border_radius",
  ]) {
    if (settings[col] === null) delete settings[col];
  }

  const boolMap = {
    pickup_enabled: "allow_pickup",
    delivery_enabled: "allow_delivery",
    mp_enabled: "mp_enabled",
    transfer_enabled: "transfer_enabled",
    cash_pickup_enabled: "cash_pickup_enabled",
    andreani_enabled: "andreani_enabled",
    correo_enabled: "correo_enabled",
    weekly_digest: "weekly_digest",
  };
  for (const [key, col] of Object.entries(boolMap)) {
    if (has(key)) settings[col] = boolOrNull(body[key]);
  }

  if (has("flat_delivery_cost")) {
    const n = Number(body.flat_delivery_cost);
    settings.flat_delivery_cost = Number.isFinite(n) && n >= 0 ? n : 0;
  }
  if (has("free_shipping_min")) {
    const v = body.free_shipping_min;
    const n = Number(v);
    settings.free_shipping_min =
      v === null || v === "" || !Number.isFinite(n) || n <= 0 ? null : n;
  }
  if (has("shipping_zones")) {
    const zones = parseZones(body.shipping_zones)
      .filter((z) => z && typeof z.name === "string" && z.name.trim() !== "")
      .map((z) => ({
        name: z.name.trim().slice(0, 100),
        cost: Math.max(0, Number(z.cost) || 0),
      }));
    settings.shipping_zones = JSON.stringify(zones);
  }

  for (const field of SECRET_FIELDS) {
    if (body[`clear_${field}`] === true) {
      settings[field] = null;
    } else if (has(field) && nullIfBlank(body[field]) !== null) {
      const plain = String(body[field]).trim();
      if (plain.length > 300) throw badRequest(`${field} es demasiado largo`);
      // Se guarda cifrado si el servidor tiene SECRETS_KEY
      settings[field] = encryptSecret(plain);
    }
  }

  if (has("whatsapp_number")) {
    const v = nullIfBlank(body.whatsapp_number);
    if (v !== null) store.whatsapp_number = v; // NOT NULL en la base
  }
  if (has("address")) store.address = nullIfBlank(body.address);
  if (has("email")) store.email = nullIfBlank(body.email);

  return { settings, store };
};

module.exports = {
  toPublicSettings,
  toAdminSettings,
  fromAdminPayload,
  parseZones,
  SECRET_FIELDS,
};
