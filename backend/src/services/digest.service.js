/**
 * Resumen semanal por mail para el dueño: ventas de la semana contra la anterior,
 * productos estrella y qué conviene reponer según el ritmo de venta.
 * Se envía los lunes desde las 9 (hora argentina), una sola vez por tienda y semana
 * (la tabla weekly_digests lo garantiza aunque haya reinicios o varias instancias).
 */
const pool = require("../config/db.js");
const MailService = require("./mail.service.js");
const { escapeHtml: e } = require("../utils/http.js");

const money = (n) => `$ ${Math.round(Number(n) || 0).toLocaleString("es-AR")}`;
const qty = (n, unit) => `${Number(n).toLocaleString("es-AR", { maximumFractionDigits: 1 })} ${{ kg: "kg", litro: "l", metro: "m", "100g": "× 100 g" }[unit] || "u."}`;
const LOCAL = "CONVERT_TZ(o.created_at, '+00:00', '-03:00')";

/** Fecha/hora argentina (UTC-3, sin horario de verano) de un instante. */
const argentina = (now) => new Date(now.getTime() - 3 * 3600 * 1000);

const DigestService = {
  build: async (storeId, weekStart) => {
    // Semana cerrada: del lunes anterior (weekStart - 7) al domingo (weekStart - 1)
    const range = `DATE(${LOCAL}) >= ? - INTERVAL 7 DAY AND DATE(${LOCAL}) < ?`;
    const prevRange = `DATE(${LOCAL}) >= ? - INTERVAL 14 DAY AND DATE(${LOCAL}) < ? - INTERVAL 7 DAY`;
    const [[cur]] = await pool.query(
      `SELECT COUNT(*) AS orders, COALESCE(SUM(total_amount),0) AS revenue,
              COALESCE(SUM(channel = 'counter'),0) AS counter_orders
       FROM orders o WHERE store_id = ? AND status <> 'cancelled' AND ${range}`,
      [storeId, weekStart, weekStart],
    );
    const [[prev]] = await pool.query(
      `SELECT COALESCE(SUM(total_amount),0) AS revenue FROM orders o
       WHERE store_id = ? AND status <> 'cancelled' AND ${prevRange}`,
      [storeId, weekStart, weekStart],
    );
    const [top] = await pool.query(
      `SELECT MAX(oi.product_name_snapshot) AS name, SUM(oi.subtotal) AS revenue, SUM(oi.quantity) AS q, MAX(p.unit_type) AS unit
       FROM order_items oi JOIN orders o ON o.id = oi.order_id LEFT JOIN products p ON p.id = oi.product_id
       WHERE o.store_id = ? AND o.status <> 'cancelled' AND ${range}
       GROUP BY oi.product_id ORDER BY revenue DESC LIMIT 3`,
      [storeId, weekStart, weekStart],
    );
    // Reposición: ritmo de venta de los últimos 28 días vs. stock actual
    const [restock] = await pool.query(
      `SELECT p.name, v.attribute_value, v.stock, p.unit_type, SUM(oi.quantity) / 28 AS per_day
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN product_variants v ON v.id = oi.variant_id
       JOIN products p ON p.id = v.product_id
       WHERE o.store_id = ? AND o.status <> 'cancelled' AND p.is_active = 1 AND v.is_active = 1
         AND DATE(${LOCAL}) >= ? - INTERVAL 28 DAY AND DATE(${LOCAL}) < ?
       GROUP BY v.id HAVING per_day > 0 AND v.stock / per_day < 10
       ORDER BY v.stock / per_day ASC LIMIT 8`,
      [storeId, weekStart, weekStart],
    );
    return {
      orders: Number(cur.orders),
      counter_orders: Number(cur.counter_orders),
      revenue: Number(cur.revenue),
      prev_revenue: Number(prev.revenue),
      top: top.map((t) => ({ name: t.name, revenue: Number(t.revenue), q: Number(t.q), unit: t.unit })),
      restock: restock.map((r) => ({
        name: r.attribute_value && r.attribute_value !== "Única" ? `${r.name} (${r.attribute_value})` : r.name,
        stock: Number(r.stock),
        unit: r.unit_type,
        days: Number(r.stock) <= 0 ? 0 : Math.floor(Number(r.stock) / Number(r.per_day)),
      })),
    };
  },

  render: (storeName, d) => {
    const delta = d.prev_revenue > 0 ? Math.round(((d.revenue - d.prev_revenue) / d.prev_revenue) * 100) : null;
    const frontend = (process.env.FRONTEND_URL || "").replace(/\/$/, "");
    const body = `
<p style="margin:0 0 4px;font-size:28px;font-weight:bold">${money(d.revenue)}</p>
<p style="margin:0;color:#45474d">${d.orders} ${d.orders === 1 ? "venta" : "ventas"}${d.counter_orders ? ` (${d.counter_orders} en el mostrador)` : ""}${delta !== null ? ` · ${delta >= 0 ? "↑" : "↓"} ${Math.abs(delta)}% vs. la semana anterior` : ""}</p>
${d.top.length ? `<h2 style="font-size:16px;margin:24px 0 8px">Lo que más vendiste</h2>
<ol style="margin:0;padding-left:20px">${d.top.map((t) => `<li>${e(t.name)} · ${e(qty(t.q, t.unit))} · ${money(t.revenue)}</li>`).join("")}</ol>` : ""}
${d.restock.length ? `<h2 style="font-size:16px;margin:24px 0 8px">Conviene reponer</h2>
<ul style="margin:0;padding-left:20px">${d.restock.map((r) => `<li>${e(r.name)}: ${r.days === 0 ? "<strong>sin stock</strong>" : `quedan ${e(qty(r.stock, r.unit))}, alcanza para unos ${r.days} ${r.days === 1 ? "día" : "días"}`}</li>`).join("")}</ul>
<p style="margin:6px 0 0;font-size:12px;color:#6a6c72">Calculado con lo que vendiste en las últimas 4 semanas.</p>` : ""}
<p style="margin:24px 0 0"><a href="${e(frontend)}/admin/reports" style="display:inline-block;background:#111214;color:#fff;padding:12px 18px;border-radius:999px;text-decoration:none;font-weight:bold">Ver reportes</a></p>
<p style="margin:16px 0 0;font-size:12px;color:#6a6c72">Podés dejar de recibir este resumen desde Diseño y cobros en tu panel.</p>`;
    return {
      subject: `Tu semana en ${storeName}: ${money(d.revenue)} en ${d.orders} ${d.orders === 1 ? "venta" : "ventas"}`,
      html: MailService.layout(`Resumen semanal de ${e(storeName)}`, body),
      text: `${storeName}: ${money(d.revenue)} en ${d.orders} ventas la semana pasada.${d.restock.length ? ` Conviene reponer: ${d.restock.map((r) => r.name).join(", ")}.` : ""}`,
    };
  },

  /** Envía los resúmenes pendientes si es lunes desde las 9 (hora argentina). */
  runDue: async (now = new Date()) => {
    const ar = argentina(now);
    if (ar.getUTCDay() !== 1 || ar.getUTCHours() < 9) return 0;
    const weekStart = ar.toISOString().slice(0, 10);
    const [stores] = await pool.query(
      `SELECT s.id, s.name, s.email FROM stores s JOIN store_settings st ON st.store_id = s.id
       WHERE s.is_active = 1 AND s.plan_status = 'active' AND st.weekly_digest = 1
         AND EXISTS (SELECT 1 FROM orders o WHERE o.store_id = s.id)`,
    );
    let sent = 0;
    for (const store of stores) {
      // Reclamar la semana: si otra instancia ya lo hizo, INSERT IGNORE no afecta filas
      const [claim] = await pool.query(
        "INSERT IGNORE INTO weekly_digests (store_id, week_start) VALUES (?, ?)",
        [store.id, weekStart],
      );
      if (claim.affectedRows === 0) continue;
      try {
        const data = await DigestService.build(store.id, weekStart);
        const recipients = await MailService.storeRecipients(store.id, store.email);
        const mail = DigestService.render(store.name, data);
        const result = await MailService.send({ to: recipients, ...mail });
        if (result?.skipped === "desactivado") {
          // Sin proveedor de mail configurado: no se marca como enviado
          await pool.query("DELETE FROM weekly_digests WHERE store_id = ? AND week_start = ?", [store.id, weekStart]);
          return sent;
        }
        sent += 1;
      } catch (err) {
        console.error(`[resumen] tienda ${store.id}:`, err.message);
        await pool.query("DELETE FROM weekly_digests WHERE store_id = ? AND week_start = ?", [store.id, weekStart]);
      }
    }
    if (sent) console.info(`[resumen] ${sent} resumen(es) semanales enviados`);
    return sent;
  },
};

module.exports = DigestService;
