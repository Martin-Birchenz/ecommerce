import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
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
  Plus,
  BarChart3,
  Calculator,
  Users,
  UserCircle,
} from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";

// ownerOnly: el personal (staff) no lo ve; el servidor igual lo bloquea
const navItems = [
  { to: "/admin/dashboard", label: "Inicio", icon: LayoutDashboard },
  { to: "/admin/orders", label: "Pedidos", icon: ShoppingCart },
  { to: "/admin/counter", label: "Mostrador", icon: Calculator },
  { to: "/admin/products", label: "Productos y stock", icon: Package },
  { to: "/admin/coupons", label: "Cupones", icon: Tag },
  { to: "/admin/reports", label: "Reportes", icon: BarChart3, ownerOnly: true },
  { to: "/admin/design", label: "Diseño y cobros", icon: Palette, ownerOnly: true },
  { to: "/admin/team", label: "Equipo", icon: Users, ownerOnly: true },
];

const initials = (name = "") =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "MT";

export default function AdminLayout() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const onProducts = pathname.startsWith("/admin/products");
  const { user, logout, stopImpersonation } = useAuth() || {};

  const safeUser = user || {};
  const storeName = safeUser.storeName || "Mi tienda";
  const isImpersonating =
    Boolean(safeUser.impersonatedBySuperAdmin) ||
    safeUser.role === "superadmin" ||
    Boolean(localStorage.getItem("superadmin_backup_token"));

  const handleLogout = () => {
    if (logout) logout();
    navigate("/admin/login");
  };

  const handleBackToSuperAdmin = () => {
    if (stopImpersonation) stopImpersonation();
    window.location.href = "/superadmin";
  };

  return (
    <div className="panel-root min-h-screen flex flex-col">
      {isImpersonating && (
        <div className="bg-brand text-night px-4 py-2 text-xs font-bold flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 truncate">
            <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">
              Modo soporte — estás gestionando {storeName}
            </span>
          </span>
          <button
            type="button"
            onClick={handleBackToSuperAdmin}
            className="inline-flex items-center gap-1.5 bg-night text-snow px-3 py-1.5 rounded-md text-xs font-bold shrink-0 cursor-pointer hover:bg-panel"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Volver al superadmin
          </button>
        </div>
      )}

      <div className="flex-1 flex flex-col md:flex-row">
        <aside className="md:w-60 md:shrink-0 border-b md:border-b-0 md:border-r border-line flex md:flex-col">
          <div className="hidden md:flex items-center gap-3 px-5 pt-6 pb-7">
            <span className="w-9 h-9 rounded-md bg-brand text-night flex items-center justify-center font-display font-bold text-sm">
              {initials(storeName)}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-snow truncate">
                {storeName}
              </span>
              <span className="block text-xs text-fog">Panel del comercio</span>
            </span>
          </div>

          <nav
            aria-label="Secciones del panel"
            className="flex md:flex-col gap-1 px-3 py-2 md:py-0 overflow-x-auto md:overflow-visible flex-1"
          >
            {navItems.filter((item) => !item.ownerOnly || safeUser.role !== "staff").map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `flex items-center gap-3 h-10 px-3 rounded-md text-sm whitespace-nowrap transition ${
                      isActive
                        ? "bg-brand text-night font-bold"
                        : "text-mist font-medium hover:bg-panel hover:text-snow"
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {item.label}
                </NavLink>
              );
            })}
          </nav>

          <div className="hidden md:flex flex-col gap-1 px-3 pb-5 pt-4 border-t border-line">
            {safeUser.storeSlug && (
              <a
                href={`/t/${safeUser.storeSlug}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between h-10 px-3 rounded-md text-sm font-medium text-mist hover:bg-panel hover:text-snow"
              >
                Ver mi tienda
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </a>
            )}
            <NavLink
              to="/admin/account"
              className="flex items-center gap-3 h-10 px-3 rounded-md text-sm font-medium text-mist hover:bg-panel hover:text-snow"
            >
              <UserCircle className="w-4 h-4" aria-hidden="true" />
              Mi cuenta
            </NavLink>
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-3 h-10 px-3 rounded-md text-sm font-medium text-fog hover:bg-panel hover:text-snow cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              Cerrar sesión
            </button>
          </div>
        </aside>

        <div className="flex-1 min-w-0 flex flex-col">
          <header className="flex items-center justify-end gap-2 px-5 sm:px-8 py-4">
            {safeUser.storeSlug && (
              <a
                href={`/t/${safeUser.storeSlug}`}
                target="_blank"
                rel="noreferrer"
                className="md:hidden inline-flex items-center gap-2 h-10 px-3 rounded-md border border-line text-sm font-medium text-mist"
              >
                Ver tienda
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </a>
            )}
            {!onProducts && (
            <button
              type="button"
              onClick={() => navigate("/admin/products?nuevo=1")}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-md bg-brand text-night text-sm font-bold hover:bg-brand-strong cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Nuevo producto
            </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Cerrar sesión"
              className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-md border border-line text-mist"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </header>
          <main className="flex-1 px-5 sm:px-8 pb-10 max-w-[1240px] w-full">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
