import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Palette,
  Package,
  ShoppingCart,
  Tag,
  ExternalLink,
  LogOut,
  ShieldAlert,
  ArrowLeft,
  Store,
} from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";

const navItems = [
  { to: "/admin/dashboard", label: "Inicio", icon: LayoutDashboard },
  { to: "/admin/design", label: "Diseño y Marca", icon: Palette },
  { to: "/admin/products", label: "Productos y Stock", icon: Package },
  { to: "/admin/orders", label: "Pedidos", icon: ShoppingCart },
  { to: "/admin/coupons", label: "Cupones", icon: Tag },
];

export default function AdminLayout() {
  const navigate = useNavigate();
  const { user, logout, stopImpersonation } = useAuth() || {};

  const safeUser = user || {};
  const isImpersonating =
    Boolean(safeUser.impersonatedBySuperAdmin) ||
    safeUser.role === "superadmin" ||
    Boolean(localStorage.getItem("superadmin_backup_token"));

  const handleLogout = () => {
    if (logout) logout();
    navigate("/admin/login");
  };

  const handleBackToSuperAdmin = () => {
    if (stopImpersonation) {
      stopImpersonation();
    }
    window.location.href = "/superadmin";
  };

  return (
    <div className="min-h-screen bg-slate-100/80 flex flex-col">
      {/* Banner superior para volver a SuperAdmin */}
      {isImpersonating && (
        <div className="bg-amber-400 text-slate-950 px-4 py-2 text-xs font-extrabold flex items-center justify-between gap-2 shadow-sm">
          <div className="flex items-center gap-2 truncate">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span className="truncate">
              MODO SOPORTE MB SOFTWARE — Gestionando:{" "}
              {safeUser.storeName || "Tienda"}
            </span>
          </div>
          <button
            type="button"
            onClick={handleBackToSuperAdmin}
            className="inline-flex items-center gap-1.5 bg-[#0B0F19] hover:bg-slate-800 text-white px-3 py-1 rounded-lg text-xs font-bold shrink-0 cursor-pointer transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Volver a SuperAdmin
          </button>
        </div>
      )}

      <div className="flex-1 flex flex-col md:flex-row">
        {/* Sidebar congruente con Login y SuperAdmin */}
        <aside className="w-full md:w-68 bg-[#0B0F19] text-white flex flex-col justify-between p-5 border-r border-white/10">
          <div>
            {/* Marca MB Software + Tienda Activa */}
            <div className="pb-5 border-b border-white/10 space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-500 text-slate-950 flex items-center justify-center shadow-md shadow-emerald-500/20">
                  <Store className="w-4 h-4 stroke-[2.5]" />
                </div>
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 block leading-none">
                    MB Software
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Panel de Comercio
                  </span>
                </div>
              </div>

              <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2.5">
                <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                  Tienda Activa
                </span>
                <h2 className="font-extrabold text-sm text-white truncate mt-0.5">
                  {safeUser.storeName || "Mi Tienda"}
                </h2>
              </div>
            </div>

            <nav className="mt-5 space-y-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${
                        isActive
                          ? "bg-emerald-500 text-slate-950 font-extrabold shadow-md shadow-emerald-500/20"
                          : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </NavLink>
                );
              })}
            </nav>
          </div>

          <div className="pt-5 border-t border-white/10 space-y-2 mt-6">
            {safeUser.storeSlug && (
              <a
                href={`/t/${safeUser.storeSlug}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/10 border border-white/10 text-xs font-bold text-emerald-300 transition"
              >
                Ver mi tienda online
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-red-300 hover:bg-red-500/10 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" /> Cerrar sesión
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 p-5 sm:p-8 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
