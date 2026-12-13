import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, ExternalLink, LogOut, Loader2, Search, X, LogIn } from "lucide-react";
import api from "../../config/api.js";
import { useAuth } from "../../context/AuthContext.jsx";

const slugify = (text) =>
  text
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");

const money = (n) => `$ ${Math.round(Number(n) || 0).toLocaleString("es-AR")}`;
const dateAR = (ymd) =>
  ymd ? new Date(`${ymd}T12:00:00`).toLocaleDateString("es-AR", { day: "numeric", month: "short", year: "numeric" }) : "—";

const PLAN = {
  active: { label: "Activo", cls: "text-ok" },
  demo: { label: "Demo", cls: "text-mist" },
  suspended: { label: "Suspendido", cls: "text-bad" },
};

function dueInfo(store) {
  if (store.plan_status !== "active") return { text: "—", cls: "text-fog" };
  if (store.days_left === null || store.days_left === undefined) return { text: "Sin fecha", cls: "text-fog" };
  const d = Number(store.days_left);
  if (d < 0) return { text: `Vencido hace ${-d} ${d === -1 ? "día" : "días"}`, cls: "text-bad font-bold" };
  if (d === 0) return { text: "Vence hoy", cls: "text-brand font-bold" };
  if (d <= 7) return { text: `Vence en ${d} ${d === 1 ? "día" : "días"}`, cls: "text-brand font-semibold" };
  return { text: `Al día · ${dateAR(store.paid_until)}`, cls: "text-mist" };
}

const FILTERS = [
  { id: "all", label: "Todos" },
  { id: "overdue", label: "Vencidos" },
  { id: "due_soon", label: "Vencen esta semana" },
  { id: "active", label: "Activos" },
  { id: "demo", label: "Demo" },
  { id: "suspended", label: "Suspendidos" },
];

const emptyForm = {
  name: "",
  slug: "",
  whatsapp_number: "",
  admin_name: "",
  admin_email: "",
  admin_password: "",
  monthly_fee: "",
  first_due_days: 30,
};

function Field({ id, label, hint, ...props }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-mist mb-1.5">{label}</label>
      <input id={id} {...props} className="w-full h-11 px-3 rounded-md border border-line text-sm outline-none focus:border-brand" />
      {hint && <p className="mt-1 text-xs text-fog">{hint}</p>}
    </div>
  );
}

