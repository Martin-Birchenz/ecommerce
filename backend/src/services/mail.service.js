/**
 * Envío de mails transaccionales.
 *
 * - Proveedor: Resend (https://resend.com), por su API HTTP, sin dependencias.
 *   Variables: RESEND_API_KEY y MAIL_FROM (ej. "MB Software <pedidos@tudominio.com>";
 *   el dominio tiene que estar verificado en Resend).
 * - Sin RESEND_API_KEY no se envía nada: se avisa una vez en el log.
 * - MAIL_TRANSPORT=memory guarda los mails en `outbox` (para los tests).
 *
 * Un fallo de mail nunca rompe una compra: quien llama lo hace en segundo plano.
 */
const pool = require("../config/db.js");
const { escapeHtml: e } = require("../utils/http.js");

const outbox = [];
let warnedDisabled = false;

const money = (n) => `$ ${Number(n || 0).toLocaleString("es-AR", { maximumFractionDigits: 2 })}`;
const qty = (n) => Number(n).toLocaleString("es-AR", { maximumFractionDigits: 3 });
const UNIT = { unidad: "u.", kg: "kg", "100g": "× 100 g", litro: "l", metro: "m", paquete: "paq." };
const PAYMENT = { mercadopago: "Mercado Pago", transfer: "Transferencia", cash_pickup: "Efectivo", whatsapp: "A coordinar" };

const frontendBase = () => (process.env.FRONTEND_URL || "").replace(/\/$/, "");

