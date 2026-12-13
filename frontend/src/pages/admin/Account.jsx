import { useState } from "react";
import api from "../../config/api.js";

export default function Account() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    if (next !== repeat) {
      setNotice({ type: "error", text: "La nueva contraseña y su repetición no coinciden." });
      return;
    }
    setBusy(true);
    try {
      const res = await api.patch("/auth/password", { current_password: current, new_password: next });
      // El token anterior dejó de valer: se reemplaza por el nuevo
      localStorage.setItem("token", res.data.data.token);
      setCurrent("");
      setNext("");
      setRepeat("");
      setNotice({ type: "ok", text: "Contraseña cambiada. Se cerraron tus sesiones en otros dispositivos." });
    } catch (err) {
      setNotice({ type: "error", text: err.response?.data?.message || "No se pudo cambiar la contraseña" });
    } finally {
      setBusy(false);
    }
  };

  const field = (id, label, value, set, autoComplete) => (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-mist mb-1.5">{label}</label>
      <input id={id} type="password" required minLength={id === "cur" ? 1 : 10} autoComplete={autoComplete} value={value} onChange={(e) => set(e.target.value)} className="w-full h-11 px-3 rounded-md border border-line" />
    </div>
  );

  return (
    <div className="max-w-md space-y-5">
      <h1 className="text-3xl font-bold tracking-tight">Mi cuenta</h1>
      <form onSubmit={submit} className="p-5 rounded-lg bg-panel border border-line space-y-4">
        <h2 className="text-[15px] font-semibold">Cambiar contraseña</h2>
        {field("cur", "Contraseña actual", current, setCurrent, "current-password")}
        {field("new", "Nueva contraseña (mín. 10 caracteres)", next, setNext, "new-password")}
        {field("rep", "Repetí la nueva contraseña", repeat, setRepeat, "new-password")}
        <div role="status" aria-live="polite">
          {notice && <p className={`m-0 text-sm ${notice.type === "error" ? "text-bad" : "text-ok"}`}>{notice.text}</p>}
        </div>
        <button type="submit" disabled={busy} className="w-full h-11 rounded-md bg-brand text-night font-bold hover:bg-brand-strong disabled:opacity-60 cursor-pointer">
          {busy ? "Guardando…" : "Cambiar contraseña"}
        </button>
      </form>
    </div>
  );
}
