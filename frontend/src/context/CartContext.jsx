import { createContext, useContext, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { isCountable, priceCart, snapToStep, stepOf } from "../utils/units.js";

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const { slug } = useParams();
  const storageKey = `saas_cart_${slug}`;

  const [items, setItems] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(items));
    } catch (e) {
      console.error("Error guardando carrito:", e);
    }
  }, [items, storageKey]);

  const addItem = (product, variant, quantity) => {
    const step = stepOf(product);
    quantity = snapToStep(quantity ?? step, step);
    const unitPrice = Number(variant.price_override ?? product.base_price);
    const primaryImg = product.images?.[0]?.image_url || null;

    setItems((prev) => {
      const existingIndex = prev.findIndex((i) => i.variant_id === variant.id);
      if (existingIndex > -1) {
        const updated = [...prev];
        const nextQty = Math.min(
          Number(variant.stock),
          snapToStep(updated[existingIndex].quantity + quantity, step),
        );
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: nextQty,
        };
        return updated;
      }
      return [
        ...prev,
        {
          product_id: product.id,
          variant_id: variant.id,
          name: product.name,
          variant_label: `${variant.attribute_name}: ${variant.attribute_value}`,
          unit_price: unitPrice,
          price_tiers: product.price_tiers || [],
          unit_type: product.unit_type,
          min_step: step,
          max_stock: Number(variant.stock),
          image_url: primaryImg,
          quantity: Math.min(Number(variant.stock), quantity),
        },
      ];
    });
    setIsOpen(true);
  };

  const updateQuantity = (variantId, quantity) => {
    setItems((prev) =>
      prev.flatMap((item) => {
        if (item.variant_id !== variantId) return [item];
        const step = Number(item.min_step) > 0 ? Number(item.min_step) : 1;
        if (quantity < step - 1e-9) return [];
        return [{ ...item, quantity: Math.min(item.max_stock, snapToStep(quantity, step)) }];
      }),
    );
  };

  const removeItem = (variantId) => {
    setItems((prev) => prev.filter((item) => item.variant_id !== variantId));
  };

  const clearCart = () => setItems([]);

  // Precios con descuento por cantidad, calculados igual que en el servidor
  const pricedItems = priceCart(items);
  const subtotal = Number(pricedItems.reduce((sum, item) => sum + item.line_total, 0).toFixed(2));
  // Piezas para lo que se cuenta por unidad; 1 por línea para lo que se vende por peso o medida
  const totalCount = items.reduce(
    (sum, item) => sum + (isCountable(item.unit_type) ? item.quantity : 1),
    0,
  );

  return (
    <CartContext.Provider
      value={{
        items: pricedItems,
        isOpen,
        setIsOpen,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        subtotal,
        totalCount,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => useContext(CartContext);