function Dialog({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-lg bg-panel border border-line" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-line">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="w-9 h-9 rounded-md flex items-center justify-center text-fog hover:text-snow hover:bg-raised cursor-pointer">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function PaymentDialog({ store, onClose, onDone }) {
  const [months, setMonths] = useState(1);
  const [amount, setAmount] = useState(store.monthly_fee ? String(Number(store.monthly_fee)) : "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState(null);

  useEffect(() => {
    api.get(`/superadmin/stores/${store.id}/payments`).then((r) => setHistory(r.data.data)).catch(() => setHistory([]));
  }, [store.id]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await api.post(`/superadmin/stores/${store.id}/payments`, { months: Number(months), amount: amount === "" ? null : Number(amount), note });
      onDone(`${store.name}: abono registrado, vence el ${dateAR(res.data.data.paid_until)}${res.data.data.reactivated ? ". La tienda se reactivó." : ""}`);
    } catch (err) {
      setError(err.response?.data?.message || "No se pudo registrar el pago");
      setBusy(false);
    }
  };

  return (
    <Dialog title={`Registrar pago · ${store.name}`} onClose={onClose}>
      <form onSubmit={submit} className="p-6 space-y-4">
        <p className="m-0 text-sm text-mist">
          Vencimiento actual: <strong className="text-snow">{dateAR(store.paid_until)}</strong>. Se extiende desde esa fecha, o desde hoy si ya venció.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="pay-months" className="block text-sm font-medium text-mist mb-1.5">Meses que paga</label>
            <select
              id="pay-months"
              value={months}
              onChange={(e) => {
                setMonths(e.target.value);
                if (store.monthly_fee) setAmount(String(Number(store.monthly_fee) * Number(e.target.value)));
              }}
              className="w-full h-11 px-3 rounded-md border border-line text-sm"
            >
              {[1, 2, 3, 6, 12].map((m) => <option key={m} value={m}>{m} {m === 1 ? "mes" : "meses"}</option>)}
            </select>
          </div>
          <Field id="pay-amount" label="Monto cobrado" type="number" min="0" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Opcional" />
        </div>
        <Field id="pay-note" label="Nota" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej.: transferencia del 12/12" maxLength={255} />
        {error && <p role="alert" className="m-0 text-sm text-bad">{error}</p>}
        <button type="submit" disabled={busy} className="w-full h-11 rounded-md bg-brand text-night text-sm font-bold hover:bg-brand-strong disabled:opacity-60 cursor-pointer">
          {busy ? "Registrando…" : "Registrar pago"}
        </button>
        {history && history.length > 0 && (
          <div className="pt-2">
            <h3 className="text-sm font-semibold mb-2">Pagos anteriores</h3>
            <ul className="m-0 p-0 list-none text-sm divide-y divide-line-soft">
              {history.slice(0, 6).map((h) => (
                <li key={h.id} className="py-2 flex justify-between gap-3">
                  <span className="text-mist">{new Date(h.created_at).toLocaleDateString("es-AR")} · {h.months} {h.months === 1 ? "mes" : "meses"}{h.note ? ` · ${h.note}` : ""}</span>
                  <span className="tabular-nums">{h.amount !== null ? money(h.amount) : "—"}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </form>
    </Dialog>
  );
}

function DomainEditor({ store, onSaved, onError }) {
  const [value, setValue] = useState(store.custom_domain || "");
  const [editing, setEditing] = useState(false);
  const save = async () => {
    try {
      await api.patch(`/superadmin/stores/${store.id}/domain`, { custom_domain: value });
      setEditing(false);
      onSaved(value ? `${store.name}: dominio ${value} guardado. Falta sumarlo en Vercel (Settings → Domains) y apuntar el DNS.` : `${store.name}: dominio quitado.`);
    } catch (err) {
      onError(err.response?.data?.message || "No se pudo guardar el dominio");
    }
  };
  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} className="text-xs text-fog hover:text-brand cursor-pointer" aria-label={`Dominio propio de ${store.name}`}>
        {store.custom_domain || "+ dominio propio"}
      </button>
    );
  }
  return (
    <span className="flex gap-1 mt-1">
      <label className="sr-only" htmlFor={`dom-${store.id}`}>Dominio</label>
      <input id={`dom-${store.id}`} autoFocus value={value} placeholder="mitienda.com.ar" onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} className="w-44 h-8 px-2 rounded border border-line text-xs" />
      <button type="button" onClick={save} className="h-8 px-2 rounded bg-brand text-night text-xs font-bold cursor-pointer">OK</button>
    </span>
  );
}

function FeeEditor({ store, onSaved }) {
  const [value, setValue] = useState(store.monthly_fee !== null ? String(Number(store.monthly_fee)) : "");
  const [editing, setEditing] = useState(false);
  const save = async () => {
    await api.patch(`/superadmin/stores/${store.id}/billing`, { monthly_fee: value === "" ? null : Number(value) });
    setEditing(false);
    onSaved();
  };
  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} className="text-left tabular-nums hover:text-brand cursor-pointer" aria-label={`Editar abono de ${store.name}`}>
        {store.monthly_fee !== null ? money(store.monthly_fee) : <span className="text-fog">Cargar</span>}
      </button>
    );
  }
  return (
    <span className="flex gap-1">
      <label className="sr-only" htmlFor={`fee-${store.id}`}>Abono mensual</label>
      <input id={`fee-${store.id}`} type="number" min="0" autoFocus value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} className="w-24 h-8 px-2 rounded border border-line text-sm" />
      <button type="button" onClick={save} className="h-8 px-2 rounded bg-brand text-night text-xs font-bold cursor-pointer">OK</button>
    </span>
  );
}

