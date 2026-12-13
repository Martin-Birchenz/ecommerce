import { useEffect, useMemo, useRef, useState } from "react";
import { Search, Minus, Plus, Trash2, Printer } from "lucide-react";
import api from "../../config/api.js";
import { escapeHtml } from "../../utils/escapeHtml.js";
import { formatQty, money, priceCart, priceOf, snapToStep, stepOf } from "../../utils/units.js";

const METHODS = [
  { id: "cash_pickup", label: "Efectivo" },
  { id: "card", label: "Débito / crédito" },
  { id: "transfer", label: "Transferencia" },
  { id: "mercadopago", label: "Mercado Pago" },
];

const normalize = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

function printTicket(storeName, sale, method) {
  const win = window.open("", "_blank", "width=380,height=600");
  if (!win) return;
  const e = escapeHtml;
  const lines = sale.items
    .map((i) => `<tr><td>${e(formatQty(i.quantity, i.unit_type))} ${e(i.product_name_snapshot)} (${e(i.variant_label_snapshot)})</td><td style="text-align:right">${e(money(i.subtotal))}</td></tr>`)
    .join("");
  win.document.write(`<html><head><title>Ticket ${e(sale.order_number)}</title><style>body{font-family:monospace;width:280px;margin:0 auto;padding:10px;font-size:12px}table{width:100%;border-collapse:collapse}td{padding:3px 0;vertical-align:top}hr{border:0;border-top:1px dashed #000}</style></head><body>
  <h3 style="text-align:center;margin:0">${e(storeName)}</h3><p style="text-align:center;margin:4px 0">${e(new Date().toLocaleString("es-AR"))}<br>#${e(sale.order_number)}</p><hr>
  <table>${lines}</table><hr>
  ${Number(sale.discount_amount) > 0 ? `<p style="text-align:right;margin:2px 0">Descuento: −${e(money(sale.discount_amount))}</p>` : ""}
  <p style="text-align:right;font-size:15px;margin:4px 0"><b>TOTAL ${e(money(sale.total_amount))}</b></p>
  <p style="text-align:right;margin:2px 0">${e(METHODS.find((m) => m.id === method)?.label || "")}</p><hr>
  <p style="text-align:center">¡Gracias por tu compra!<br><small>Comprobante no válido como factura</small></p>
  <script>window.onload=function(){window.print();window.close();}</script></body></html>`);
  win.document.close();
}

