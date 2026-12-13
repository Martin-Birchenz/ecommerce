import { Outlet, Link, useParams } from "react-router-dom";
import { ShoppingBag, Store, MessageCircle, MapPin, Clock } from "lucide-react";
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
      <div className="min-h-screen flex flex-col items-center justify-center gap-3" role="status">
        <div
          className="w-10 h-10 border-4 border-t-transparent rounded-full animate-spin"
          style={{
            borderColor: "var(--color-primary, #0f172a)",
            borderTopColor: "transparent",
          }}
        />
        <p className="text-sm font-medium text-slate-500">Cargando la tienda…</p>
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
  const whatsappUrl = `https://wa.me/${store.whatsapp_number || ""}?text=${encodeURIComponent(
    `Hola ${store.name}, te escribo desde la tienda online.`,
  )}`;

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{
        backgroundColor: "var(--color-bg, #FFFFFF)",
        color: "var(--color-text, #111827)",
        fontFamily: "var(--font-body)",
      }}
    >
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-white focus:text-black">
        Ir al catálogo
      </a>

      <header
        className="sticky top-0 z-30 border-b border-current/10 backdrop-blur-md"
        style={{ backgroundColor: "color-mix(in srgb, var(--color-bg, #FFFFFF) 88%, transparent)" }}
      >
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <Link to={`/t/${slug}`} className="flex items-center gap-3 min-w-0">
            {store.logo_url ? (
              <img src={store.logo_url} alt="" className="h-9 w-9 object-cover rounded-sm shrink-0" />
            ) : null}
            <span className="font-heading font-bold text-base sm:text-lg tracking-tight truncate">
              {store.name}
            </span>
          </Link>

          <div className="flex items-center gap-1 sm:gap-2">
            {settings.instagram_url && (
              <a
                href={settings.instagram_url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Instagram de ${store.name}`}
                className="hidden sm:inline-flex items-center justify-center w-10 h-10 rounded-full opacity-70 hover:opacity-100"
              >
                <svg aria-hidden="true" className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                </svg>
              </a>
            )}
            <button
              type="button"
              onClick={() => setIsOpen(true)}
              aria-label={`Ver pedido, ${totalCount} ${totalCount === 1 ? "producto" : "productos"}`}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-full text-sm font-bold text-white cursor-pointer hover:opacity-90"
              style={{ backgroundColor: "var(--color-primary, #111827)" }}
            >
              <ShoppingBag className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Pedido</span>
              <span className="tabular-nums">{totalCount}</span>
            </button>
          </div>
        </div>
      </header>

      <main id="contenido" className="flex-1">
        <Outlet />
      </main>

      {store.whatsapp_number && (
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Escribir a ${store.name} por WhatsApp`}
          className="fixed bottom-4 right-4 z-30 w-14 h-14 sm:w-auto sm:px-5 rounded-full text-white font-bold text-sm shadow-lg flex items-center justify-center gap-2 hover:scale-105 transition-transform"
          style={{ backgroundColor: "#1FA855" }}
        >
          <MessageCircle className="w-6 h-6" aria-hidden="true" />
          <span className="hidden sm:inline">Consultanos</span>
        </a>
      )}

      <footer className="border-t border-current/10 mt-8">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-10 grid gap-6 sm:grid-cols-[1fr_auto] text-sm">
          <div className="space-y-1.5">
            <p className="m-0 font-heading font-bold text-base">{store.name}</p>
            {store.address && (
              <p className="m-0 opacity-70 inline-flex items-center gap-1.5">
                <MapPin className="w-4 h-4" aria-hidden="true" /> {store.address}
              </p>
            )}
            {settings.business_hours && (
              <p className="m-0 opacity-70 flex items-center gap-1.5">
                <Clock className="w-4 h-4" aria-hidden="true" /> {settings.business_hours}
              </p>
            )}
          </div>
          <p className="m-0 opacity-60 sm:text-right sm:self-end">
            Comprás sin registrarte. El stock se actualiza con cada venta.
          </p>
        </div>
      </footer>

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
