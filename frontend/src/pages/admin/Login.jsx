import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Mail, Lock, Loader2, ArrowRight } from "lucide-react";
import { useAuth } from "../../context/AuthContext.jsx";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searchParams] = useSearchParams();
  const sessionExpired = searchParams.get("sesion") === "vencida";

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const user = await login(email, password);
      if (user?.role === "superadmin") {
        navigate("/superadmin");
      } else {
        navigate("/admin");
      }
    } catch (err) {
      setError(
        err.response?.data?.message ||
          "Credenciales inválidas. Revisá tu email y contraseña.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="panel-root min-h-screen flex items-center justify-center p-5">
      <div className="w-full max-w-[920px] grid lg:grid-cols-[1fr_1.1fr] rounded-lg overflow-hidden border border-line">
        <div className="hidden lg:flex flex-col justify-between gap-10 p-10 bg-panel border-r border-line">
          <span className="font-display text-xs font-semibold tracking-[0.18em]">
            MB SOFTWARE
          </span>
          <div>
            <p className="font-display text-4xl font-bold leading-[1.05] tracking-tight">
              Tu tienda, tus pedidos y tu stock en un solo lugar.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm text-mist list-none p-0">
              <li>Stock que se descuenta solo con cada venta</li>
              <li>Cobros por transferencia, efectivo y Mercado Pago</li>
              <li>Etiquetas de envío y comandas listas para imprimir</li>
            </ul>
          </div>
          <span className="text-xs text-fog">Panel del comercio</span>
        </div>

        <div className="p-8 sm:p-12 flex flex-col justify-center bg-night">
          <h1 className="font-display text-3xl font-bold tracking-tight">
            Ingresar
          </h1>
          <p className="text-sm text-fog mt-2">
            Usá el email y la contraseña de tu comercio.
          </p>

          {sessionExpired && !error && (
            <p role="status" className="mt-6 p-3 rounded-md bg-brand/10 border border-brand/30 text-sm">
              Tu sesión se cerró. Ingresá de nuevo para continuar.
            </p>
          )}

          {error && (
            <div role="alert" className="mt-6 p-3 rounded-md bg-bad/10 border border-bad/30 text-bad text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-7 space-y-5">
            <div>
              <label htmlFor="login-email" className="block text-sm font-medium text-mist mb-2">
                Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-fog absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="tu@comercio.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full h-12 pl-10 pr-4 rounded-md bg-panel border border-line text-snow placeholder:text-fog outline-none focus:border-brand"
                />
              </div>
            </div>
            <div>
              <label htmlFor="login-password" className="block text-sm font-medium text-mist mb-2">
                Contraseña
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-fog absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-12 pl-10 pr-4 rounded-md bg-panel border border-line text-snow outline-none focus:border-brand"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 rounded-md bg-brand hover:bg-brand-strong text-night font-bold text-sm cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  Ingresando…
                </>
              ) : (
                <>
                  Ingresar al panel
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
