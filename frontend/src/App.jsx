import { useEffect, useState } from "react";
import api from "./config/api.js";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext.jsx";
import { CartProvider } from "./context/CartContext.jsx";

import StoreLayout from "./layouts/StoreLayout.jsx";
import AdminLayout from "./layouts/AdminLayout.jsx";

import LandingPage from "./pages/LandingPage.jsx";
import StoreHome from "./pages/storefront/StoreHome.jsx";
import CheckoutReturn from "./pages/storefront/CheckoutReturn.jsx";
import OrderTracking from "./pages/storefront/OrderTracking.jsx";
import Reports from "./pages/admin/Reports.jsx";
import Counter from "./pages/admin/Counter.jsx";
import Team from "./pages/admin/Team.jsx";
import Account from "./pages/admin/Account.jsx";

import AdminLogin from "./pages/admin/Login.jsx";
import Dashboard from "./pages/admin/Dashboard.jsx";
import ThemeSettings from "./pages/admin/ThemeSettings.jsx";
import Products from "./pages/admin/Products.jsx";
import Orders from "./pages/admin/Orders.jsx";
import CouponsManager from "./pages/admin/CouponsManager.jsx";

import SuperAdminDashboard from "./pages/superadmin/SuperAdminDashboard.jsx";

function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem("user") || "{}");
  } catch {
    return {};
  }
}

/**
 * Raíz del sitio. En el dominio de la plataforma va al login; en el dominio propio
 * de una tienda (ej. vinotecaelroble.com) abre esa tienda.
 * Dominios de la plataforma: localhost, *.vercel.app y VITE_APP_HOSTS (separados por coma).
 */
const APP_HOSTS = ["localhost", "127.0.0.1", ...String(import.meta.env.VITE_APP_HOSTS || "").split(",").map((h) => h.trim()).filter(Boolean)];
const isAppHost = (host) => APP_HOSTS.includes(host) || host.endsWith(".vercel.app");

function RootGate() {
  const host = window.location.hostname;
  const [slug, setSlug] = useState(null);
  const [failed, setFailed] = useState(isAppHost(host));
  useEffect(() => {
    if (isAppHost(host)) return;
    api
      .get("/domains/resolve", { params: { host } })
      .then((r) => setSlug(r.data.data.slug))
      .catch(() => setFailed(true));
  }, [host]);
  if (slug) return <Navigate to={`/t/${slug}${window.location.search}`} replace />;
  if (failed) return <Navigate to="/admin/login" replace />;
  return null;
}

function RequireStoreAdmin({ children }) {
  const auth = useAuth();
  const storedUser = getStoredUser();
  const token = localStorage.getItem("token") || auth?.token;
  const role = storedUser?.role || auth?.user?.role;

  if (!token || !["store_admin", "staff", "superadmin"].includes(role)) {
    return <Navigate to="/admin/login" replace />;
  }
  return children;
}

function RequireSuperAdmin({ children }) {
  const auth = useAuth();
  const storedUser = getStoredUser();
  const token = localStorage.getItem("token") || auth?.token;
  const role = storedUser?.role || auth?.user?.role;

  if (!token || role !== "superadmin") {
    return <Navigate to="/admin/login" replace />;
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* 0. Folleto Comercial de MB Software (apartado en /promo) */}
          <Route path="/promo" element={<LandingPage />} />

          {/* 1. Tienda Pública Multi-Tenant ("Camaleón") */}
          <Route
            path="/t/:slug"
            element={
              <CartProvider>
                <StoreLayout />
              </CartProvider>
            }
          >
            <Route index element={<StoreHome />} />
            <Route path="checkout/:status" element={<CheckoutReturn />} />
            <Route path="pedido/:token" element={<OrderTracking />} />
          </Route>

          {/* 2. Login Unificado (Comercio + SuperAdmin) */}
          <Route path="/admin/login" element={<AdminLogin />} />

          {/* 3. Panel de Administración del Comercio */}
          <Route
            path="/admin"
            element={
              <RequireStoreAdmin>
                <AdminLayout />
              </RequireStoreAdmin>
            }
          >
            <Route index element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="design" element={<ThemeSettings />} />
            <Route path="products" element={<Products />} />
            <Route path="orders" element={<Orders />} />
            <Route path="coupons" element={<CouponsManager />} />
            <Route path="reports" element={<Reports />} />
            <Route path="counter" element={<Counter />} />
            <Route path="team" element={<Team />} />
            <Route path="account" element={<Account />} />
          </Route>

          {/* 4. Consola Maestra del Dueño del SaaS (SuperAdmin) */}
          <Route
            path="/superadmin"
            element={
              <RequireSuperAdmin>
                <SuperAdminDashboard />
              </RequireSuperAdmin>
            }
          />

          {/* Raíz y rutas desconocidas van directo al sistema */}
          <Route path="/" element={<RootGate />} />
          <Route path="*" element={<Navigate to="/admin/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
