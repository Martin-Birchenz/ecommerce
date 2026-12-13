import { Plus } from "lucide-react";
import { useCart } from "../../context/CartContext.jsx";
import { money, priceOf, unitLabel } from "../../utils/units.js";

export default function ProductCard({ product, onOpenDetail }) {
  const { addItem } = useCart();
  const variants = product.variants || [];
  const available = variants.filter((v) => Number(v.stock) > 0);
  const firstVariant = available[0] || variants[0];
  const isOutOfStock = available.length === 0;
  const hasOptions = variants.length > 1;

  const prices = variants.map((v) => priceOf(product, v));
  const minPrice = prices.length ? Math.min(...prices) : Number(product.base_price);
  const variesInPrice = prices.length > 1 && Math.max(...prices) !== minPrice;

  const comparePrice = product.compare_at_price ? Number(product.compare_at_price) : null;
  const hasDiscount = comparePrice && comparePrice > minPrice;
  const discountPercent = hasDiscount ? Math.round(((comparePrice - minPrice) / comparePrice) * 100) : 0;
  const lowStock = !isOutOfStock && available.every((v) => Number(v.stock) <= Number(v.min_stock_alert || 0));

  const image = product.images?.[0]?.image_url;

  return (
    <article className="group flex flex-col">
      <button
        type="button"
        onClick={() => onOpenDetail?.(product)}
        aria-label={`Ver ${product.name}`}
        className="relative block w-full aspect-[4/5] overflow-hidden rounded-sm cursor-pointer"
        style={{ backgroundColor: "var(--color-surface, #F1F5F9)" }}
      >
        {image ? (
          <img
            src={image}
            alt=""
            loading="lazy"
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <span
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center font-heading text-6xl font-bold opacity-15"
          >
            {product.name?.[0]?.toUpperCase()}
          </span>
        )}

        <span className="absolute top-2.5 left-2.5 flex flex-col items-start gap-1">
          {hasDiscount && (
            <span
              className="px-2 py-0.5 rounded-sm text-[11px] font-bold text-white"
              style={{ backgroundColor: "var(--color-accent, #10B981)" }}
            >
              −{discountPercent}%
            </span>
          )}
          {product.price_tiers?.length > 0 && (
            <span className="px-2 py-0.5 rounded-sm text-[11px] font-bold bg-white/90 text-black">
              Mayorista −{Math.max(...product.price_tiers.map((t) => t.discount_pct))}%
            </span>
          )}
          {lowStock && (
            <span className="px-2 py-0.5 rounded-sm text-[11px] font-bold bg-white/90 text-[#7C2D12]">
              Quedan pocos
            </span>
          )}
        </span>

        {isOutOfStock && (
          <span className="absolute inset-0 bg-white/70 flex items-center justify-center">
            <span className="px-3 py-1 rounded-sm bg-black text-white text-xs font-bold tracking-wide">
              SIN STOCK
            </span>
          </span>
        )}
      </button>

      <div className="pt-3 flex-1 flex flex-col gap-1">
        <h3 className="font-heading text-[15px] font-semibold leading-snug line-clamp-2">
          <button
            type="button"
            onClick={() => onOpenDetail?.(product)}
            className="text-left hover:underline underline-offset-2 cursor-pointer"
          >
            {product.name}
          </button>
        </h3>
        <p className="m-0 text-sm">
          {hasDiscount && (
            <span className="mr-1.5 opacity-50 line-through tabular-nums">{money(comparePrice)}</span>
          )}
          <span className="font-bold tabular-nums">
            {variesInPrice ? "desde " : ""}
            {money(minPrice)}
          </span>
          <span className="opacity-60"> / {unitLabel(product.unit_type)}</span>
        </p>

        <div className="mt-auto pt-2">
          {hasOptions ? (
            <button
              type="button"
              disabled={isOutOfStock}
              onClick={() => onOpenDetail?.(product)}
              className="w-full h-10 rounded-full border text-sm font-semibold transition hover:opacity-80 disabled:opacity-40 cursor-pointer"
              style={{ borderColor: "currentColor" }}
            >
              Elegir {variants[0]?.attribute_name?.toLowerCase() || "opción"}
            </button>
          ) : (
            <button
              type="button"
              disabled={isOutOfStock}
              onClick={() => addItem(product, firstVariant)}
              aria-label={`Agregar ${product.name} al pedido`}
              className="w-full h-10 rounded-full text-sm font-bold text-white inline-flex items-center justify-center gap-1.5 transition hover:opacity-90 disabled:opacity-40 cursor-pointer"
              style={{ backgroundColor: "var(--color-primary, #111827)" }}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Agregar
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
