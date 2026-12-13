import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, Circle } from "lucide-react";
import api from "../../config/api.js";

const money = (n) =>
  `$ ${Math.round(Number(n) || 0).toLocaleString("es-AR")}`;

const STATUS = {
  pending: { label: "Nuevo", dot: "bg-brand" },
  paid: { label: "Pagado", dot: "bg-ok" },
  preparing: { label: "Preparando", dot: "bg-mist" },
};

const PAYMENT = {
  mercadopago: "Mercado Pago",
  transfer: "transferencia",
  cash_pickup: "efectivo", card: "tarjeta",
  whatsapp: "a coordinar",
};

const timeAgo = (iso) => {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
  if (mins < 60) return `hace ${mins} min`;
  const h = Math.round(mins / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
};

const todayLabel = () =>
  new Date().toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

function Card({ children, className = "" }) {
  return (
    <section
      className={`rounded-lg bg-panel border border-line ${className}`}
    >
      {children}
    </section>
  );
}

function SalesChart({ daily }) {
  const max = Math.max(...daily.map((d) => d.revenue), 1);
  const total = daily.reduce((a, d) => a + d.revenue, 0);
  const fmtDay = (d) =>
    new Date(`${d}T12:00:00`).toLocaleDateString("es-AR", {
      weekday: "short",
      day: "numeric",
    });
  return (
    <figure className="m-0 flex flex-col gap-2 min-w-0">
      <figcaption className="text-xs text-fog">
        Últimos 14 días · {money(total)}
      </figcaption>
      <div
        role="img"
        aria-label={`Ventas por día de los últimos 14 días. Total ${money(total)}.`}
        className="h-36 flex items-end gap-1.5"
      >
        {daily.map((d, i) => {
          const isToday = i === daily.length - 1;
          const h = d.revenue > 0 ? Math.max(4, (d.revenue / max) * 100) : 2;
          return (
            <div
              key={d.day}
              title={`${fmtDay(d.day)}: ${money(d.revenue)} · ${d.orders} pedidos`}
              className={`flex-1 rounded-t-sm ${isToday ? "bg-brand" : "bg-[#343949] hover:bg-[#4a5063]"}`}
              style={{ height: `${h}%` }}
            />
          );
        })}
      </div>
      <div className="flex justify-between text-[11px] text-fog">
        <span>{fmtDay(daily[0].day)}</span>
        <span>hoy</span>
      </div>
    </figure>
  );
}

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get("/admin/dashboard")
      .then((res) => setStats(res.data.data))
      .catch(() => setError("No pudimos cargar el resumen. Probá recargar la página."));
  }, []);

  if (error) {
    return <p className="text-sm text-bad">{error}</p>;
  }

  if (!stats) {
    return (
      <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Cargando resumen">
        <div className="h-56 rounded-lg bg-panel" />
        <div className="grid md:grid-cols-5 gap-4">
          <div className="md:col-span-3 h-64 rounded-lg bg-panel" />
          <div className="md:col-span-2 h-64 rounded-lg bg-panel" />
        </div>
      </div>
    );
  }

  const { orders, daily, toPrepare, lowStockItems, checklist } = stats;
  const pendingSteps = checklist.filter((c) => !c.done);
  const doneCount = checklist.length - pendingSteps.length;
  const lastWeek = orders.same_day_last_week_revenue;
  const delta =
    lastWeek > 0
      ? Math.round(((orders.today_revenue - lastWeek) / lastWeek) * 100)
      : null;

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm text-fog first-letter:uppercase">{todayLabel()}</p>
        <h1 className="sr-only">Inicio</h1>
      </div>

      {stats.plan?.status === "suspended" ? (
        <p role="alert" className="m-0 px-5 py-4 rounded-lg bg-bad/10 border border-bad/30 text-sm">
          <strong>Tu tienda está pausada</strong> y no se ve en internet. Escribinos para reactivarla: tus productos y pedidos siguen guardados.
        </p>
      ) : stats.plan?.days_left !== null && stats.plan?.days_left !== undefined && stats.plan.days_left <= 5 ? (
        <p className="m-0 px-5 py-4 rounded-lg bg-brand/10 border border-brand/30 text-sm">
          {stats.plan.days_left < 0
            ? <><strong>Tu abono venció</strong> el {new Date(`${stats.plan.paid_until}T12:00:00`).toLocaleDateString("es-AR", { day: "numeric", month: "long" })}. Escribinos para renovarlo y que tu tienda siga en línea.</>
            : <><strong>Tu abono vence {stats.plan.days_left === 0 ? "hoy" : `en ${stats.plan.days_left} ${stats.plan.days_left === 1 ? "día" : "días"}`}</strong>. Escribinos para renovarlo.</>}
        </p>
      ) : null}

      {pendingSteps.length > 0 && (
        <Card className="p-5 flex flex-col md:flex-row md:items-center gap-5">
          <div className="md:w-64 shrink-0">
            <h2 className="text-base font-semibold text-snow">
              Tu tienda está lista al {Math.round((doneCount / checklist.length) * 100)}%
            </h2>
            <div className="mt-3 h-1.5 rounded-full bg-line" aria-hidden="true">
              <div
                className="h-1.5 rounded-full bg-brand"
                style={{ width: `${(doneCount / checklist.length) * 100}%` }}
              />
            </div>
          </div>
          <ul className="flex-1 grid sm:grid-cols-2 gap-x-6 gap-y-1 m-0 p-0 list-none">
            {checklist.map((c) => (
              <li key={c.key}>
                {c.done ? (
                  <span className="flex items-center gap-2 py-1.5 text-sm text-fog line-through">
                    <Check className="w-4 h-4 text-ok" aria-hidden="true" />
                    {c.label}
                  </span>
                ) : (
                  <Link
                    to={c.to}
                    className="flex items-center gap-2 py-1.5 text-sm font-medium text-snow hover:text-brand"
                  >
                    <Circle className="w-4 h-4 text-fog" aria-hidden="true" />
                    {c.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="p-6 flex flex-wrap gap-x-10 gap-y-6">
        <div className="flex-[1_1_220px]">
          <h2 className="text-sm font-medium text-fog font-[family-name:var(--font-ui)]">
            Ventas de hoy
          </h2>
          <p className="mt-2 font-display text-5xl font-bold tracking-tight leading-none">
            {money(orders.today_revenue)}
          </p>
          {delta !== null ? (
            <p className={`mt-3 text-sm ${delta >= 0 ? "text-ok" : "text-bad"}`}>
              {delta >= 0 ? "↑" : "↓"} {Math.abs(delta)}% vs. el mismo día de la semana pasada
            </p>
          ) : (
            <p className="mt-3 text-sm text-fog">
              Sin ventas el mismo día de la semana pasada para comparar
            </p>
          )}
          <dl className="mt-5 flex gap-8 text-sm text-fog m-0">
            <div>
              <dd className="m-0 font-display text-xl font-semibold text-snow">
                {orders.today_orders}
              </dd>
              <dt>pedidos hoy</dt>
            </div>
            <div>
              <dd className="m-0 font-display text-xl font-semibold text-snow">
                {money(orders.avg_ticket_7d)}
              </dd>
              <dt>ticket promedio 7 días</dt>
            </div>
          </dl>
        </div>
        <div className="flex-[2_1_380px] min-w-0">
          <SalesChart daily={daily} />
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 items-start">
        <Card className="lg:col-span-3">
          <div className="flex items-center justify-between px-5 py-4 border-b border-line">
            <h2 className="text-[15px] font-semibold">
              Para preparar · {orders.to_prepare}
            </h2>
            <Link to="/admin/orders" className="inline-flex items-center gap-1 text-sm font-bold text-brand hover:text-brand-strong">
              Ver pedidos <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
          {toPrepare.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-fog">
              No hay pedidos pendientes. Los nuevos aparecen acá apenas entran.
            </p>
          ) : (
            <ul className="m-0 p-0 list-none">
              {toPrepare.map((o) => {
                const st = STATUS[o.status] || STATUS.pending;
                return (
                  <li key={o.id} className="border-b border-line-soft last:border-0">
                    <Link
                      to="/admin/orders"
                      className="flex items-center gap-4 px-5 py-3 text-sm hover:bg-raised"
                    >
                      <span className={`w-2 h-2 rounded-full shrink-0 ${st.dot}`} aria-hidden="true" />
                      <span className="flex-1 min-w-0 truncate">
                        <strong className="font-bold">{o.customer_name}</strong>{" "}
                        <span className="text-fog">
                          · {st.label} · {o.delivery_type === "pickup" ? "retira" : "envío"} · {PAYMENT[o.payment_method] || o.payment_method} · {timeAgo(o.created_at)}
                        </span>
                      </span>
                      <span className="font-display font-semibold tabular-nums">
                        {money(o.total_amount)}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="lg:col-span-2 p-5">
          <h2 className="text-[15px] font-semibold mb-2">Por reponer</h2>
          {lowStockItems.length === 0 ? (
            <p className="py-6 text-sm text-fog">
              Todo tu stock está por encima del mínimo que configuraste.
            </p>
          ) : (
            <ul className="m-0 p-0 list-none">
              {lowStockItems.map((item) => (
                <li
                  key={item.variant_id}
                  className="flex items-center justify-between gap-3 py-2.5 border-b border-line-soft last:border-0 text-sm"
                >
                  <span className="min-w-0">
                    <span className="block truncate">{item.product_name}</span>
                    <span className="block text-xs text-fog truncate">{item.attribute_value}</span>
                  </span>
                  <span className={`font-bold tabular-nums shrink-0 ${Number(item.stock) <= 0 ? "text-bad" : "text-brand"}`}>
                    {Number(item.stock) <= 0
                      ? "Sin stock"
                      : `${Number(item.stock).toLocaleString("es-AR")} ${item.unit_type === "unidad" ? "u." : item.unit_type}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link to="/admin/products" className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-brand hover:text-brand-strong">
            Ir a productos <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </Card>
      </div>
    </div>
  );
}
