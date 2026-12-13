import { useCallback, useEffect, useState } from "react";
import api from "../../config/api.js";

const ROLE = { store_admin: "Dueño", staff: "Personal" };

export default function Team() {
  const [users, setUsers] = useState(null);
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "staff" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [resetFor, setResetFor] = useState(null);
  const [newPass, setNewPass] = useState("");

  const load = useCallback(() => api.get("/admin/team").then((r) => setUsers(r.data.data)), []);
  useEffect(() => {
    load();
  }, [load]);

  const flash = (type, text) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/admin/team", form);
      flash("ok", `${form.name} ya puede entrar con ${form.email}. Pasale la contraseña por un canal privado.`);
      setForm({ name: "", email: "", password: "", role: "staff" });
      load();
    } catch (err) {
      flash("error", err.response?.data?.message || "No se pudo crear el usuario");
    } finally {
      setBusy(false);
    }
  };

  const update = async (u, body, msg) => {
    try {
      await api.patch(`/admin/team/${u.id}`, body);
      flash("ok", msg);
      load();
      return true;
    } catch (err) {
      flash("error", err.response?.data?.message || "No se pudo actualizar");
      return false;
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Equipo</h1>
        <p className="mt-1 text-sm text-fog">
          El personal puede ver y preparar pedidos, cargar productos y ajustar stock. No ve la configuración de cobros, los reportes ni el equipo.
        </p>
      </div>

      <div role="status" aria-live="polite">
        {notice && <p className={`m-0 px-4 py-3 rounded-md text-sm border ${notice.type === "error" ? "bg-bad/10 text-bad border-bad/30" : "bg-ok/10 text-ok border-ok/30"}`}>{notice.text}</p>}
      </div>

      <section className="rounded-lg bg-panel border border-line overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm border-collapse">
          <thead><tr className="text-left text-xs text-fog"><th className="px-4 py-3 font-medium">Persona</th><th className="px-4 py-3 font-medium">Rol</th><th className="px-4 py-3 font-medium">Último ingreso</th><th className="px-4 py-3 font-medium"><span className="sr-only">Acciones</span></th></tr></thead>
          <tbody>
            {(users || []).map((u) => (
              <tr key={u.id} className={`border-t border-line-soft ${u.is_active ? "" : "opacity-50"}`}>
                <td className="px-4 py-3"><span className="block font-semibold">{u.name}{u.is_me ? " (vos)" : ""}</span><span className="text-xs text-fog">{u.email}</span></td>
                <td className="px-4 py-3">
                  {u.is_me ? ROLE[u.role] : (
                    <>
                      <label className="sr-only" htmlFor={`role-${u.id}`}>Rol de {u.name}</label>
                      <select id={`role-${u.id}`} value={u.role} onChange={(e) => update(u, { role: e.target.value }, `${u.name} ahora es ${ROLE[e.target.value].toLowerCase()}`)} className="h-9 px-2 rounded-md border border-line">
                        <option value="staff">Personal</option>
                        <option value="store_admin">Dueño</option>
                      </select>
                    </>
                  )}
                </td>
                <td className="px-4 py-3 text-fog">{u.last_login_at ? new Date(u.last_login_at).toLocaleString("es-AR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "Nunca"}</td>
                <td className="px-4 py-3">
                  {!u.is_me && (
                    <span className="flex justify-end gap-2">
                      <button type="button" onClick={() => { setResetFor(u); setNewPass(""); }} className="h-9 px-3 rounded-md border border-line hover:bg-raised cursor-pointer whitespace-nowrap">Nueva contraseña</button>
                      <button type="button" onClick={() => update(u, { is_active: !u.is_active }, u.is_active ? `${u.name} ya no puede entrar. Su sesión se cerró.` : `${u.name} puede volver a entrar.`)} className="h-9 px-3 rounded-md border border-line hover:bg-raised cursor-pointer">
                        {u.is_active ? "Desactivar" : "Activar"}
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {resetFor && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (await update(resetFor, { password: newPass }, `Contraseña de ${resetFor.name} cambiada. Sus sesiones abiertas se cerraron.`)) setResetFor(null);
          }}
          className="p-5 rounded-lg bg-panel border border-brand/40 flex flex-wrap items-end gap-3"
        >
          <div className="flex-1 min-w-[220px]">
            <label htmlFor="reset-pass" className="block text-sm font-medium text-mist mb-1.5">Nueva contraseña para {resetFor.name}</label>
            <input id="reset-pass" type="text" minLength={10} required value={newPass} onChange={(e) => setNewPass(e.target.value)} className="w-full h-10 px-3 rounded-md border border-line" />
          </div>
          <button type="submit" className="h-10 px-4 rounded-md bg-brand text-night font-bold cursor-pointer">Guardar</button>
          <button type="button" onClick={() => setResetFor(null)} className="h-10 px-4 rounded-md border border-line cursor-pointer">Cancelar</button>
        </form>
      )}

      <section className="p-5 rounded-lg bg-panel border border-line">
        <h2 className="text-[15px] font-semibold mb-4">Sumar una persona</h2>
        <form onSubmit={create} className="grid sm:grid-cols-2 gap-4">
          {[
            { id: "t-name", key: "name", label: "Nombre", type: "text" },
            { id: "t-email", key: "email", label: "Email", type: "email" },
            { id: "t-pass", key: "password", label: "Contraseña inicial (mín. 10)", type: "text", minLength: 10 },
          ].map((f) => (
            <div key={f.id}>
              <label htmlFor={f.id} className="block text-sm font-medium text-mist mb-1.5">{f.label}</label>
              <input id={f.id} type={f.type} required minLength={f.minLength} value={form[f.key]} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} className="w-full h-10 px-3 rounded-md border border-line" />
            </div>
          ))}
          <div>
            <label htmlFor="t-role" className="block text-sm font-medium text-mist mb-1.5">Rol</label>
            <select id="t-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="w-full h-10 px-3 rounded-md border border-line">
              <option value="staff">Personal</option>
              <option value="store_admin">Dueño (acceso completo)</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <button type="submit" disabled={busy} className="h-11 px-5 rounded-md bg-brand text-night font-bold hover:bg-brand-strong disabled:opacity-60 cursor-pointer">{busy ? "Creando…" : "Crear acceso"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
