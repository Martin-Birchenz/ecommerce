/**
 * Funciones de IA con la API de Claude (Anthropic).
 *
 * Variables:
 *  - ANTHROPIC_API_KEY: sin ella las funciones de IA quedan desactivadas (los botones no aparecen).
 *  - AI_MODEL (texto, por defecto claude-haiku-5-5): rápido y económico para descripciones.
 *  - AI_MODEL_VISION (por defecto claude-sonnet-5-5): lee fotos de listas de precios.
 *  - ANTHROPIC_BASE_URL: solo para pruebas (apunta a un servidor simulado).
 * Modelos y precios: https://platform.claude.com/docs/en/models/overview
 */
const { toCsv, parseNumberAR } = require("../utils/csv.js");

const API_URL = () => `${(process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com").replace(/\/$/, "")}/v1/messages`;
const TEXT_MODEL = () => process.env.AI_MODEL || "claude-haiku-5-5";
const VISION_MODEL = () => process.env.AI_MODEL_VISION || "claude-sonnet-5-5";

const aiError = (status, message) => Object.assign(new Error(message), { statusCode: status });

const enabled = () => Boolean(process.env.ANTHROPIC_API_KEY);

const callClaude = async ({ model, system, content, maxTokens }) => {
  if (!enabled()) throw aiError(503, "La IA no está activada en este servidor");
  const res = await fetch(API_URL(), {
    method: "POST",
    headers: {
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: [{ role: "user", content }] }),
    signal: AbortSignal.timeout(90000),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    console.error(`[ia] Claude respondió ${res.status}: ${detail}`);
    throw aiError(502, res.status === 429 ? "La IA está ocupada. Probá en un minuto." : "La IA no pudo responder. Probá de nuevo.");
  }
  const data = await res.json();
  return (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("").trim();
};

/** Extrae el primer bloque JSON de una respuesta (tolera texto o ``` alrededor). */
const parseJson = (text) => {
  const start = text.search(/[[{]/);
  const end = Math.max(text.lastIndexOf("]"), text.lastIndexOf("}"));
  if (start < 0 || end < start) throw aiError(502, "La IA devolvió una respuesta que no se pudo leer. Probá de nuevo.");
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    throw aiError(502, "La IA devolvió una respuesta que no se pudo leer. Probá de nuevo.");
  }
};

const UNIT_TEXT = { unidad: "por unidad", kg: "por kilo", "100g": "cada 100 g", litro: "por litro", metro: "por metro", paquete: "por paquete" };

const AiService = {
  enabled,

  describeProduct: async ({ storeName, name, category, unitType, notes, imageUrl }) => {
    const system = `Escribís descripciones de productos para tiendas online de comercios argentinos.
Reglas:
- Castellano rioplatense, tono cercano y claro, sin exageraciones ni signos de exclamación.
- 2 o 3 oraciones, máximo 350 caracteres. Sin título, sin listas, sin emojis, sin comillas.
- Usá solo lo que se sabe por el nombre, la categoría, las notas y la foto. NO inventes origen,
  marca, ingredientes, medidas, certificaciones, garantías ni beneficios para la salud.
- Si hay poca información, escribí algo breve y útil (cómo se usa o con qué combina) sin afirmar datos.
Respondé solo con el texto de la descripción.`;
    const lines = [
      `Comercio: ${storeName}`,
      `Producto: ${name}`,
      category && `Categoría: ${category}`,
      unitType && `Se vende ${UNIT_TEXT[unitType] || "por unidad"}`,
      notes && `Notas del comercio: ${notes}`,
    ].filter(Boolean);
    const content = [
      ...(imageUrl ? [{ type: "image", source: { type: "url", url: imageUrl } }] : []),
      { type: "text", text: lines.join("\n") },
    ];
    const text = await callClaude({ model: TEXT_MODEL(), system, content, maxTokens: 400 });
    return text.replace(/^["“]|["”]$/g, "").slice(0, 600);
  },

  /**
   * Lee una foto de lista de precios y devuelve un CSV con la plantilla de importación,
   * que después pasa por la vista previa normal: nada se guarda sin que el comercio lo confirme.
   */
  catalogFromImage: async ({ base64, mediaType, categories }) => {
    const system = `Extraés productos de fotos de listas de precios de comercios argentinos.
Devolvé SOLO un JSON con esta forma:
{"productos":[{"nombre":"","categoria":"","precio":0,"unidad":"unidad|kg|100g|litro|metro|paquete","opcion":"","valor":""}],"dudas":[""]}
Reglas:
- Solo lo que se lee en la imagen. Nunca inventes productos ni precios.
- precio: número sin símbolos (ej. "$ 1.250,50" → 1250.5). Si un precio no se lee con seguridad, no incluyas ese producto y anotalo en "dudas".
- unidad: "kg" si dice x kg o por kilo; "100g" si es cada 100 g; si no se indica, "unidad".
- Si un mismo producto tiene varias presentaciones con precios distintos (ej. 500 g y 1 kg), usá una fila por presentación con el mismo nombre, opcion="Presentación" y valor con la presentación.
- categoria: usá una de estas si corresponde (${categories.length ? categories.join(", ") : "ninguna cargada"}); si no, una categoría corta y razonable.
- Nombres como están escritos, corrigiendo solo mayúsculas evidentes.`;
    const content = [
      { type: "image", source: { type: "base64", media_type: mediaType, data: base64 } },
      { type: "text", text: "Extraé los productos de esta lista de precios." },
    ];
    const text = await callClaude({ model: VISION_MODEL(), system, content, maxTokens: 8000 });
    const data = parseJson(text);
    const productos = Array.isArray(data.productos) ? data.productos : [];
    const priceOf = (v) => (typeof v === "number" ? v : parseNumberAR(v));
    const rows = productos
      .filter((p) => p && typeof p.nombre === "string" && p.nombre.trim() && priceOf(p.precio) > 0)
      .slice(0, 1000)
      .map((p) => [
        p.nombre.trim().slice(0, 180),
        String(p.categoria || "General").trim().slice(0, 80),
        "", "",
        String(Math.round(priceOf(p.precio) * 100) / 100).replace(".", ","),
        "",
        ["unidad", "kg", "100g", "litro", "metro", "paquete"].includes(p.unidad) ? p.unidad : "unidad",
        "",
        p.valor ? String(p.opcion || "Presentación").slice(0, 50) : "",
        p.valor ? String(p.valor).slice(0, 80) : "",
        "", "0", "", "", "si", "no",
      ]);
    const csv = toCsv([
      ["nombre", "categoria", "subcategoria", "descripcion", "precio", "precio_tachado", "unidad", "paso", "opcion", "valor", "precio_opcion", "stock", "stock_minimo", "sku", "activo", "destacado"],
      ...rows,
    ]);
    const dudas = (Array.isArray(data.dudas) ? data.dudas : []).filter((d) => typeof d === "string" && d.trim()).slice(0, 30);
    return { csv, count: rows.length, dudas };
  },
};

module.exports = AiService;