export default function Counter() {
  const [products, setProducts] = useState(null);
  const [query, setQuery] = useState("");
  const [ticket, setTicket] = useState([]);
  const [method, setMethod] = useState("cash_pickup");
  const [discount, setDiscount] = useState("");
  const [received, setReceived] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [lastSale, setLastSale] = useState(null);
  const searchRef = useRef(null);
  const storeName = (() => {
    try {
      return JSON.parse(localStorage.getItem("user") || "{}").storeName || "";
    } catch {
      return "";
    }
  })();

  const load = () => api.get("/admin/products").then((r) => setProducts(r.data.data || []));
  useEffect(() => {
    load();
    searchRef.current?.focus();
  }, []);

  // Una fila por opción vendible
  const options = useMemo(
    () =>
      (products || [])
        .filter((p) => p.is_active)
        .flatMap((p) =>
          (p.variants || [])
            .filter((v) => v.is_active !== 0)
            .map((v) => ({
              key: v.id,
              product: p,
              variant: v,
              label: p.variants.length > 1 ? `${p.name} · ${v.attribute_value}` : p.name,
              search: normalize(`${p.name} ${v.attribute_value} ${v.sku || ""} ${p.category_name || ""}`),
            })),
        ),
    [products],
  );
  const term = normalize(query.trim());
  const results = term ? options.filter((o) => term.split(/\s+/).every((w) => o.search.includes(w))).slice(0, 12) : [];

  const inTicket = (variantId) => ticket.find((t) => t.variant_id === variantId);
  const add = (o) => {
    const step = stepOf(o.product);
    const current = inTicket(o.variant.id)?.quantity || 0;
    if (current + step > Number(o.variant.stock) + 1e-9) {
      setNotice({ type: "error", text: `No hay más stock de ${o.label} (${formatQty(o.variant.stock, o.product.unit_type)}).` });
      return;
    }
    setNotice(null);
    setTicket((t) =>
      inTicket(o.variant.id)
        ? t.map((x) => (x.variant_id === o.variant.id ? { ...x, quantity: snapToStep(x.quantity + step, step) } : x))
        : [...t, {
            variant_id: o.variant.id,
            product_id: o.product.id,
            name: o.label,
            unit_type: o.product.unit_type,
            step,
            max: Number(o.variant.stock),
            unit_price: priceOf(o.product, o.variant),
            price_tiers: o.product.price_tiers || [],
            quantity: step,
          }],
    );
    setQuery("");
    searchRef.current?.focus();
  };
  const setQty = (variantId, qty) =>
    setTicket((t) => t.flatMap((x) => (x.variant_id !== variantId ? [x] : qty < x.step - 1e-9 ? [] : [{ ...x, quantity: Math.min(x.max, snapToStep(qty, x.step)) }])));

  const priced = priceCart(ticket);
  const subtotal = Number(priced.reduce((a, i) => a + i.line_total, 0).toFixed(2));
  const disc = Math.min(subtotal, Math.max(0, Number(discount) || 0));
  const total = Number((subtotal - disc).toFixed(2));
  const change = method === "cash_pickup" && Number(received) > 0 ? Number(received) - total : null;

  const charge = async () => {
    if (priced.length === 0) return;
    setBusy(true);
    try {
      const res = await api.post("/admin/counter-sales", {
        items: priced.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity })),
        payment_method: method,
        discount_amount: disc || undefined,
      });
      setLastSale({ ...res.data.data, method });
      setTicket([]);
      setDiscount("");
      setReceived("");
      setNotice({ type: "ok", text: `Venta #${res.data.data.order_number} registrada por ${money(res.data.data.total_amount)}. El stock ya se descontó.` });
      load();
      searchRef.current?.focus();
    } catch (err) {
      setNotice({ type: "error", text: err.response?.data?.message || "No se pudo registrar la venta" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold tracking-tight">Mostrador</h1>
      <div className="grid lg:grid-cols-[1fr_380px] gap-5 items-start">
        <section aria-label="Buscar productos" className="space-y-3">
          <label className="relative block">
            <span className="sr-only">Buscar producto</span>
            <Search className="w-5 h-5 text-fog absolute left-4 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && results[0]) {
                  e.preventDefault();
                  add(results[0]);
                }
              }}
              placeholder="Buscá por nombre, opción o código (Enter agrega el primero)"
              className="w-full h-14 pl-12 pr-4 rounded-lg border text-base outline-none focus:border-brand"
            />
          </label>
          {products === null ? (
            <p className="text-sm text-fog">Cargando productos…</p>
          ) : term && results.length === 0 ? (
            <p className="text-sm text-fog px-1">Sin resultados para “{query}”.</p>
          ) : (
            <ul className="m-0 p-0 list-none grid sm:grid-cols-2 gap-2">
              {results.map((o) => {
                const out = Number(o.variant.stock) < stepOf(o.product);
                return (
                  <li key={o.key}>
                    <button type="button" disabled={out} onClick={() => add(o)} className="w-full text-left p-3 rounded-lg bg-panel border border-line hover:border-brand disabled:opacity-40 cursor-pointer">
                      <span className="block font-semibold">{o.label}</span>
                      <span className="flex justify-between text-sm text-fog mt-0.5">
                        <span>{out ? "Sin stock" : `Stock: ${formatQty(o.variant.stock, o.product.unit_type)}`}</span>
                        <span className="text-snow font-semibold tabular-nums">{money(priceOf(o.product, o.variant))}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {!term && products && <p className="text-sm text-fog px-1">Empezá a escribir para buscar entre {options.length} opciones a la venta.</p>}
        </section>

        <section aria-label="Venta actual" className="rounded-lg bg-panel border border-line lg:sticky lg:top-4">
          <h2 className="text-[15px] font-semibold px-5 py-4 border-b border-line">Venta actual</h2>
          {priced.length === 0 ? (
            <p className="px-5 py-8 text-sm text-fog text-center">Agregá productos desde el buscador.</p>
          ) : (
            <ul className="m-0 p-0 list-none max-h-80 overflow-y-auto">
              {priced.map((i) => (
                <li key={i.variant_id} className="px-5 py-3 border-b border-line-soft">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="font-semibold">{i.name}</span>
                    <span className="tabular-nums font-semibold">{money(i.line_total)}</span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-1 text-sm">
                    <button type="button" aria-label={`Restar ${i.name}`} onClick={() => setQty(i.variant_id, i.quantity - i.step)} className="w-8 h-8 rounded-md border border-line flex items-center justify-center cursor-pointer"><Minus className="w-3.5 h-3.5" aria-hidden="true" /></button>
                    <span className="min-w-[4.5rem] text-center tabular-nums">{formatQty(i.quantity, i.unit_type)}</span>
                    <button type="button" aria-label={`Sumar ${i.name}`} disabled={i.quantity + i.step > i.max + 1e-9} onClick={() => setQty(i.variant_id, i.quantity + i.step)} className="w-8 h-8 rounded-md border border-line flex items-center justify-center disabled:opacity-30 cursor-pointer"><Plus className="w-3.5 h-3.5" aria-hidden="true" /></button>
                    <span className="text-xs text-fog ml-1">{money(i.unit_final)} c/u{i.tier_pct ? ` (−${i.tier_pct}%)` : ""}</span>
                    <button type="button" aria-label={`Quitar ${i.name}`} onClick={() => setQty(i.variant_id, 0)} className="ml-auto w-8 h-8 flex items-center justify-center text-fog hover:text-bad cursor-pointer"><Trash2 className="w-4 h-4" aria-hidden="true" /></button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="px-5 py-4 space-y-3 border-t border-line">
            <div className="flex items-center justify-between gap-3 text-sm">
              <label htmlFor="pos-disc" className="text-mist">Descuento $</label>
              <input id="pos-disc" type="number" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)} className="w-32 h-9 px-2 rounded-md border text-right" placeholder="0" />
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-mist">Total</span>
              <span className="font-display text-3xl font-bold tabular-nums">{money(total)}</span>
            </div>
            <div role="radiogroup" aria-label="Cómo paga" className="grid grid-cols-2 gap-2">
              {METHODS.map((m) => (
                <button key={m.id} type="button" role="radio" aria-checked={method === m.id} onClick={() => setMethod(m.id)} className={`h-10 rounded-md border text-sm cursor-pointer ${method === m.id ? "bg-brand text-night border-brand font-bold" : "border-line text-mist hover:text-snow"}`}>
                  {m.label}
                </button>
              ))}
            </div>
            {method === "cash_pickup" && priced.length > 0 && (
              <div className="flex items-center justify-between gap-3 text-sm">
                <label htmlFor="pos-recv" className="text-mist">Paga con $</label>
                <input id="pos-recv" type="number" min="0" value={received} onChange={(e) => setReceived(e.target.value)} className="w-32 h-9 px-2 rounded-md border text-right" />
              </div>
            )}
            {change !== null && (
              <p className={`m-0 text-right text-sm font-semibold ${change < 0 ? "text-bad" : "text-ok"}`}>
                {change < 0 ? `Faltan ${money(-change)}` : `Vuelto: ${money(change)}`}
              </p>
            )}
            <button type="button" disabled={busy || priced.length === 0} onClick={charge} className="w-full h-12 rounded-md bg-brand text-night font-bold text-base hover:bg-brand-strong disabled:opacity-50 cursor-pointer">
              {busy ? "Registrando…" : `Cobrar ${money(total)}`}
            </button>
          </div>
        </section>
      </div>

      <div role="status" aria-live="polite">
        {notice && (
          <div className={`flex flex-wrap items-center gap-3 px-4 py-3 rounded-md text-sm border ${notice.type === "error" ? "bg-bad/10 text-bad border-bad/30" : "bg-ok/10 text-ok border-ok/30"}`}>
            <span className="flex-1">{notice.text}</span>
            {notice.type === "ok" && lastSale && (
              <button type="button" onClick={() => printTicket(storeName, lastSale, lastSale.method)} className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md border border-ok/40 font-semibold cursor-pointer">
                <Printer className="w-4 h-4" aria-hidden="true" /> Imprimir ticket
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
