import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Check, MessageCircle, RefreshCw } from "lucide-react";
import api from "../../config/api.js";
import { useStore } from "../../context/StoreContext.jsx";
import { formatQty, money } from "../../utils/units.js";

const PAYMENT = {
  mercadopago: "Mercado Pago",
  transfer: "Transferencia",
  cash_pickup: "Efectivo", card: "Tarjeta",
  whatsapp: "A coordinar",
};
const CARRIER = { andreani: "Andreani", correo_argentino: "Correo Argentino", propio: "Envío propio" };
const TRACK_URL = {
  andreani: (c) => `https://www.andreani.com/#!/informacionEnvio/${encodeURIComponent(c)}`,
  correo_argentino: () => "https://www.correoargentino.com.ar/formularios/e-commerce",
};

const stepsFor = (order) => [
  { key: "pending", label: "Recibido" },
  { key: "paid", label: order.payment_method === "cash_pickup" ? "Confirmado" : "Pagado" },
  { key: "preparing", label: "En preparación" },
  { key: "completed", label: order.delivery_type === "pickup" ? "Retirado" : "Entregado" },
];
const ORDER = ["pending", "paid", "preparing", "completed"];

export default function OrderTracking() {
  const { slug, token } = useParams();
  const { store } = useStore() || {};
  const settings = store || {};
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const [loadedTick, setLoadedTick] = useState(-1);

  useEffect(() => {
    let cancelled = false;
    api
      .get(`/public/${slug}/track/${token}`)
      .then((res) => !cancelled && (setOrder(res.data.data), setError("")))
      .catch((err) => !cancelled && setError(err.response?.status === 404 ? "No encontramos ese pedido. Revisá que el link esté completo." : "No pudimos cargar el pedido. Probá de nuevo en un momento."))
      .finally(() => !cancelled && setLoadedTick(tick));
    return () => {
      cancelled = true;
    };
  }, [slug, token, tick]);

  // Se actualiza solo cada minuto mientras la página está abierta
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60000);
    return () => clearInterval(id);
  }, []);

  const loading = loadedTick !== tick;

  if (error && !order) {
    return (
      <div className="max-w-xl mx-auto px-5 py-20 text-center">
        <p className="font-heading text-2xl font-bold">{error}</p>
        <Link to={`/t/${slug}`} className="mt-6 inline-flex h-11 px-5 items-center rounded-full text-white text-sm font-bold" style={{ backgroundColor: "var(--color-primary, #111827)" }}>
          Ir a la tienda
        </Link>
      </div>
    );
  }
  if (!order) {
    return <div className="max-w-xl mx-auto px-5 py-20 animate-pulse" aria-busy="true" aria-label="Cargando pedido"><div className="h-40 rounded-md" style={{ backgroundColor: "var(--color-surface, #F1F5F9)" }} /></div>;
  }

  const cancelled = order.status === "cancelled";
  const current = ORDER.indexOf(order.status);
  const steps = stepsFor(order);
  const waPhone = String(settings.whatsapp_number || "").replace(/\D/g, "");
  const waText = encodeURIComponent(`Hola ${settings.name || ""}, te consulto por mi pedido #${order.order_number}.`);
  const awaitingTransfer = order.payment_method === "transfer" && order.status === "pending";
  const trackUrl = order.shipping_tracking_code && TRACK_URL[order.shipping_carrier]?.(order.shipping_tracking_code);

  return (
    <div className="max-w-2xl mx-auto px-5 sm:px-8 py-10 sm:py-14 space-y-8">
      <div>
        <p className="m-0 text-sm opacity-70">Pedido #{order.order_number} · {new Date(order.created_at).toLocaleDateString("es-AR", { day: "numeric", month: "long" })}</p>
        <h1 className="mt-2 font-heading text-4xl font-bold tracking-tight leading-tight">
          {cancelled ? "Este pedido se canceló" : `Hola ${order.customer_first_name}, ${order.status === "completed" ? "¡tu pedido ya está en tus manos!" : "así va tu pedido"}`}
        </h1>
      </div>

      {!cancelled && (
        <ol className="m-0 p-0 list-none grid grid-cols-4 gap-2" aria-label="Estado del pedido">
          {steps.map((s, i) => {
            const done = i <= current;
            return (
              <li key={s.key} aria-current={i === current ? "step" : undefined} className="flex flex-col gap-2">
                <span className="h-1.5 rounded-full" style={{ backgroundColor: done ? "var(--color-primary, #111827)" : "color-mix(in srgb, currentColor 15%, transparent)" }} />
                <span className={`text-xs sm:text-sm ${done ? "font-bold" : "opacity-50"}`}>
                  {done && <Check className="inline w-3.5 h-3.5 mr-1 -mt-0.5" aria-hidden="true" />}
                  {s.label}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {awaitingTransfer && (settings.transfer_alias || settings.transfer_cbu) && (
        <section className="p-5 rounded-md border border-current/15 space-y-1 text-sm">
          <h2 className="font-heading text-base font-bold mb-2">Falta tu transferencia</h2>
          {settings.transfer_holder && <p className="m-0">Titular: {settings.transfer_holder}</p>}
          {settings.transfer_alias && <p className="m-0">Alias: <strong className="select-all">{settings.transfer_alias}</strong></p>}
          {settings.transfer_cbu && <p className="m-0">CBU/CVU: <strong className="select-all">{settings.transfer_cbu}</strong></p>}
          <p className="m-0 pt-2 font-bold">Monto: {money(order.total_amount)}</p>
        </section>
      )}

      {order.shipping_tracking_code && (
        <section className="p-5 rounded-md border border-current/15 text-sm">
          <h2 className="font-heading text-base font-bold">Envío con {CARRIER[order.shipping_carrier] || "el correo"}</h2>
          <p className="m-0 mt-1">Código de seguimiento: <strong className="select-all">{order.shipping_tracking_code}</strong></p>
          {trackUrl && (
            <a href={trackUrl} target="_blank" rel="noreferrer" className="inline-block mt-2 font-semibold underline underline-offset-2">
              Ver en la web de {CARRIER[order.shipping_carrier]}
            </a>
          )}
        </section>
      )}

      <section aria-label="Detalle del pedido" className="text-sm">
        <ul className="m-0 p-0 list-none border-t border-current/15">
          {order.items.map((i, idx) => (
            <li key={idx} className="flex justify-between gap-4 py-3 border-b border-current/10">
              <span>
                {formatQty(i.quantity, i.unit_type)} · {i.product_name_snapshot} <span className="opacity-60">({i.variant_label_snapshot})</span>
              </span>
              <span className="tabular-nums">{money(i.subtotal)}</span>
            </li>
          ))}
        </ul>
        <dl className="m-0 mt-3 space-y-1">
          {Number(order.discount_amount) > 0 && <div className="flex justify-between"><dt>Descuento {order.coupon_code}</dt><dd className="m-0">− {money(order.discount_amount)}</dd></div>}
          {Number(order.shipping_cost) > 0 && <div className="flex justify-between"><dt>Envío</dt><dd className="m-0">{money(order.shipping_cost)}</dd></div>}
          <div className="flex justify-between font-bold text-base pt-1"><dt>Total</dt><dd className="m-0 tabular-nums">{money(order.total_amount)}</dd></div>
          <div className="flex justify-between opacity-70"><dt>Pago</dt><dd className="m-0">{PAYMENT[order.payment_method] || order.payment_method}</dd></div>
          <div className="flex justify-between opacity-70"><dt>Entrega</dt><dd className="m-0">{order.delivery_type === "pickup" ? "Retiro en el local" : "Envío a domicilio"}</dd></div>
        </dl>
      </section>

      <div className="flex flex-wrap gap-3">
        {waPhone && (
          <a href={`https://wa.me/${waPhone}?text=${waText}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 h-11 px-5 rounded-full text-white text-sm font-bold" style={{ backgroundColor: "var(--color-primary, #111827)" }}>
            <MessageCircle className="w-4 h-4" aria-hidden="true" /> Consultar por WhatsApp
          </a>
        )}
        <button type="button" onClick={() => setTick((t) => t + 1)} disabled={loading} className="inline-flex items-center gap-2 h-11 px-5 rounded-full border border-current/20 text-sm font-semibold disabled:opacity-50 cursor-pointer">
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" /> Actualizar
        </button>
      </div>
      <p className="m-0 text-xs opacity-60">Guardá este link: es privado y te muestra el estado de tu pedido en todo momento.</p>
    </div>
  );
}
