import { Outlet, Link, useParams } from "react-router-dom";
import {
  ShoppingBag,
  Store,
  MessageCircle,
  MapPin,
  Clock,
  Truck,
} from "lucide-react";
import { StoreProvider, useStore } from "../context/StoreContext.jsx";
import { useCart } from "../context/CartContext.jsx";
import CartDrawer from "../components/storefront/CartDrawer.jsx";

function StoreLayoutContent() {
  const params = useParams();
  const storeCtx = useStore();
  const cartCtx = useCart();

  const slug = storeCtx?.slug || params.slug;
  const store = storeCtx?.store || null;
  const loading = storeCtx?.loading ?? true;
  const error = storeCtx?.error || null;

  const totalCount = cartCtx?.totalCount || 0;
  const setIsOpen = cartCtx?.setIsOpen || (() => {});

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3">
        <div
          className="w-10 h-10 border-4 border-t-transparent rounded-full animate-spin"
          style={{
            borderColor: "var(--color-primary, #0f172a)",
            borderTopColor: "transparent",
          }}
        />
        <p className="text-sm font-semibold text-slate-500">
          Preparando catálogo...
        </p>
      </div>
    );
  }

  if (error || !store) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <div className="w-14 h-14 rounded-2xl bg-slate-200/70 flex items-center justify-center mb-4">
          <Store className="w-7 h-7 text-slate-500" />
        </div>
        <h1 className="text-xl font-extrabold text-slate-900 mb-1">
          Tienda no disponible
        </h1>
        <p className="text-sm text-slate-500 max-w-md">
          {error || "Verificá la dirección ingresada."}
        </p>
      </div>
    );
  }

  const settings = store.settings || store;
  const freeShippingMin = Number(settings.free_shipping_min || 0);
  const whatsappUrl = `https://wa.me/${store.whatsapp_number || ""}?text=${encodeURIComponent(
    `Hola ${store.name}, te escribo desde la tienda online.`,
  )}`;

  return (
    <div
      className="min-h-screen flex flex-col selection:text-white"
      style={{
        backgroundColor: "var(--color-bg, #F8FAFC)",
        color: "var(--color-text, #0F172A)",
      }}
    >
      {/* Top Announcement Bar */}
      {(freeShippingMin > 0 || settings.business_hours || store.address) && (
        <div
          className="text-white text-[11px] sm:text-xs font-medium py-2 px-4"
          style={{ backgroundColor: "var(--color-primary, #0F172A)" }}
        >
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-center sm:justify-between gap-x-6 gap-y-1">
            {freeShippingMin > 0 ? (
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Truck className="w-3.5 h-3.5" />
                Envío GRATIS en compras superiores a $
                {freeShippingMin.toLocaleString("es-AR")}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <Store className="w-3.5 h-3.5" />
                Tienda Oficial · Pedidos online directos
              </span>
            )}

            <div className="hidden sm:flex items-center gap-4 opacity-90">
              {store.address && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3" /> {store.address}
                </span>
              )}
              {settings.business_hours && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" /> {settings.business_hours}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Navbar Sticky */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-xl border-b border-slate-200/70 shadow-2xs">
        <div className="max-w-6xl mx-auto px-4 h-16 sm:h-18 flex items-center justify-between gap-4">
          <Link
            to={`/t/${slug}`}
            className="flex items-center gap-3 min-w-0 group"
          >
            {store.logo_url ? (
              <img
                src={store.logo_url}
                alt={store.name}
                className="h-10 w-10 sm:h-11 sm:w-11 object-cover rounded-xl border border-slate-200/80 shadow-2xs shrink-0"
              />
            ) : (
              <div
                className="h-10 w-10 sm:h-11 sm:w-11 rounded-xl flex items-center justify-center text-white font-extrabold text-lg shrink-0 shadow-xs"
                style={{ backgroundColor: "var(--color-primary, #0F172A)" }}
              >
                {store.name?.charAt(0).toUpperCase() || "T"}
              </div>
            )}
            <div className="min-w-0">
              <span className="font-heading font-extrabold text-base sm:text-lg tracking-tight text-slate-900 block truncate">
                {store.name}
              </span>
              {settings.business_hours && (
                <span className="text-[11px] text-slate-500 block truncate sm:hidden">
                  {settings.business_hours}
                </span>
              )}
            </div>
          </Link>

          <div className="flex items-center gap-2.5">
            {settings.instagram_url && (
              <a
                href={settings.instagram_url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram"
                className="hidden sm:inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 transition"
              >
                <svg
                  className="w-4 h-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                </svg>
              </a>
            )}

            <button
              type="button"
              onClick={() => setIsOpen(true)}
              className="relative inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-sm font-bold text-white shadow-sm hover:opacity-95 active:scale-[0.98] transition cursor-pointer"
              style={{ backgroundColor: "var(--color-primary, #0F172A)" }}
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="hidden xs:inline">Mi Carrito</span>
              <span
                className="px-2 py-0.5 text-xs font-extrabold rounded-full text-white"
                style={{ backgroundColor: "var(--color-accent, #10B981)" }}
              >
                {totalCount}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Contenido Principal */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Botón Flotante de WhatsApp */}
      {store.whatsapp_number && (
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Consultar por WhatsApp"
          className="fixed bottom-5 right-5 z-30 flex items-center gap-2 px-4 py-3.5 rounded-full text-white font-bold text-xs shadow-xl transition-transform hover:scale-105"
          style={{ backgroundColor: "#25D366" }}
        >
          <MessageCircle className="w-5 h-5 fill-white" />
          <span className="hidden sm:inline">Consultanos</span>
        </a>
      )}

      {/* Footer Limpio */}
      <footer className="bg-white border-t border-slate-200/80 py-10 mt-14 text-sm text-slate-600">
        <div className="max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-1">
            <p className="font-heading font-extrabold text-base text-slate-900">
              {store.name}
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
              {store.address && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" /> {store.address}
                </span>
              )}
              {settings.business_hours && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> {settings.business_hours}
                </span>
              )}
            </div>
          </div>

          <div className="text-xs text-slate-400">
            Compra directa sin registro · Stock actualizado en tiempo real
          </div>
        </div>
      </footer>

      {/* Drawer Lateral del Carrito + Checkout */}
      <CartDrawer />
    </div>
  );
}

export default function StoreLayout() {
  const existingCtx = useStore();
  if (existingCtx) {
    return <StoreLayoutContent />;
  }
  return (
    <StoreProvider>
      <StoreLayoutContent />
    </StoreProvider>
  );
}
