import { useEffect, useRef, useState } from "react";
import { X, Minus, Plus, Share2 } from "lucide-react";
import { useCart } from "../../context/CartContext.jsx";
import { formatQty, money, priceOf, snapToStep, stepOf, tierPct, unitLabel } from "../../utils/units.js";

export default function ProductDetailModal({ product, onClose }) {
  if (!product) return null;
  // La key reinicia el estado interno (imagen, opción, cantidad) al cambiar de producto
  return <ProductDetail key={product.id} product={product} onClose={onClose} />;
}

function ProductDetail({ product, onClose }) {
  const { addItem } = useCart();
  const closeRef = useRef(null);
  const step = stepOf(product);
  const variants = product.variants || [];
  const images = product.images || [];

  const [imageIdx, setImageIdx] = useState(0);
  const [variantId, setVariantId] = useState(
    (variants.find((v) => Number(v.stock) > 0) || variants[0])?.id ?? null,
  );
  const [quantity, setQuantity] = useState(step);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const variant = variants.find((v) => v.id === variantId) || variants[0];
  const unitPrice = priceOf(product, variant);
  const maxStock = variant ? Number(variant.stock) : 0;
  const isOutOfStock = maxStock < step;
  const comparePrice = product.compare_at_price ? Number(product.compare_at_price) : null;
  const hasDiscount = comparePrice && comparePrice > unitPrice;
  const tiers = product.price_tiers || [];
  const pct = tierPct(tiers, quantity);
  const lineTotal = Number((unitPrice * (1 - pct / 100) * quantity).toFixed(2));

  const change = (delta) =>
    setQuantity((q) => Math.min(maxStock, Math.max(step, snapToStep(q + delta, step))));

  const handleAdd = () => {
    if (!variant || isOutOfStock) return;
    addItem(product, variant, quantity);
    onClose();
  };

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: product.name, url });
      } else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch {
      /* el usuario canceló */
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-title"
        className="relative w-full sm:max-w-4xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-md grid md:grid-cols-2"
        style={{ backgroundColor: "var(--color-bg, #FFFFFF)", color: "var(--color-text, #111827)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="absolute top-3 right-3 z-10 w-10 h-10 rounded-full bg-white/90 text-black flex items-center justify-center cursor-pointer"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>

        <div className="p-3 sm:p-4 flex flex-col gap-2" style={{ backgroundColor: "var(--color-surface, #F1F5F9)" }}>
          <div className="relative aspect-square overflow-hidden rounded-sm">
            {images.length > 0 ? (
              <img src={images[imageIdx]?.image_url} alt={product.name} className="w-full h-full object-cover" />
            ) : (
              <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center font-heading text-8xl font-bold opacity-15">
                {product.name?.[0]?.toUpperCase()}
              </span>
            )}
          </div>
          {images.length > 1 && (
            <div className="flex gap-2 overflow-x-auto">
              {images.map((img, idx) => (
                <button
                  key={img.id || idx}
                  type="button"
                  aria-label={`Ver foto ${idx + 1}`}
                  aria-pressed={idx === imageIdx}
                  onClick={() => setImageIdx(idx)}
                  className={`w-16 h-16 shrink-0 rounded-sm overflow-hidden border-2 cursor-pointer ${idx === imageIdx ? "" : "border-transparent opacity-60 hover:opacity-100"}`}
                  style={idx === imageIdx ? { borderColor: "var(--color-primary, #111827)" } : undefined}
                >
                  <img src={img.image_url} alt="" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="p-6 sm:p-8 flex flex-col gap-5">
          <div>
            <p className="m-0 text-xs font-semibold tracking-[0.14em] uppercase opacity-60">
              {product.category_name}
              {product.subcategory_name ? ` · ${product.subcategory_name}` : ""}
            </p>
            <h2 id="product-title" className="mt-2 font-heading text-3xl font-bold leading-tight tracking-tight">
              {product.name}
            </h2>
            <p className="mt-3 text-xl">
              <span className="font-bold tabular-nums">{money(unitPrice)}</span>
              <span className="text-sm opacity-60"> por {unitLabel(product.unit_type)}</span>
              {hasDiscount && (
                <span className="ml-2 text-sm opacity-50 line-through tabular-nums">{money(comparePrice)}</span>
              )}
            </p>
          </div>

          {tiers.length > 0 && (
            <div className="rounded-md border border-current/15 p-3 text-sm">
              <p className="m-0 font-semibold">Precio por cantidad</p>
              <ul className="m-0 mt-1 p-0 list-none space-y-0.5">
                {tiers.map((t) => (
                  <li key={t.min_qty} className={pct === t.discount_pct ? "font-bold" : "opacity-75"}>
                    Desde {formatQty(t.min_qty, product.unit_type)}: {money(unitPrice * (1 - t.discount_pct / 100))} por {unitLabel(product.unit_type)} (−{t.discount_pct}%)
                  </li>
                ))}
              </ul>
              <p className="m-0 mt-1 text-xs opacity-60">Se suman todas las opciones de este producto.</p>
            </div>
          )}

          {product.description && (
            <p className="m-0 text-sm leading-relaxed opacity-80 whitespace-pre-line">{product.description}</p>
          )}

          {variants.length > 1 && (
            <fieldset className="m-0 p-0 border-0">
              <legend className="text-sm font-semibold mb-2">{variant?.attribute_name || "Opción"}</legend>
              <div className="flex flex-wrap gap-2">
                {variants.map((v) => {
                  const selected = v.id === variant?.id;
                  const disabled = Number(v.stock) < step;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      aria-pressed={selected}
                      disabled={disabled}
                      onClick={() => {
                        setVariantId(v.id);
                        setQuantity(step);
                      }}
                      className={`h-10 px-4 rounded-full border text-sm font-medium cursor-pointer disabled:opacity-35 disabled:line-through disabled:cursor-not-allowed ${selected ? "text-white border-transparent" : ""}`}
                      style={selected ? { backgroundColor: "var(--color-primary, #111827)" } : { borderColor: "currentColor" }}
                    >
                      {v.attribute_value}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          <div className="mt-auto pt-5 border-t border-black/10 flex flex-col gap-3">
            {isOutOfStock ? (
              <p className="m-0 text-sm font-semibold text-red-700">Sin stock en esta opción</p>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold">Cantidad</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Quitar ${formatQty(step, product.unit_type)}`}
                    disabled={quantity <= step}
                    onClick={() => change(-step)}
                    className="w-10 h-10 rounded-full border flex items-center justify-center disabled:opacity-30 cursor-pointer"
                    style={{ borderColor: "currentColor" }}
                  >
                    <Minus className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <output aria-live="polite" className="min-w-[5rem] text-center font-bold tabular-nums">
                    {formatQty(quantity, product.unit_type)}
                  </output>
                  <button
                    type="button"
                    aria-label={`Sumar ${formatQty(step, product.unit_type)}`}
                    disabled={quantity + step > maxStock + 1e-9}
                    onClick={() => change(step)}
                    className="w-10 h-10 rounded-full border flex items-center justify-center disabled:opacity-30 cursor-pointer"
                    style={{ borderColor: "currentColor" }}
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
            <button
              type="button"
              disabled={isOutOfStock}
              onClick={handleAdd}
              className="h-12 rounded-full text-white font-bold text-sm flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-40 cursor-pointer"
              style={{ backgroundColor: "var(--color-primary, #111827)" }}
            >
              Agregar al pedido · {money(lineTotal)}
            </button>
            <button
              type="button"
              onClick={share}
              className="h-10 inline-flex items-center justify-center gap-2 text-sm font-medium opacity-70 hover:opacity-100 cursor-pointer"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" />
              {copied ? "Link copiado" : "Compartir este producto"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