export default function SuperAdminDashboard() {
  const { logout, impersonateStore } = useAuth();
  const navigate = useNavigate();

  const [stores, setStores] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [showCreate, setShowCreate] = useState(false);
  const [payingStore, setPayingStore] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState(null);

  const reload = useCallback(() => {
    return api
      .get("/superadmin/stores")
      .then((res) => {
        setStores(res.data?.data || []);
        setSummary(res.data?.summary || null);
      })
      .catch(() => setNotice("No pudimos cargar los comercios."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const flash = (text) => {
    setNotice(text);
    setTimeout(() => setNotice(""), 5000);
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return stores.filter((s) => {
      if (q && !`${s.name} ${s.slug} ${s.email || ""}`.toLowerCase().includes(q)) return false;
      const d = s.days_left === null ? null : Number(s.days_left);
      switch (filter) {
        case "overdue": return s.plan_status === "active" && d !== null && d < 0;
        case "due_soon": return s.plan_status === "active" && d !== null && d >= 0 && d <= 7;
        case "all": return true;
        default: return s.plan_status === filter;
      }
    });
  }, [stores, search, filter]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError("");
    setCreating(true);
    try {
      await api.post("/superadmin/stores", {
        ...form,
        monthly_fee: form.monthly_fee === "" ? null : Number(form.monthly_fee),
        first_due_days: Number(form.first_due_days),
      });
      setShowCreate(false);
      setForm(emptyForm);
      flash(`Comercio "${form.name}" creado. Ya puede ingresar con ${form.admin_email}.`);
      reload();
    } catch (err) {
      setError(err.response?.data?.message || "No se pudo crear el comercio");
    } finally {
      setCreating(false);
    }
  };

  const handleStatus = async (store, plan_status) => {
    if (plan_status === "suspended" && !window.confirm(`¿Suspender ${store.name}? Su tienda deja de verse hasta que la reactives.`)) return;
    setBusyId(store.id);
    try {
      await api.patch(`/superadmin/stores/${store.id}/status`, { plan_status });
      flash(`${store.name}: ${PLAN[plan_status].label.toLowerCase()}`);
      reload();
    } catch (err) {
      flash(err.response?.data?.message || "No se pudo cambiar el estado");
    } finally {
      setBusyId(null);
    }
  };

  const handleImpersonate = async (store) => {
    setBusyId(store.id);
    try {
      await impersonateStore(store.id);
      window.location.href = "/admin/dashboard";
    } catch (err) {
      flash(err.response?.data?.message || "No se pudo ingresar al panel del comercio");
      setBusyId(null);
    }
  };

  const kpis = summary
    ? [
        { label: "Ingreso mensual (abonos activos)", value: money(summary.monthly_revenue) },
        { label: "Comercios activos", value: summary.active, note: summary.demo ? `${summary.demo} en demo` : null },
        { label: "Vencidos", value: summary.overdue, tone: summary.overdue ? "text-bad" : "", action: summary.overdue ? "overdue" : null },
        { label: "Vencen esta semana", value: summary.due_soon, tone: summary.due_soon ? "text-brand" : "", action: summary.due_soon ? "due_soon" : null },
      ]
    : [];

  return (
    <div className="panel-root min-h-screen">
      <header className="border-b border-line">
        <div className="max-w-[1240px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <span className="font-display text-xs font-semibold tracking-[0.18em]">MB SOFTWARE · SUPERADMIN</span>
          <button
            type="button"
            onClick={() => {
              logout();
              navigate("/admin/login");
            }}
            className="inline-flex items-center gap-2 h-10 px-3 rounded-md text-sm font-medium text-mist hover:bg-panel hover:text-snow cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" /> Salir
          </button>
        </div>
      </header>

      <main className="max-w-[1240px] mx-auto px-5 sm:px-8 py-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="text-3xl font-bold tracking-tight">Comercios</h1>
          <button type="button" onClick={() => setShowCreate(true)} className="inline-flex items-center gap-2 h-11 px-4 rounded-md bg-brand text-night text-sm font-bold hover:bg-brand-strong cursor-pointer">
            <Plus className="w-4 h-4" aria-hidden="true" /> Nuevo comercio
          </button>
        </div>

        {summary && (
          <section aria-label="Resumen" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {kpis.map((k) => {
              const Tag = k.action ? "button" : "div";
              return (
                <Tag
                  key={k.label}
                  type={k.action ? "button" : undefined}
                  onClick={k.action ? () => setFilter(k.action) : undefined}
                  className={`text-left p-5 rounded-lg bg-panel border border-line ${k.action ? "hover:border-brand cursor-pointer" : ""}`}
                >
                  <span className="block text-sm text-fog">{k.label}</span>
                  <span className={`block mt-2 font-display text-3xl font-bold tracking-tight ${k.tone || ""}`}>{k.value}</span>
                  {k.note && <span className="block mt-1 text-xs text-fog">{k.note}</span>}
                </Tag>
              );
            })}
          </section>
        )}
        {summary?.without_date > 0 && (
          <p className="m-0 text-sm text-mist">
            {summary.without_date} {summary.without_date === 1 ? "comercio activo no tiene" : "comercios activos no tienen"} fecha de vencimiento. Registrá su próximo pago para empezar a controlarlos.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line">
          <nav aria-label="Filtrar comercios" className="flex gap-1 overflow-x-auto -mb-px">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`h-11 px-3 border-b-2 text-sm whitespace-nowrap cursor-pointer ${filter === f.id ? "border-brand font-bold" : "border-transparent text-fog hover:text-snow font-medium"}`}
              >
                {f.label}
              </button>
            ))}
          </nav>
          <label className="relative w-full sm:w-72 mb-2">
            <span className="sr-only">Buscar comercio</span>
            <Search className="w-4 h-4 text-fog absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nombre o link" className="w-full h-10 pl-9 pr-3 rounded-md border border-line text-sm outline-none focus:border-brand" />
          </label>
        </div>

        <div role="status" aria-live="polite">
          {notice && <p className="m-0 px-4 py-3 rounded-md bg-ok/10 border border-ok/30 text-ok text-sm">{notice}</p>}
        </div>

        {loading ? (
          <div className="h-48 rounded-lg bg-panel animate-pulse" aria-busy="true" aria-label="Cargando comercios" />
        ) : filtered.length === 0 ? (
          <p className="py-14 text-center text-fog">{stores.length === 0 ? "Todavía no hay comercios. Creá el primero." : "Ningún comercio coincide con el filtro."}</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[920px] text-sm border-collapse">
              <thead>
                <tr className="text-left text-fog text-xs bg-panel">
                  <th scope="col" className="px-4 py-3 font-medium">Comercio</th>
                  <th scope="col" className="px-4 py-3 font-medium">Estado</th>
                  <th scope="col" className="px-4 py-3 font-medium">Abono</th>
                  <th scope="col" className="px-4 py-3 font-medium">Vencimiento</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Pedidos 30 días</th>
                  <th scope="col" className="px-4 py-3 font-medium text-right">Productos</th>
                  <th scope="col" className="px-4 py-3 font-medium"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => {
                  const due = dueInfo(s);
                  return (
                    <tr key={s.id} className="border-t border-line-soft hover:bg-panel/60">
                      <td className="px-4 py-3">
                        <span className="block font-bold">{s.name}</span>
                        <a href={`/t/${s.slug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-fog hover:text-brand">
                          /t/{s.slug} <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                        <span className="block">
                          <DomainEditor key={`${s.id}-${s.custom_domain}`} store={s} onSaved={(m) => { flash(m); reload(); }} onError={flash} />
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <label className="sr-only" htmlFor={`plan-${s.id}`}>Estado de {s.name}</label>
                        <select id={`plan-${s.id}`} value={s.plan_status} disabled={busyId === s.id} onChange={(e) => handleStatus(s, e.target.value)} className={`h-9 px-2 rounded-md border border-line text-sm font-semibold ${PLAN[s.plan_status]?.cls || ""}`}>
                          <option value="active">Activo</option>
                          <option value="demo">Demo</option>
                          <option value="suspended">Suspendido</option>
                        </select>
                      </td>
                      <td className="px-4 py-3"><FeeEditor key={`${s.id}-${s.monthly_fee}`} store={s} onSaved={reload} /></td>
                      <td className={`px-4 py-3 ${due.cls}`}>{due.text}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{s.orders_30d ?? 0}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{s.total_products ?? 0}</td>
                      <td className="px-4 py-3">
                        <span className="flex justify-end gap-2">
                          <button type="button" onClick={() => setPayingStore(s)} className="h-9 px-3 rounded-md border border-line text-sm font-semibold hover:bg-raised cursor-pointer whitespace-nowrap">
                            Registrar pago
                          </button>
                          <button type="button" disabled={busyId === s.id} onClick={() => handleImpersonate(s)} aria-label={`Entrar al panel de ${s.name}`} title="Entrar a su panel" className="h-9 w-9 rounded-md border border-line flex items-center justify-center hover:bg-raised cursor-pointer disabled:opacity-50">
                            {busyId === s.id ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <LogIn className="w-4 h-4" aria-hidden="true" />}
                          </button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {payingStore && (
        <PaymentDialog
          store={payingStore}
          onClose={() => setPayingStore(null)}
          onDone={(msg) => {
            setPayingStore(null);
            flash(msg);
            reload();
          }}
        />
      )}

      {showCreate && (
        <Dialog title="Nuevo comercio" onClose={() => setShowCreate(false)}>
          <form onSubmit={handleCreate} className="p-6 space-y-4">
            <Field id="c-name" label="Nombre del comercio" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value, slug: slugify(e.target.value) }))} />
            <Field id="c-slug" label="Link de la tienda" required value={form.slug} onChange={(e) => setForm((f) => ({ ...f, slug: slugify(e.target.value) }))} hint={form.slug ? `Quedará en /t/${form.slug}` : "Se completa solo con el nombre"} />
            <Field id="c-wa" label="WhatsApp para pedidos" required value={form.whatsapp_number} onChange={(e) => setForm((f) => ({ ...f, whatsapp_number: e.target.value }))} placeholder="Ej.: 5493435123456" />
            <div className="grid grid-cols-2 gap-3">
              <Field id="c-fee" label="Abono mensual" type="number" min="0" value={form.monthly_fee} onChange={(e) => setForm((f) => ({ ...f, monthly_fee: e.target.value }))} placeholder="Opcional" />
              <Field id="c-due" label="Primer vencimiento en (días)" type="number" min="0" max="365" required value={form.first_due_days} onChange={(e) => setForm((f) => ({ ...f, first_due_days: e.target.value }))} />
            </div>
            <div className="pt-2 border-t border-line space-y-4">
              <p className="m-0 pt-2 text-sm font-semibold">Acceso del dueño</p>
              <Field id="c-aname" label="Nombre" required value={form.admin_name} onChange={(e) => setForm((f) => ({ ...f, admin_name: e.target.value }))} />
              <Field id="c-amail" label="Email" type="email" required value={form.admin_email} onChange={(e) => setForm((f) => ({ ...f, admin_email: e.target.value }))} />
              <Field id="c-apass" label="Contraseña inicial" type="text" required minLength={10} value={form.admin_password} onChange={(e) => setForm((f) => ({ ...f, admin_password: e.target.value }))} hint="Mínimo 10 caracteres. Pasásela al dueño por un canal privado." />
            </div>
            {error && <p role="alert" className="m-0 text-sm text-bad">{error}</p>}
            <button type="submit" disabled={creating} className="w-full h-11 rounded-md bg-brand text-night text-sm font-bold hover:bg-brand-strong disabled:opacity-60 cursor-pointer">
              {creating ? "Creando…" : "Crear comercio"}
            </button>
          </form>
        </Dialog>
      )}
    </div>
  );
}
