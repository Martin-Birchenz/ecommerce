const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Escapa texto antes de insertarlo en HTML armado a mano (tickets, etiquetas). */
export const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);
