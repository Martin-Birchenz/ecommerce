import { useEffect, useState } from "react";
import { X, Download, FileUp, Camera } from "lucide-react";
import api from "../../config/api.js";

const TEMPLATE = [
  "nombre;categoria;subcategoria;descripcion;precio;precio_tachado;unidad;paso;opcion;valor;precio_opcion;stock;stock_minimo;sku;activo;destacado",
  "Queso cremoso;Fiambrería;;Cremoso de campo;8900;;kg;0,1;Presentación;Horma;;12;2;QC-01;si;no",
  "Remera básica;Indumentaria;Remeras;Algodón peinado;15000;18000;unidad;1;Talle;S;;5;1;RB-S;si;si",
  "Remera básica;Indumentaria;Remeras;Algodón peinado;15000;18000;unidad;1;Talle;M;;8;1;RB-M;si;si",
].join("\r\n");

/** Excel en castellano suele guardar en Windows-1252: se detecta y se lee bien. */
const readText = async (file) => {
  const buf = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
};

/** Lee las filas del CSV que arma la IA (separador ";", sin comillas internas). */
const photoRows = (csv) =>
  csv.replace(/^\uFEFF/, "").split(/\r?\n/).slice(1).filter(Boolean).map((line) => {
    const c = line.split(";").map((v) => v.replace(/^"|"$/g, "").replace(/""/g, '"'));
    return { nombre: c[0], categoria: c[1], precio: c[4], unidad: c[6], valor: c[9] };
  });

