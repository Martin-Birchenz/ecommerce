import { useState, useEffect } from "react";
import {
  Search,
  SlidersHorizontal,
  X,
  ShoppingBag,
  Sparkles,
  PackageSearch,
} from "lucide-react";
import { useStore } from "../../context/StoreContext.jsx";
import { useCart } from "../../context/CartContext.jsx";
import api from "../../config/api.js";
import ProductCard from "../../components/storefront/ProductCard.jsx";
import ProductDetailModal from "../../components/storefront/ProductDetailModal.jsx";

export default function StoreHome() {
  const { slug, store, categories: ctxCategories } = useStore() || {};
  const { setIsOpen, totalCount } = useCart() || {};
  const settings = store?.settings || store || {};

  const [products, setProducts] = useState([]);
  const [subcategories, setSubcategories] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  const [selectedCat, setSelectedCat] = useState("all");
  const [selectedSub, setSelectedSub] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedProduct, setSelectedProduct] = useState(null);

  useEffect(() => {
    if (!slug) return;
    setLoadingProducts(true);
    api
      .get(`/public/${slug}/products`)
      .then((res) => {
        const payload = res.data?.data;
        const list = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.products)
            ? payload.products
            : [];
        setProducts(list);
        if (Array.isArray(payload?.subcategories)) {
          setSubcategories(payload.subcategories);
        }
      })
      .catch(() => setProducts([]))
      .finally(() => setLoadingProducts(false));
  }, [slug]);

  const categories = Array.isArray(ctxCategories) ? ctxCategories : [];

  const visibleSubcategories =
    selectedCat === "all"
      ? []
      : subcategories.filter(
          (s) => String(s.category_id) === String(selectedCat),
        );

  const filteredProducts = products.filter((p) => {
    const matchesSearch =
      (p.name || "").toLowerCase().includes(search.toLowerCase()) ||
      (p.description || "").toLowerCase().includes(search.toLowerCase());

    if (!matchesSearch) return false;
    if (selectedCat === "all") return true;
    if (String(p.category_id) !== String(selectedCat)) return false;
    if (
      selectedSub !== "all" &&
      String(p.subcategory_id) !== String(selectedSub)
    ) {
      return false;
    }
    return true;
  });

  const handleSelectCat = (catId) => {
    setSelectedCat(catId);
    setSelectedSub("all");
  };

  if (!store) return null;

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 sm:py-8 space-y-8">
      {/* Hero Banner Moderno */}
      <section
        className="relative rounded-3xl overflow-hidden shadow-md text-white"
        style={{ backgroundColor: "var(--color-primary, #0F172A)" }}
      >
        {settings.banner_url ? (
          <>
            <img
              src={settings.banner_url}
              alt={settings.hero_title || store.name}
              className="w-full h-60 sm:h-80 object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/45 to-transparent" />
          </>
        ) : (
          <div
            className="w-full h-56 sm:h-68 opacity-25"
            style={{
              backgroundImage:
                "radial-gradient(circle at 80% 20%, rgba(255,255,255,0.45), transparent 55%)",
            }}
          />
        )}

        <div className="absolute inset-0 flex flex-col justify-center px-6 sm:px-12 max-w-2xl space-y-3">
          <span
            className="inline-flex items-center gap-1.5 w-fit px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider text-white shadow-xs"
            style={{ backgroundColor: "var(--color-accent, #10B981)" }}
          >
            <Sparkles className="w-3 h-3" /> Catálogo Oficial
          </span>

          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-[1.12] drop-shadow-xs">
            {settings.hero_title || `Bienvenidos a ${store.name}`}
          </h1>

          {settings.hero_subtitle && (
            <p className="text-sm sm:text-base text-white/90 leading-relaxed max-w-xl">
              {settings.hero_subtitle}
            </p>
          )}
        </div>
      </section>

      {/* Barra de Búsqueda y Navegación de Categorías */}
      <section className="bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {/* Buscador */}
          <div className="relative flex-1 max-w-lg">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, marca o descripción..."
              className="w-full pl-10 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-300 transition"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Limpiar búsqueda"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="text-xs font-semibold text-slate-500">
            Mostrando{" "}
            <strong className="text-slate-900">
              {filteredProducts.length}
            </strong>{" "}
            {filteredProducts.length === 1 ? "producto" : "productos"}
          </div>
        </div>

        {/* Pills de Categorías */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => handleSelectCat("all")}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition cursor-pointer ${
              selectedCat === "all"
                ? "text-white shadow-sm"
                : "bg-slate-100/80 text-slate-700 hover:bg-slate-200/70"
            }`}
            style={
              selectedCat === "all"
                ? { backgroundColor: "var(--color-primary, #0f172a)" }
                : undefined
            }
          >
            Todos ({products.length})
          </button>

          {categories.map((cat) => {
            const active = String(selectedCat) === String(cat.id);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => handleSelectCat(cat.id)}
                className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition cursor-pointer ${
                  active
                    ? "text-white shadow-sm"
                    : "bg-slate-100/80 text-slate-700 hover:bg-slate-200/70"
                }`}
                style={
                  active
                    ? { backgroundColor: "var(--color-primary, #0f172a)" }
                    : undefined
                }
              >
                {cat.name}
              </button>
            );
          })}
        </div>

        {/* Subcategorías */}
        {visibleSubcategories.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-slate-100">
            <span className="text-xs font-bold text-slate-400 inline-flex items-center gap-1 mr-1">
              <SlidersHorizontal className="w-3.5 h-3.5" /> Subcategoría:
            </span>
            <button
              type="button"
              onClick={() => setSelectedSub("all")}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                selectedSub === "all"
                  ? "text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
              }`}
              style={
                selectedSub === "all"
                  ? { backgroundColor: "var(--color-secondary, #2563eb)" }
                  : undefined
              }
            >
              Ver todo
            </button>
            {visibleSubcategories.map((sub) => {
              const active = String(selectedSub) === String(sub.id);
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setSelectedSub(sub.id)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    active
                      ? "text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200/70"
                  }`}
                  style={
                    active
                      ? { backgroundColor: "var(--color-secondary, #2563eb)" }
                      : undefined
                  }
                >
                  {sub.name}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Grilla de Productos / Skeletons */}
      {loadingProducts ? (
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <div
              key={n}
              className="bg-white rounded-2xl border border-slate-200/80 p-3.5 space-y-3 animate-pulse"
            >
              <div className="aspect-square rounded-xl bg-slate-200/80" />
              <div className="h-4 bg-slate-200/80 rounded w-3/4" />
              <div className="h-3 bg-slate-100 rounded w-1/2" />
              <div className="h-9 bg-slate-200/80 rounded-xl w-full mt-2" />
            </div>
          ))}
        </section>
      ) : filteredProducts.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200/80 p-14 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <PackageSearch className="w-6 h-6" />
          </div>
          <h3 className="font-extrabold text-slate-900 text-base">
            No encontramos productos con ese filtro
          </h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Probá limpiando el buscador o seleccionando otra categoría del
            catálogo.
          </p>
          {(search || selectedCat !== "all") && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                handleSelectCat("all");
              }}
              className="mt-2 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
              style={{ backgroundColor: "var(--color-primary, #0f172a)" }}
            >
              Ver todo el catálogo
            </button>
          )}
        </div>
      ) : (
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
          {filteredProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              onOpenDetail={setSelectedProduct}
            />
          ))}
        </section>
      )}

      {/* Barra flotante inferior en móvil cuando hay productos en el carrito */}
      {totalCount > 0 && (
        <div className="sm:hidden fixed bottom-4 left-4 right-20 z-20">
          <button
            type="button"
            onClick={() => setIsOpen?.(true)}
            className="w-full py-3.5 px-4 rounded-2xl text-white font-extrabold text-xs shadow-xl flex items-center justify-between cursor-pointer"
            style={{ backgroundColor: "var(--color-primary, #0F172A)" }}
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingBag className="w-4 h-4" /> Ver pedido ({totalCount})
            </span>
            <span>Finalizar &rarr;</span>
          </button>
        </div>
      )}

      {/* Modal de Galería y Detalle */}
      <ProductDetailModal
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
      />
    </div>
  );
}
