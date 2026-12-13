import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import api from "../../config/api.js";
import { formatQty, money } from "../../utils/units.js";

const RANGES = [
  { days: 7, label: "7 días" },
  { days: 30, label: "30 días" },
  { days: 90, label: "90 días" },
  { days: 365, label: "12 meses" },
];
const PAYMENT = { mercadopago: "Mercado Pago", transfer: "Transferencia", cash_pickup: "Efectivo", card: "Tarjeta", whatsapp: "A coordinar" };

const pctChange = (cur, prev) => (prev > 0 ? Math.round(((cur - prev) / prev) * 100) : null);

function Delta({ cur, prev }) {
  const d = pctChange(cur, prev);
  if (d === null) return <span className="text-xs text-fog">sin datos del período anterior</span>;
  return <span className={`text-xs ${d >= 0 ? "text-ok" : "text-bad"}`}>{d >= 0 ? "↑" : "↓"} {Math.abs(d)}% vs. período anterior</span>;
}

function Bars({ series, days }) {
  // Completa los días sin ventas para que el gráfico no engañe
  const map = new Map(series.map((s) => [s.day, s]));
  const today = new Date();
  const points = [];
  const step = days > 90 ? 7 : 1; // 12 meses: agrupado por semana
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = d.toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
    const v = map.get(key)?.revenue || 0;
    if (step === 1 || points.length === 0 || (days - 1 - i) % step === 0) points.push({ key, revenue: v });
    else points[points.length - 1].revenue += v;
  }
  const max = Math.max(...points.map((p) => p.revenue), 1);
  return (
    <div role="img" aria-label={`Ventas ${step === 7 ? "por semana" : "por día"} del período`} className="h-40 flex items-end gap-[3px]">
      {points.map((p) => (
        <div key={p.key} title={`${p.key}: ${money(p.revenue)}`} className="flex-1 rounded-t-sm bg-[#343949] hover:bg-brand" style={{ height: `${p.revenue > 0 ? Math.max(3, (p.revenue / max) * 100) : 1.5}%` }} />
      ))}
    </div>
  );
}