export default function ImportCatalogDialog({ onClose, onDone, aiEnabled = false }) {
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [photo, setPhoto] = useState(null); // { csv, count, dudas }
  const [readingPhoto, setReadingPhoto] = useState(false);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const downloadTemplate = () => {
    const blob = new Blob(["﻿" + TEMPLATE], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "plantilla-catalogo.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const run = async (text, dryRun) => {
    setBusy(true);
    setError("");
    try {
      const res = await api.post("/admin/products/import", { csv: text, dry_run: dryRun });
      return res.data.data;
    } catch (err) {
      const data = err.response?.data?.data;
      if (data) return data;
      setError(err.response?.data?.message || "No se pudo leer el archivo");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setError("El archivo supera 3 MB. Dividilo en partes.");
      return;
    }
    setFileName(file.name);
    const text = await readText(file);
    setCsv(text);
    setPreview(await run(text, true));
  };

  const onPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("La foto supera 5 MB. Sacala con menos resolución.");
      return;
    }
    setBusy(true);
    setReadingPhoto(true);
    setError("");
    setPreview(null);
    setPhoto(null);
    setFileName(file.name);
    try {
      const body = new FormData();
      body.append("image", file);
      const res = await api.post("/admin/ai/catalog-from-image", body, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 120000,
      });
      setPhoto(res.data.data);
    } catch (err) {
      setError(err.response?.data?.message || "No se pudo leer la foto");
    } finally {
      setReadingPhoto(false);
      setBusy(false);
    }
  };

  const downloadCsv = (text, name) => {
    const blob = new Blob([text.startsWith("\uFEFF") ? text : "\uFEFF" + text], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const continueWithPhoto = async () => {
    setCsv(photo.csv);
    const text = photo.csv;
    setPhoto(null);
    setPreview(await run(text, true));
  };

  const confirm = async () => {
    const result = await run(csv, false);
    if (result?.ok) {
      const s = result.summary;
      onDone(`Catálogo importado: ${s.productos_nuevos} productos nuevos, ${s.productos_actualizados} actualizados${s.categorias_nuevas ? `, ${s.categorias_nuevas} categorías nuevas` : ""}.`);
    } else if (result) {
      setPreview(result);
    }
  };

  const s = preview?.summary || {};

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="import-title" className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg bg-panel border border-line" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-line">
          <h2 id="import-title" className="text-lg font-semibold">Importar catálogo</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="w-9 h-9 rounded-md flex items-center justify-center text-fog hover:text-snow hover:bg-raised cursor-pointer">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-5 text-sm">
          <ol className="m-0 pl-5 space-y-1.5 text-mist">
            <li>Descargá la plantilla (o exportá tu catálogo actual) y completala en Excel: una fila por cada opción del producto.</li>
            <li>Guardala como <strong className="text-snow">CSV</strong>.</li>
            <li>Subila acá: vas a ver qué se crea y qué se actualiza <strong className="text-snow">antes</strong> de guardar.</li>
          </ol>
          <p className="m-0 text-fog">
            Si un producto ya existe (mismo nombre), se actualiza. Las opciones se buscan por SKU o por su valor. Nada se borra.
          </p>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={downloadTemplate} className="inline-flex items-center gap-2 h-10 px-4 rounded-md border border-line font-medium hover:bg-raised cursor-pointer">
              <Download className="w-4 h-4" aria-hidden="true" /> Descargar plantilla
            </button>
            <label className="inline-flex items-center gap-2 h-10 px-4 rounded-md bg-brand text-night font-bold hover:bg-brand-strong cursor-pointer">
              <FileUp className="w-4 h-4" aria-hidden="true" />
              {fileName ? "Elegir otro archivo" : "Elegir archivo CSV"}
              <input type="file" accept=".csv,text/csv" onChange={onFile} className="sr-only" />
            </label>
            {aiEnabled && (
              <label className="inline-flex items-center gap-2 h-10 px-4 rounded-md border border-brand/50 text-brand font-medium hover:bg-brand/10 cursor-pointer">
                <Camera className="w-4 h-4" aria-hidden="true" /> Desde una foto de tu lista
                <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={onPhoto} className="sr-only" />
              </label>
            )}
            {fileName && <span className="self-center text-fog truncate max-w-[14rem]">{fileName}</span>}
          </div>

          {aiEnabled && !photo && !preview && !error && !busy && (
            <p className="m-0 text-fog">
              ¿Tenés la lista de precios en papel o en una foto? Sacale una foto nítida y de frente: la IA arma el catálogo y vos lo revisás antes de guardar.
            </p>
          )}

          {busy && <p className="m-0 text-fog" role="status">{readingPhoto ? "Leyendo la foto… puede tardar hasta un minuto." : "Revisando el archivo…"}</p>}
          {error && <p className="m-0 text-bad" role="alert">{error}</p>}

          {photo && (
            <div className="space-y-3">
              <p className="m-0">
                Encontramos <strong>{photo.count}</strong> {photo.count === 1 ? "producto" : "productos"}. Revisá nombres y precios: la IA puede equivocarse.
              </p>
              {photo.dudas?.length > 0 && (
                <div className="rounded-md border border-brand/40 bg-brand/10 p-3">
                  <p className="m-0 font-semibold text-brand">Para revisar a mano:</p>
                  <ul className="mt-1 mb-0 pl-5 space-y-0.5">{photo.dudas.map((d, i) => <li key={i}>{d}</li>)}</ul>
                </div>
              )}
              <div className="max-h-64 overflow-y-auto rounded-md border border-line">
                <table className="w-full text-sm border-collapse">
                  <thead><tr className="text-left text-xs text-fog bg-raised"><th className="px-3 py-2 font-medium">Producto</th><th className="px-3 py-2 font-medium">Categoría</th><th className="px-3 py-2 font-medium text-right">Precio</th></tr></thead>
                  <tbody>
                    {photoRows(photo.csv).map((r, i) => (
                      <tr key={i} className="border-t border-line-soft">
                        <td className="px-3 py-2">{r.nombre}{r.valor ? <span className="text-fog"> · {r.valor}</span> : null}</td>
                        <td className="px-3 py-2 text-fog">{r.categoria}</td>
                        <td className="px-3 py-2 text-right tabular-nums">$ {Number(String(r.precio).replace(",", ".")).toLocaleString("es-AR")}{r.unidad && r.unidad !== "unidad" ? <span className="text-fog"> / {r.unidad}</span> : null}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="m-0 text-fog text-xs">Los productos nuevos entran con stock 0: cargalo después desde la lista o importando el CSV corregido.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => downloadCsv(photo.csv, "catalogo-desde-foto.csv")} className="inline-flex items-center gap-2 h-10 px-4 rounded-md border border-line font-medium hover:bg-raised cursor-pointer">
                  <Download className="w-4 h-4" aria-hidden="true" /> Corregir en Excel
                </button>
                <button type="button" disabled={busy} onClick={continueWithPhoto} className="flex-1 h-10 px-4 rounded-md bg-brand text-night font-bold hover:bg-brand-strong disabled:opacity-60 cursor-pointer">
                  Está bien, continuar
                </button>
              </div>
            </div>
          )}

          {preview && !preview.ok && preview.errors?.length > 0 && (
            <div role="alert" className="rounded-md border border-bad/40 bg-bad/10 p-4">
              <p className="m-0 font-semibold text-bad">Hay {preview.errors.length} {preview.errors.length === 1 ? "fila con problemas" : "filas con problemas"}. Corregilas y volvé a subir el archivo:</p>
              <ul className="mt-2 mb-0 pl-5 space-y-1 max-h-48 overflow-y-auto">
                {preview.errors.slice(0, 50).map((e, i) => <li key={i}>Fila {e.fila}: {e.mensaje}</li>)}
              </ul>
            </div>
          )}

          {preview?.ok && (
            <div className="space-y-3">
              <p className="m-0">
                Se van a crear <strong>{s.productos_nuevos}</strong> productos y actualizar <strong>{s.productos_actualizados}</strong>
                {s.categorias_nuevas ? <>, con <strong>{s.categorias_nuevas}</strong> categorías nuevas</> : null}.
              </p>
              <div className="max-h-56 overflow-y-auto rounded-md border border-line">
                <table className="w-full text-sm border-collapse">
                  <thead><tr className="text-left text-xs text-fog bg-raised"><th className="px-3 py-2 font-medium">Producto</th><th className="px-3 py-2 font-medium">Acción</th><th className="px-3 py-2 font-medium">Opciones</th></tr></thead>
                  <tbody>
                    {preview.rows.map((r) => (
                      <tr key={r.fila} className="border-t border-line-soft">
                        <td className="px-3 py-2">{r.producto}</td>
                        <td className={`px-3 py-2 ${r.accion === "crear" ? "text-ok" : "text-brand"}`}>{r.accion === "crear" ? "Nuevo" : "Actualizar"}</td>
                        <td className="px-3 py-2 text-fog">{r.detalle}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button type="button" disabled={busy} onClick={confirm} className="w-full h-11 rounded-md bg-brand text-night font-bold hover:bg-brand-strong disabled:opacity-60 cursor-pointer">
                {busy ? "Importando…" : "Confirmar e importar"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
