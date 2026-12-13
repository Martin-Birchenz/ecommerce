/**
 * CSV compatible con Excel en castellano.
 * - Lee separador ";" (Excel en español) o "," detectándolo en la primera línea.
 * - Respeta comillas, comillas dobles escapadas y saltos de línea dentro de comillas.
 * - Escribe con ";" y BOM UTF-8 para que Excel muestre bien los acentos.
 */

const detectDelimiter = (text) => {
  const firstLine = text.split(/\r?\n/, 1)[0] || "";
  const count = (ch) => firstLine.split(ch).length - 1;
  if (count("\t") > count(";") && count("\t") > count(",")) return "\t";
  return count(";") >= count(",") ? ";" : ",";
};

const parseCsv = (input) => {
  const text = String(input || "").replace(/^﻿/, "");
  const delimiter = detectDelimiter(text);
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ""));
};

const escapeCell = (value, delimiter) => {
  if (value === null || value === undefined) return "";
  let s = String(value);
  // Evita que Excel ejecute fórmulas escritas por terceros (inyección CSV)
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = `'${s}`;
  return /["\n\r]/.test(s) || s.includes(delimiter) ? `"${s.replace(/"/g, '""')}"` : s;
};

const toCsv = (rows, delimiter = ";") =>
  `﻿${rows.map((r) => r.map((c) => escapeCell(c, delimiter)).join(delimiter)).join("\r\n")}\r\n`;

/** "1.234,56" → 1234.56 · "1234.56" → 1234.56 · "$ 9.800" → 9800 · "" → null */
const parseNumberAR = (raw) => {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim().replace(/[$\s]/g, "");
  if (s === "") return null;
  const hasComma = s.includes(",");
  const hasDot = s.includes(".");
  if (hasComma && hasDot) {
    // El último separador es el decimal
    s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (hasComma) {
    s = s.replace(",", ".");
  } else if (hasDot && /^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, ""); // "9.800" es miles, no decimales
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};

const normalizeKey = (s) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .replace(/\s+/g, " ");

module.exports = { parseCsv, toCsv, parseNumberAR, normalizeKey };
