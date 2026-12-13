import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Printer, Truck, Search, ChevronLeft, ChevronRight } from "lucide-react";
import api from "../../config/api.js";
import { escapeHtml } from "../../utils/escapeHtml.js";

const STATUS = {
  pending: { label: "Nuevo", dot: "bg-brand" },
  paid: { label: "Pagado", dot: "bg-ok" },
  preparing: { label: "Preparando", dot: "bg-mist" },
  completed: { label: "Entregado", dot: "bg-fog" },
  cancelled: { label: "Cancelado", dot: "bg-bad" },
};
const TABS = ["all", "pending", "paid", "preparing", "completed", "cancelled"];

const PAYMENT = {
  mercadopago: "Mercado Pago",
  transfer: "Transferencia",
  cash_pickup: "Efectivo", card: "Tarjeta",
  whatsapp: "A coordinar",
};

const CARRIERS = {
  propio: "Envío propio",
  andreani: "Andreani",
  correo_argentino: "Correo Argentino",
};

const money = (n) => `$ ${Number(n || 0).toLocaleString("es-AR")}`;
const qty = (n) => Number(n).toLocaleString("es-AR", { maximumFractionDigits: 3 });
const when = (iso) =>
  new Date(iso).toLocaleString("es-AR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

function printOrderTicket(order) {
  const win = window.open("", "_blank", "width=380,height=650");
  if (!win) return false;
  const e = escapeHtml;
  const itemsHtml = order.items
    .map(
      (i) => `<tr><td style="padding:4px 0;">${qty(i.quantity)} x ${e(i.product_name_snapshot)} (${e(i.variant_label_snapshot)})</td><td style="text-align:right;padding:4px 0;">${money(i.subtotal)}</td></tr>`,
    )
    .join("");
  win.document.write(`<html><head><title>Comanda #${e(order.order_number)}</title>
    <style>body{font-family:monospace;width:300px;margin:0 auto;padding:12px;font-size:12px;color:#000}h2{margin:0 0 4px;font-size:16px;text-align:center}p{margin:3px 0}hr{border:none;border-top:1px dashed #000;margin:8px 0}table{width:100%;border-collapse:collapse}</style></head><body>
    <h2>COMANDA DE PEDIDO</h2>
    <p style="text-align:center;"><strong>#${e(order.order_number)}</strong></p>
    <p style="text-align:center;">${e(new Date(order.created_at).toLocaleString("es-AR"))}</p><hr/>
    <p><strong>Cliente:</strong> ${e(order.customer_name)}</p>
    <p><strong>Tel:</strong> ${e(order.customer_phone)}</p>
    <p><strong>Entrega:</strong> ${order.delivery_type === "delivery" ? `Envío: ${e(order.shipping_address || "")}` : "Retiro en local"}</p>
    ${order.shipping_tracking_code ? `<p><strong>Seguimiento:</strong> ${e(order.shipping_tracking_code)}</p>` : ""}
    ${order.shipping_notes ? `<p><strong>Notas:</strong> ${e(order.shipping_notes)}</p>` : ""}
    <p><strong>Pago:</strong> ${e(PAYMENT[order.payment_method] || order.payment_method)}</p><hr/>
    <table>${itemsHtml}</table><hr/>
    ${Number(order.discount_amount) > 0 ? `<p style="text-align:right;">Descuento (${e(order.coupon_code)}): -${money(order.discount_amount)}</p>` : ""}
    ${Number(order.shipping_cost) > 0 ? `<p style="text-align:right;">Envío: ${money(order.shipping_cost)}</p>` : ""}
    <p style="text-align:right;font-size:15px;"><strong>TOTAL: ${money(order.total_amount)}</strong></p><hr/>
    <p style="text-align:center;">¡Gracias por su compra!</p>
    <script>window.onload=function(){window.print();window.close();};</script></body></html>`);
  win.document.close();
  return true;
}

function OrderRow({ order, onStatus, onLabel, onTracking, busy }) {
  const st = STATUS[order.status] || STATUS.pending;
  const isDelivery = order.delivery_type === "delivery";
  const isCancelled = order.status === "cancelled";
  const [carrier, setCarrier] = useState(order.shipping_carrier || "propio");
  const [tracking, setTracking] = useState(order.shipping_tracking_code || "");

  return (
    <li className="rounded-lg bg-panel border border-line">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4">
        <div className="flex-[1_1_260px] min-w-0">
          <div className="flex items-center gap-2 text-sm">
            <span className={`w-2 h-2 rounded-full ${st.dot}`} aria-hidden="true" />
            <span className="font-bold">{st.label}</span>
            {order.channel === "counter" && <span className="px-1.5 py-0.5 rounded bg-raised text-xs text-mist">Mostrador</span>}
            <span className="text-fog">· #{order.order_number} · {when(order.created_at)}</span>
          </div>
          <p className="mt-1.5 text-[15px]">
            <strong className="font-bold">{order.customer_name}</strong>{" "}
            {order.customer_phone && (
              <a href={`https://wa.me/${String(order.customer_phone).replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className="text-fog hover:text-brand">
                {order.customer_phone}
              </a>
            )}
          </p>
          <p className="mt-0.5 text-sm text-mist truncate">
            {isDelivery ? `Envío · ${order.shipping_address || "sin dirección"}` : "Retira en el local"} · {PAYMENT[order.payment_method] || order.payment_method}
          </p>
        </div>

        <span className="font-display text-xl font-semibold tabular-nums">
          {money(order.total_amount)}
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor={`st-${order.id}`}>Estado del pedido {order.order_number}</label>
          <select
            id={`st-${order.id}`}
            value={order.status}
            disabled={isCancelled || busy}
            title={isCancelled ? "Un pedido cancelado no se reactiva: su stock ya se devolvió" : undefined}
            onChange={(e) => onStatus(order, e.target.value)}
            className="h-10 w-40 px-3 rounded-md bg-raised border border-line text-sm font-semibold text-snow disabled:opacity-60"
          >
            <option value="pending">Nuevo</option>
            <option value="paid">Pagado</option>
            <option value="preparing">Preparando</option>
            <option value="completed">Entregado</option>
            <option value="cancelled">{isCancelled ? "Cancelado" : "Cancelar (devuelve stock)"}</option>
          </select>
          <button
            type="button"
            onClick={() => onStatus(order, "print")}
            className="inline-flex items-center gap-2 h-10 px-3 rounded-md border border-line text-sm font-medium text-mist hover:text-snow hover:bg-raised cursor-pointer"
          >
            <Printer className="w-4 h-4" aria-hidden="true" /> Comanda
          </button>
        </div>
      </div>

      <details className="border-t border-line-soft group">
        <summary className="px-5 py-2.5 text-sm text-fog cursor-pointer hover:text-snow select-none list-none flex items-center gap-2">
          <ChevronRight className="w-4 h-4 group-open:rotate-90 transition" aria-hidden="true" />
          {order.items.length} {order.items.length === 1 ? "producto" : "productos"}
          {order.shipping_notes ? " · tiene nota del cliente" : ""}
          {order.shipping_tracking_code ? ` · seguimiento ${order.shipping_tracking_code}` : ""}
        </summary>
        <div className="px-5 pb-5 grid gap-6 lg:grid-cols-2">
          <div className="text-sm">
            <ul className="m-0 p-0 list-none">
              {order.items.map((item) => (
                <li key={item.id} className="flex justify-between gap-4 py-1.5 border-b border-line-soft">
                  <span>
                    {qty(item.quantity)} × {item.product_name_snapshot}{" "}
                    <span className="text-fog">({item.variant_label_snapshot})</span>
                  </span>
                  <span className="tabular-nums">{money(item.subtotal)}</span>
                </li>
              ))}
            </ul>
            <dl className="m-0 mt-2 space-y-1 text-mist">
              {Number(order.discount_amount) > 0 && (
                <div className="flex justify-between"><dt>Cupón {order.coupon_code}</dt><dd className="m-0 text-ok">− {money(order.discount_amount)}</dd></div>
              )}
              {Number(order.shipping_cost) > 0 && (
                <div className="flex justify-between"><dt>Envío</dt><dd className="m-0">{money(order.shipping_cost)}</dd></div>
              )}
            </dl>
            {order.shipping_notes && (
              <p className="mt-3 p-3 rounded-md bg-raised text-mist">Nota del cliente: {order.shipping_notes}</p>
            )}
          </div>

          {isDelivery && !isCancelled && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold mb-2">Etiqueta de envío</h3>
                <div className="flex flex-wrap gap-2">
                  <label className="sr-only" htmlFor={`car-${order.id}`}>Transportista</label>
                  <select
                    id={`car-${order.id}`}
                    value={carrier}
                    onChange={(e) => setCarrier(e.target.value)}
                    className="h-10 px-3 rounded-md bg-raised border border-line text-sm text-snow"
                  >
                    {Object.entries(CARRIERS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onLabel(order, carrier)}
                    className="inline-flex items-center gap-2 h-10 px-4 rounded-md bg-brand text-night text-sm font-bold hover:bg-brand-strong disabled:opacity-60 cursor-pointer"
                  >
                    <Truck className="w-4 h-4" aria-hidden="true" />
                    {busy ? "Generando…" : order.shipping_carrier ? "Reimprimir etiqueta" : "Imprimir etiqueta"}
                  </button>
                </div>
              </div>
              {order.shipping_carrier && order.shipping_carrier !== "propio" && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    onTracking(order, tracking);
                  }}
                >
                  <label htmlFor={`trk-${order.id}`} className="block text-sm font-semibold mb-2">
                    Código de seguimiento de {CARRIERS[order.shipping_carrier]}
                  </label>
                  <div className="flex gap-2">
                    <input
                      id={`trk-${order.id}`}
                      value={tracking}
                      onChange={(e) => setTracking(e.target.value)}
                      placeholder="El que te dio el correo al despachar"
                      className="flex-1 min-w-0 h-10 px-3 rounded-md bg-raised border border-line text-sm text-snow placeholder:text-fog"
                    />
                    <button type="submit" disabled={busy} className="h-10 px-4 rounded-md border border-line text-sm font-semibold hover:bg-raised cursor-pointer disabled:opacity-60">
                      Guardar
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </details>
    </li>
  );
}

export default function Orders() {
  const [searchParams, setSearchParams] = useSearchParams();
  const status = TABS.includes(searchParams.get("estado")) ? searchParams.get("estado") : "all";
  const page = Math.max(1, Number(searchParams.get("pagina")) || 1);
  const q = searchParams.get("q") || "";

  const [query, setQuery] = useState(q);
  const [orders, setOrders] = useState([]);
  const [meta, setMeta] = useState(null);
  // Qué combinación de filtros está cargada; si no coincide con la actual, estamos cargando.
  const [loadedKey, setLoadedKey] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);
  const currentKey = `${status}|${page}|${q}|${reloadTick}`;
  const loading = loadedKey !== currentKey;
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState(null);

  const setParams = useCallback(
    (next) => {
      const merged = { estado: status, pagina: String(page), q, ...next };
      const clean = Object.fromEntries(
        Object.entries(merged).filter(([k, v]) => v && !(k === "estado" && v === "all") && !(k === "pagina" && v === "1")),
      );
      setSearchParams(clean, { replace: true });
    },
    [status, page, q, setSearchParams],
  );

  useEffect(() => {
    let cancelled = false;
    api
      .get("/admin/orders", { params: { status, page, q: q || undefined, page_size: 20 } })
      .then((res) => {
        if (cancelled) return;
        setOrders(res.data.data || []);
        setMeta(res.data.meta || null);
      })
      .catch(() => {
        if (!cancelled) setNotice({ type: "error", text: "No pudimos cargar los pedidos. Probá de nuevo." });
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(currentKey);
      });
    return () => {
      cancelled = true;
    };
  }, [status, page, q, currentKey]);

  const load = () => setReloadTick((n) => n + 1);

  // Búsqueda con una pequeña espera para no consultar en cada tecla
  useEffect(() => {
    if (query === q) return undefined;
    const t = setTimeout(() => setParams({ q: query, pagina: "1" }), 350);
    return () => clearTimeout(t);
  }, [query, q, setParams]);

  const flash = (type, text) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const handleStatus = async (order, value) => {
    if (value === "print") {
      if (!printOrderTicket(order)) flash("error", "Tu navegador bloqueó la ventana de impresión. Permití ventanas emergentes para este sitio.");
      return;
    }
    if (value === "cancelled" && !window.confirm(`¿Cancelar el pedido #${order.order_number}? El stock vuelve a sumarse y no se puede reactivar.`)) {
      return;
    }
    setBusyId(order.id);
    try {
      await api.patch(`/admin/orders/${order.id}/status`, { status: value });
      flash("ok", `Pedido #${order.order_number}: ${STATUS[value].label.toLowerCase()}`);
      load();
    } catch (err) {
      flash("error", err.response?.data?.message || "No se pudo cambiar el estado");
    } finally {
      setBusyId(null);
    }
  };

  const handleLabel = async (order, carrier) => {
    // La ventana se abre antes de esperar al servidor para que el navegador no la bloquee
    const win = window.open("", "_blank", "width=460,height=680");
    setBusyId(order.id);
    try {
      await api.post(`/admin/orders/${order.id}/shipping-label`, { carrier });
      const html = await api.get(`/admin/orders/${order.id}/shipping-label/print`, { responseType: "text" });
      if (win) {
        win.document.write(html.data);
        win.document.close();
      } else {
        flash("error", "Tu navegador bloqueó la ventana de impresión. Permití ventanas emergentes para este sitio.");
      }
      load();
    } catch (err) {
      if (win) win.close();
      flash("error", err.response?.data?.message || "No se pudo generar la etiqueta");
    } finally {
      setBusyId(null);
    }
  };

  const handleTracking = async (order, code) => {
    setBusyId(order.id);
    try {
      await api.patch(`/admin/orders/${order.id}/tracking`, {
        carrier: order.shipping_carrier,
        tracking_code: code.trim(),
      });
      flash("ok", "Código de seguimiento guardado");
      load();
    } catch (err) {
      flash("error", err.response?.data?.message || "No se pudo guardar el seguimiento");
    } finally {
      setBusyId(null);
    }
  };

  const counts = meta?.counts || {};

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Pedidos</h1>
        <label className="relative flex-[0_1_340px] min-w-[220px]">
          <span className="sr-only">Buscar pedidos</span>
          <Search className="w-4 h-4 text-fog absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por cliente, teléfono o número"
            className="w-full h-11 pl-10 pr-3 rounded-md bg-panel border border-line text-sm text-snow placeholder:text-fog outline-none focus:border-brand"
          />
        </label>
      </div>

      <nav aria-label="Filtrar por estado" className="flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((t) => {
          const active = t === status;
          return (
            <button
              key={t}
              type="button"
              aria-pressed={active}
              onClick={() => setParams({ estado: t, pagina: "1" })}
              className={`h-11 px-3 -mb-px border-b-2 text-sm whitespace-nowrap cursor-pointer ${active ? "border-brand text-snow font-bold" : "border-transparent text-fog hover:text-snow font-medium"}`}
            >
              {t === "all" ? "Todos" : STATUS[t].label}
              {meta && <span className="ml-1.5 text-fog font-normal tabular-nums">{counts[t] ?? 0}</span>}
            </button>
          );
        })}
      </nav>

      <div role="status" aria-live="polite" className="min-h-0">
        {notice && (
          <p className={`m-0 px-4 py-3 rounded-md text-sm ${notice.type === "error" ? "bg-bad/10 text-bad border border-bad/30" : "bg-ok/10 text-ok border border-ok/30"}`}>
            {notice.text}
          </p>
        )}
      </div>

      {loading && orders.length === 0 ? (
        <div className="space-y-3 animate-pulse" aria-busy="true" aria-label="Cargando pedidos">
          {[0, 1, 2].map((i) => <div key={i} className="h-28 rounded-lg bg-panel" />)}
        </div>
      ) : orders.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line p-12 text-center">
          <p className="text-base font-semibold">
            {q ? `Ningún pedido coincide con "${q}"` : status === "all" ? "Todavía no recibiste pedidos" : `No hay pedidos en "${STATUS[status].label}"`}
          </p>
          <p className="mt-1 text-sm text-fog">
            {q || status !== "all" ? "Probá con otro filtro o búsqueda." : "Compartí el link de tu tienda por WhatsApp o Instagram para recibir los primeros."}
          </p>
        </div>
      ) : (
        <ul className={`m-0 p-0 list-none space-y-3 ${loading ? "opacity-60" : ""}`}>
          {orders.map((o) => (
            <OrderRow
              key={`${o.id}-${o.status}-${o.shipping_carrier}-${o.shipping_tracking_code}`}
              order={o}
              busy={busyId === o.id}
              onStatus={handleStatus}
              onLabel={handleLabel}
              onTracking={handleTracking}
            />
          ))}
        </ul>
      )}

      {meta && meta.pages > 1 && (
        <nav aria-label="Páginas" className="flex items-center justify-between gap-3 pt-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setParams({ pagina: String(page - 1) })}
            className="inline-flex items-center gap-1 h-10 px-3 rounded-md border border-line text-sm font-medium disabled:opacity-40 hover:bg-panel cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" /> Anterior
          </button>
          <span className="text-sm text-fog">
            Página {page} de {meta.pages} · {meta.total} pedidos
          </span>
          <button
            type="button"
            disabled={page >= meta.pages}
            onClick={() => setParams({ pagina: String(page + 1) })}
            className="inline-flex items-center gap-1 h-10 px-3 rounded-md border border-line text-sm font-medium disabled:opacity-40 hover:bg-panel cursor-pointer"
          >
            Siguiente <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </nav>
      )}
    </div>
  );
}
