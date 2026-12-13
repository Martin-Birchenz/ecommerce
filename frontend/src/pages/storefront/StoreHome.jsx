import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, X, ShoppingBag } from "lucide-react";
import { useStore } from "../../context/StoreContext.jsx";
import { useCart } from "../../context/CartContext.jsx";
import api from "../../config/api.js";
import ProductCard from "../../components/storefront/ProductCard.jsx";
import ProductDetailModal from "../../components/storefront/ProductDetailModal.jsx";
import { money } from "../../utils/units.js";

const normalize = (s) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

export default function StoreHome() {
  const { slug, store, categories: ctxCategories } = useStore() || {};
  const { setIsOpen, totalCount, subtotal } = useCart() || {};
  const settings = store?.settings || store || {};
  const [searchParams, setSearchParams] = useSearchParams();

  const [products, setProducts] = useState([]);
  const [loadedSlug, setLoadedSlug] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState("");

  const selectedCat = searchParams.get("categoria") || "all";
  const selectedSub = searchParams.get("sub") || "all";
  const productSlug = searchParams.get("producto");

  useEffect(() => {
    if (!slug) return undefined;
    let cancelled = false;
    api
      .get(`/public/${slug}/products`)
      .then((res) => {
        if (cancelled) return;
        const payload = res.data?.data;
        setProducts(Array.isArray(payload) ? payload : payload?.products || []);
        setLoadError(false);
      })
      .catch(() => !cancelled && setLoadError(true))
      .finally(() => !cancelled && setLoadedSlug(slug));
    return () => {
      cancelled = true;
    };
  }, [slug]);
  const loading = loadedSlug !== slug;

  const categories = Array.isArray(ctxCategories) ? ctxCategories : [];
  const activeCategory = categories.find((c) => c.slug === selectedCat);
  const visibleSubcategories = activeCategory?.subcategories || [];

  const setParam = (changes) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(changes)) {
      if (!v || v === "all") next.delete(k);
      else next.set(k, v);
    }
    // Abrir un producto suma una entrada al historial (el botón Atrás lo cierra)
    setSearchParams(next, { replace: !changes.producto });
  };

  const filtered = useMemo(() => {
    const term = normalize(search.trim());
    return products.filter((p) => {
      if (term && !normalize(`${p.name} ${p.description} ${p.category_name}`).includes(term)) return false;
      if (selectedCat !== "all" && p.category_slug !== selectedCat) return false;
      if (selectedSub !== "all" && p.subcategory_slug !== selectedSub) return false;
      return true;
    });
  }, [products, search, selectedCat, selectedSub]);

  const isBrowsingAll = selectedCat === "all" && !search.trim();
  const featured = isBrowsingAll ? products.find((p) => p.is_featured && p.variants?.some((v) => Number(v.stock) > 0)) : null;
  const grid = featured ? filtered.filter((p) => p.id !== featured.id) : filtered;
  const openProduct = products.find((p) => p.slug === productSlug) || null;

  if (!store) return null;

  const freeShippingMin = Number(settings.free_shipping_min || 0);
  const facts = [
    settings.business_hours,
    settings.delivery_enabled && settings.pickup_enabled ? "Envío a domicilio o retiro en el local" : settings.delivery_enabled ? "Envío a domicilio" : settings.pickup_enabled ? "Retiro en el local" : null,
    freeShippingMin > 0 ? `Envío gratis desde ${money(freeShippingMin)}` : null,
    store.address,
  ].filter(Boolean);

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 pb-28 sm:pb-16">
      <section className="pt-8 sm:pt-14 pb-8 sm:pb-12">
        <h1 className="font-heading text-[2.6rem] sm:text-6xl font-bold leading-[0.98] tracking-tight max-w-3xl">
          {settings.hero_title || store.name}
        </h1>
        {settings.hero_subtitle && (
          <p className="mt-4 text-base sm:text-lg leading-relaxed opacity-75 max-w-xl">{settings.hero_subtitle}</p>
        )}
        {facts.length > 0 && (
          <ul className="mt-6 flex flex-wrap gap-2 list-none p-0 m-0">
            {facts.map((f) => (
              <li key={f} className="px-3 py-1.5 rounded-full border border-current/20 text-[13px] font-medium opacity-80">
                {f}
              </li>
            ))}
          </ul>
        )}
      </section>

      {settings.banner_url && (
        <picture className="block mb-10 -mx-5 sm:mx-0 overflow-hidden sm:rounded-sm">
          {settings.banner_mobile_url && <source media="(max-width: 640px)" srcSet={settings.banner_mobile_url} />}
          <img src={settings.banner_url} alt="" className="w-full aspect-[16/9] sm:aspect-[21/8] object-cover" />
        </picture>
      )}

      {featured && (
        <section aria-labelledby="destacado" className="mb-12">
          <button
            type="button"
            onClick={() => setParam({ producto: featured.slug })}
            className="w-full grid sm:grid-cols-[1.2fr_1fr] text-left overflow-hidden rounded-sm cursor-pointer text-white"
            style={{ backgroundColor: "var(--color-primary, #111827)" }}
          >
            <span className="relative block aspect-[16/10] sm:aspect-auto sm:min-h-72" style={{ backgroundColor: "var(--color-accent, #10B981)" }}>
              {featured.images?.[0]?.image_url && (
                <img src={featured.images[0].image_url} alt="" className="absolute inset-0 w-full h-full object-cover" />
              )}
            </span>
            <span className="p-6 sm:p-10 flex flex-col justify-end gap-2">
              <span id="destacado" className="text-[11px] font-bold tracking-[0.16em] opacity-80">DESTACADO</span>
              <span className="font-heading text-2xl sm:text-3xl font-bold leading-tight">{featured.name}</span>
              {featured.description && <span className="text-sm opacity-80 line-clamp-2">{featured.description}</span>}
              <span className="mt-3 inline-flex w-fit items-center h-11 px-5 rounded-full bg-white text-black text-sm font-bold">
                Ver producto
              </span>
            </span>
          </button>
        </section>
      )}

      <section aria-label="Catálogo" className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end gap-4 sm:justify-between border-b border-current/15">
          <nav aria-label="Categorías" className="flex gap-5 overflow-x-auto -mb-px order-2 sm:order-1">
            {[{ slug: "all", name: "Todo" }, ...categories].map((cat) => {
              const active = selectedCat === cat.slug;
              return (
                <button
                  key={cat.slug}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setParam({ categoria: cat.slug, sub: null })}
                  className={`h-11 whitespace-nowrap border-b-2 text-sm cursor-pointer ${active ? "font-bold" : "border-transparent opacity-60 hover:opacity-100 font-medium"}`}
                  style={active ? { borderColor: "var(--color-primary, #111827)" } : undefined}
                >
                  {cat.name}
                </button>
              );
            })}
          </nav>
          <label className="relative order-1 sm:order-2 sm:w-72 sm:mb-2">
            <span className="sr-only">Buscar productos</span>
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 opacity-50" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Buscar en ${products.length || ""} productos`}
              className="w-full h-11 pl-10 pr-10 rounded-full bg-transparent border border-current/20 text-sm outline-none focus:border-current/60"
            />
            {search && (
              <button type="button" onClick={() => setSearch("")} aria-label="Borrar búsqueda" className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center opacity-60 hover:opacity-100 cursor-pointer">
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </label>
        </div>

        {visibleSubcategories.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {[{ slug: "all", name: "Todo" }, ...visibleSubcategories].map((sub) => {
              const active = selectedSub === sub.slug;
              return (
                <button
                  key={sub.slug}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setParam({ sub: sub.slug })}
                  className={`h-9 px-4 rounded-full text-sm border cursor-pointer ${active ? "text-white border-transparent font-semibold" : "border-current/20"}`}
                  style={active ? { backgroundColor: "var(--color-primary, #111827)" } : undefined}
                >
                  {sub.name}
                </button>
              );
            })}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-8 animate-pulse" aria-busy="true" aria-label="Cargando productos">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <div key={n} className="space-y-3">
                <div className="aspect-[4/5] rounded-sm" style={{ backgroundColor: "var(--color-surface, #F1F5F9)" }} />
                <div className="h-4 w-3/4 rounded-sm" style={{ backgroundColor: "var(--color-surface, #F1F5F9)" }} />
              </div>
            ))}
          </div>
        ) : loadError ? (
          <p className="py-16 text-center">No pudimos cargar el catálogo. Revisá tu conexión y recargá la página.</p>
        ) : grid.length === 0 ? (
          <div className="py-16 text-center">
            <p className="font-heading text-xl font-bold">
              {products.length === 0 ? "Estamos cargando nuestros productos" : "No encontramos productos con ese filtro"}
            </p>
            {products.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setParam({ categoria: null, sub: null });
                }}
                className="mt-4 h-11 px-5 rounded-full text-white text-sm font-bold cursor-pointer"
                style={{ backgroundColor: "var(--color-primary, #111827)" }}
              >
                Ver todo el catálogo
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 sm:gap-x-6 gap-y-10">
            {grid.map((product) => (
              <ProductCard key={product.id} product={product} onOpenDetail={(p) => setParam({ producto: p.slug })} />
            ))}
          </div>
        )}
      </section>

      {totalCount > 0 && (
        <div className="sm:hidden fixed bottom-4 left-4 right-20 z-20">
          <button
            type="button"
            onClick={() => setIsOpen?.(true)}
            className="w-full h-14 px-5 rounded-full text-white font-bold text-sm shadow-xl flex items-center justify-between cursor-pointer"
            style={{ backgroundColor: "var(--color-primary, #111827)" }}
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingBag className="w-4 h-4" aria-hidden="true" /> Ver pedido ({totalCount})
            </span>
            <span className="tabular-nums">{money(subtotal)}</span>
          </button>
        </div>
      )}

      <ProductDetailModal product={openProduct} onClose={() => setParam({ producto: null })} />
    </div>
  );
}