const send = async ({ to, subject, html, text, replyTo }) => {
  const recipients = [].concat(to).filter(Boolean);
  if (recipients.length === 0) return { skipped: "sin destinatarios" };

  if (process.env.MAIL_TRANSPORT === "memory") {
    outbox.push({ to: recipients, subject, html, text, replyTo });
    return { id: `memory-${outbox.length}` };
  }

  if (!process.env.RESEND_API_KEY || !process.env.MAIL_FROM) {
    if (!warnedDisabled) {
      console.warn("[mail] RESEND_API_KEY o MAIL_FROM sin configurar: los avisos por mail están desactivados.");
      warnedDisabled = true;
    }
    return { skipped: "desactivado" };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.MAIL_FROM,
      to: recipients,
      subject,
      html,
      text,
      ...(replyTo ? { reply_to: replyTo } : {}),
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`Resend respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }
  return res.json();
};

const layout = (title, body) => `<!doctype html><html lang="es"><body style="margin:0;background:#f4f4f2;font-family:Arial,Helvetica,sans-serif;color:#111214">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:6px">
<tr><td style="padding:28px 28px 8px"><h1 style="margin:0;font-size:22px;line-height:1.25">${title}</h1></td></tr>
<tr><td style="padding:8px 28px 28px;font-size:15px;line-height:1.5">${body}</td></tr>
</table></td></tr></table></body></html>`;

const itemsTable = (items, order) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:16px 0;border-top:1px solid #e5e5e2">
${items
  .map(
    (i) => `<tr><td style="padding:8px 0;border-bottom:1px solid #e5e5e2">${e(qty(i.quantity))} ${e(UNIT[i.unit_type] || "u.")} · ${e(i.product_name_snapshot)} <span style="color:#6a6c72">(${e(i.variant_label_snapshot)})</span></td>
<td align="right" style="padding:8px 0;border-bottom:1px solid #e5e5e2;white-space:nowrap">${money(i.subtotal)}</td></tr>`,
  )
  .join("")}
${Number(order.discount_amount) > 0 ? `<tr><td style="padding:6px 0">Descuento ${e(order.coupon_code || "")}</td><td align="right">− ${money(order.discount_amount)}</td></tr>` : ""}
${Number(order.shipping_cost) > 0 ? `<tr><td style="padding:6px 0">Envío</td><td align="right">${money(order.shipping_cost)}</td></tr>` : ""}
<tr><td style="padding:10px 0;font-weight:bold">Total</td><td align="right" style="padding:10px 0;font-weight:bold">${money(order.total_amount)}</td></tr>
</table>`;

const loadOrder = async (storeId, orderId) => {
  const [[order]] = await pool.query(
    `SELECT o.*, s.name AS store_name, s.slug AS store_slug, s.email AS store_email, s.whatsapp_number
     FROM orders o INNER JOIN stores s ON s.id = o.store_id
     WHERE o.id = ? AND o.store_id = ?`,
    [orderId, storeId],
  );
  if (!order) return null;
  const [items] = await pool.query(
    `SELECT oi.*, p.unit_type FROM order_items oi
     LEFT JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id = ?`,
    [orderId],
  );
  return { order, items };
};

const storeRecipients = async (storeId, storeEmail) => {
  const [admins] = await pool.query(
    "SELECT email FROM users WHERE store_id = ? AND role = 'store_admin' AND is_active = 1",
    [storeId],
  );
  return [...new Set([storeEmail, ...admins.map((a) => a.email)].filter(Boolean))];
};

const MailService = {
  send,
  outbox,
  layout,
  storeRecipients,

  trackingUrl: (slug, token) => (token ? `${frontendBase()}/t/${slug}/pedido/${token}` : null),

  /** Aviso al comercio y, si dejó email, confirmación al cliente. */
  notifyNewOrder: async (storeId, orderId) => {
    const data = await loadOrder(storeId, orderId);
    if (!data) return;
    const { order, items } = data;
    const delivery = order.delivery_method === "pickup" ? "Retira en el local" : `Envío a ${order.delivery_address || "domicilio"}`;
    const panelUrl = `${frontendBase()}/admin/orders?q=${encodeURIComponent(order.order_number)}`;
    const trackUrl = MailService.trackingUrl(order.store_slug, order.public_token);

    const toStore = await storeRecipients(storeId, order.store_email);
    await send({
      to: toStore,
      subject: `Nuevo pedido #${order.order_number} · ${money(order.total_amount)}`,
      replyTo: order.customer_email || undefined,
      html: layout(
        `Nuevo pedido de ${e(order.customer_name)}`,
        `<p style="margin:0 0 4px"><strong>#${e(order.order_number)}</strong> · ${e(PAYMENT[order.payment_method] || order.payment_method)} · ${e(delivery)}</p>
         <p style="margin:0">Teléfono: <a href="https://wa.me/${e(String(order.customer_phone).replace(/\D/g, ""))}">${e(order.customer_phone)}</a></p>
         ${order.customer_notes ? `<p style="margin:12px 0 0;padding:10px;background:#f4f4f2">Nota: ${e(order.customer_notes)}</p>` : ""}
         ${itemsTable(items, order)}
         <p style="margin:20px 0 0"><a href="${e(panelUrl)}" style="display:inline-block;background:#111214;color:#ffffff;padding:12px 18px;border-radius:999px;text-decoration:none;font-weight:bold">Ver en el panel</a></p>`,
      ),
      text: `Nuevo pedido #${order.order_number} de ${order.customer_name} por ${money(order.total_amount)}. ${delivery}. Ver: ${panelUrl}`,
    });

    if (order.customer_email && trackUrl) {
      await send({
        to: order.customer_email,
        subject: `Recibimos tu pedido #${order.order_number} · ${order.store_name}`,
        html: layout(
          `¡Gracias por tu compra, ${e(order.customer_name.split(" ")[0])}!`,
          `<p style="margin:0">${e(order.store_name)} recibió tu pedido <strong>#${e(order.order_number)}</strong>.</p>
           ${itemsTable(items, order)}
           <p style="margin:20px 0 0"><a href="${e(trackUrl)}" style="display:inline-block;background:#111214;color:#ffffff;padding:12px 18px;border-radius:999px;text-decoration:none;font-weight:bold">Seguir mi pedido</a></p>`,
        ),
        text: `Recibimos tu pedido #${order.order_number}. Seguilo acá: ${trackUrl}`,
      });
    }
  },
};

module.exports = MailService;