export default function Reports() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [loadedDays, setLoadedDays] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    api
      .get("/admin/reports", { params: { days } })
      .then((r) => !cancelled && (setData(r.data.data), setError("")))
      .catch(() => !cancelled && setError("No pudimos cargar los reportes."))
      .finally(() => !cancelled && setLoadedDays(days));
    return () => {
      cancelled = true;
    };
  }, [days]);

  const exportOrders = async () => {
    const res = await api.get("/admin/reports/orders.csv", { params: { days }, responseType: "blob" });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pedidos-ultimos-${days}-dias.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const t = data?.totals;
  const loading = loadedDays !== days;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Reportes</h1>
        <div className="flex flex-wrap gap-2">
          <div role="group" aria-label="Período" className="flex rounded-md border border-line overflow-hidden">
            {RANGES.map((r) => (
              <button key={r.days} type="button" aria-pressed={days === r.days} onClick={() => setDays(r.days)} className={`h-10 px-3 text-sm cursor-pointer ${days === r.days ? "bg-brand text-night font-bold" : "text-mist hover:bg-panel"}`}>
                {r.label}
              </button>
            ))}
          </div>
          <button type="button" onClick={exportOrders} className="inline-flex items-center gap-2 h-10 px-3 rounded-md border border-line text-sm font-medium hover:bg-panel cursor-pointer">
            <Download className="w-4 h-4" aria-hidden="true" /> Pedidos en Excel
          </button>
        </div>
      </div>

      {error && <p className="text-bad text-sm">{error}</p>}
      {!data ? (
        <div className="h-64 rounded-lg bg-panel animate-pulse" aria-busy="true" aria-label="Cargando reportes" />
      ) : (
        <div className={`space-y-5 ${loading ? "opacity-60" : ""}`}>
          <section aria-label="Resumen" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: "Ventas", value: money(t.revenue), delta: <Delta cur={t.revenue} prev={t.prev_revenue} /> },
              { label: "Pedidos", value: t.orders, delta: <Delta cur={t.orders} prev={t.prev_orders} /> },
              { label: "Ticket promedio", value: money(t.avg_ticket) },
              { label: "Clientes", value: t.customers, note: t.customers ? `${t.returning_customers} volvieron a comprar` : null },
            ].map((k) => (
              <div key={k.label} className="p-5 rounded-lg bg-panel border border-line">
                <span className="block text-sm text-fog">{k.label}</span>
                <span className="block mt-2 font-display text-3xl font-bold tracking-tight">{k.value}</span>
                <span className="block mt-1">{k.delta || <span className="text-xs text-fog">{k.note}</span>}</span>
              </div>
            ))}
          </section>

          <section className="p-5 rounded-lg bg-panel border border-line">
            <h2 className="text-[15px] font-semibold mb-4">Ventas {days > 90 ? "por semana" : "por día"}</h2>
            <Bars series={data.series} days={days} />
            {t.cancelled > 0 && <p className="mt-3 mb-0 text-xs text-fog">No incluye {t.cancelled} {t.cancelled === 1 ? "pedido cancelado" : "pedidos cancelados"}.</p>}
          </section>

          <div className="grid lg:grid-cols-2 gap-5 items-start">
            <section className="rounded-lg bg-panel border border-line">
              <h2 className="text-[15px] font-semibold px-5 py-4 border-b border-line">Productos más vendidos</h2>
              {data.top_products.length === 0 ? <p className="px-5 py-8 text-sm text-fog">Sin ventas en el período.</p> : (
                <ol className="m-0 p-0 list-none">
                  {data.top_products.map((p, i) => (
                    <li key={p.product_id} className="flex items-center gap-3 px-5 py-2.5 border-b border-line-soft last:border-0 text-sm">
                      <span className="w-5 text-fog tabular-nums">{i + 1}</span>
                      <span className="flex-1 min-w-0 truncate">{p.name}</span>
                      <span className="text-fog tabular-nums">{formatQty(p.quantity, p.unit_type)}</span>
                      <span className="w-28 text-right font-semibold tabular-nums">{money(p.revenue)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            <section className="rounded-lg bg-panel border border-line">
              <h2 className="text-[15px] font-semibold px-5 py-4 border-b border-line">Clientes que más compraron</h2>
              {data.top_customers.length === 0 ? <p className="px-5 py-8 text-sm text-fog">Sin ventas en el período.</p> : (
                <ol className="m-0 p-0 list-none">
                  {data.top_customers.map((c) => (
                    <li key={c.phone} className="flex items-center gap-3 px-5 py-2.5 border-b border-line-soft last:border-0 text-sm">
                      <span className="flex-1 min-w-0">
                        <span className="block truncate">{c.name}</span>
                        <a href={`https://wa.me/${String(c.phone).replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className="text-xs text-fog hover:text-brand">{c.phone}</a>
                      </span>
                      <span className="text-fog text-xs">{c.orders} {c.orders === 1 ? "pedido" : "pedidos"}</span>
                      <span className="w-28 text-right font-semibold tabular-nums">{money(c.revenue)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          <div className="grid sm:grid-cols-2 gap-5">
            {[
              { title: "Cómo te pagan", rows: data.by_payment.map((r) => ({ k: PAYMENT[r.method] || r.method, ...r })) },
              { title: "Cómo entregás", rows: data.by_delivery.map((r) => ({ k: r.type === "pickup" ? "Retiro en el local" : "Envío", ...r })) },
            ].map((block) => (
              <section key={block.title} className="p-5 rounded-lg bg-panel border border-line">
                <h2 className="text-[15px] font-semibold mb-3">{block.title}</h2>
                {block.rows.length === 0 ? <p className="m-0 text-sm text-fog">Sin datos.</p> : block.rows.map((r) => {
                  const share = t.revenue > 0 ? Math.round((r.revenue / t.revenue) * 100) : 0;
                  return (
                    <div key={r.k} className="mb-3 last:mb-0">
                      <div className="flex justify-between text-sm"><span>{r.k}</span><span className="tabular-nums">{money(r.revenue)} · {share}%</span></div>
                      <div className="mt-1 h-1.5 rounded-full bg-line" aria-hidden="true"><div className="h-1.5 rounded-full bg-brand" style={{ width: `${share}%` }} /></div>
                    </div>
                  );
                })}
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
