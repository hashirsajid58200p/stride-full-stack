import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useOffers } from "./OfferContext";

const CartContext = createContext();

export function CartProvider({ children }) {
  const { flashSales, refreshFlashSales } = useOffers();
  const [cartItems, setCartItems] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("strideCart")) || [];
    } catch {
      return [];
    }
  });
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [discount, setDiscount] = useState(
    parseFloat(localStorage.getItem("strideDiscount")) || 0,
  );
  const [appliedOffer, setAppliedOffer] = useState(() => {
    try {
      const saved = localStorage.getItem("strideAppliedOffer");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const handleRefresh = () => {
      if (refreshFlashSales) refreshFlashSales();
    };
    window.addEventListener("refreshFlashSales", handleRefresh);
    return () => window.removeEventListener("refreshFlashSales", handleRefresh);
  }, [refreshFlashSales]);

  const lastSavedCartRef = useRef(localStorage.getItem("strideCart") || "[]");
  const saveTimerRef = useRef(null);

  // 1. Sync cart to LocalStorage (debounced 300ms, skip unchanged payloads)
  useEffect(() => {
    const serialized = JSON.stringify(cartItems);
    if (serialized === lastSavedCartRef.current) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      localStorage.setItem("strideCart", serialized);
      lastSavedCartRef.current = serialized;
    }, 300);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [cartItems]);

  // 2. Apply Flash Sales (CONTROLLED)
  useEffect(() => {
    const t = setTimeout(() => {
      setCartItems((prev) => {
        let changed = false;
        const updated = prev.map((item) => {
          const sale =
            flashSales.find((s) => s.target_product_id === item.id) ||
            flashSales.find((s) => s.target_product_id === null);

          const targetPrice = sale
            ? item.basePrice
              ? item.basePrice * (1 - sale.discount_percentage / 100)
              : item.price
            : item.basePrice || item.price;

          if (Math.abs(item.price - targetPrice) > 0.01) {
            changed = true;
            return { ...item, price: targetPrice };
          }
          return item;
        });

        return changed ? updated : prev;
      });
    }, 0);
    return () => clearTimeout(t);
  }, [flashSales]); // ONLY re-run when flashSales change

  // Listen for coupon application / reset events globally
  useEffect(() => {
    const handleCouponApplied = (e) => {
      const offer = e?.detail?.offer || null;
      setAppliedOffer(offer);
      if (offer) {
        localStorage.setItem("strideAppliedOffer", JSON.stringify(offer));
      } else {
        localStorage.removeItem("strideAppliedOffer");
      }
    };
    window.addEventListener("couponApplied", handleCouponApplied);
    return () => window.removeEventListener("couponApplied", handleCouponApplied);
  }, []);

  // Reactive discount calculation shared across Cart Drawer, /cart, and /checkout
  useEffect(() => {
    const t = setTimeout(() => {
      if (!appliedOffer || cartItems.length === 0) {
      if (discount !== 0) {
        setDiscount(0);
        localStorage.setItem("strideDiscount", "0");
      }
      return;
    }

    let calculatedDiscount = 0;
    if (appliedOffer.type === "coupon") {
      const mostExpensive = cartItems.reduce(
        (maxItem, item) => (item.price > maxItem.price ? item : maxItem),
        cartItems[0],
      );
      calculatedDiscount = mostExpensive.price * (appliedOffer.discount_percentage / 100);
    } else if (appliedOffer.type === "product") {
      const targetItem = cartItems.find((item) => item.id === appliedOffer.target_product_id);
      if (!targetItem) {
        setAppliedOffer(null);
        localStorage.removeItem("strideAppliedOffer");
        setDiscount(0);
        localStorage.setItem("strideDiscount", "0");
        if (window.resetCouponComponent) window.resetCouponComponent();
        return;
      }
      calculatedDiscount = targetItem.price * (targetItem.quantity || 1) * (appliedOffer.discount_percentage / 100);
    }

      if (Math.abs(discount - calculatedDiscount) > 0.01) {
        setDiscount(calculatedDiscount);
        localStorage.setItem("strideDiscount", calculatedDiscount.toString());
      }
    }, 0);
    return () => clearTimeout(t);
  }, [cartItems, appliedOffer, discount]);

  const addToCart = useCallback(
    (product) => {
      const sale =
        flashSales.find((s) => s.target_product_id === product.id) ||
        flashSales.find((s) => s.target_product_id === null);
      const basePrice = product.basePrice || product.price;
      const effectivePrice = sale
        ? basePrice * (1 - sale.discount_percentage / 100)
        : product.basePrice != null
          ? product.price
          : basePrice;

      const maxQty =
        typeof product.maxQty === "number" && Number.isFinite(product.maxQty)
          ? Math.max(0, product.maxQty)
          : null;

      let hitLimit = false;
      setCartItems((prev) => {
        const existing = prev.find(
          (item) => item.id === product.id && item.size === product.size && item.color === product.color,
        );

        if (existing) {
          const cap = maxQty ?? existing.maxQty ?? null;
          if (cap !== null && existing.quantity >= cap) {
            hitLimit = true;
            return prev;
          }
          return prev.map((item) =>
            item.id === product.id && item.size === product.size && item.color === product.color
              ? {
                  ...item,
                  price: effectivePrice,
                  basePrice,
                  maxQty: cap ?? item.maxQty,
                  quantity: item.quantity + 1,
                }
              : item,
          );
        }
        if (maxQty === 0) {
          hitLimit = true;
          return prev;
        }
        return [...prev, { ...product, price: effectivePrice, basePrice, quantity: 1 }];
      });

      if (hitLimit) {
        if (window.showToast) {
          window.showToast("Maximum available stock reached for this item.", "warning");
        }
        return;
      }
      if (window.showToast) window.showToast(`${product.name} added to cart!`);
    },
    [flashSales],
  );

  const updateQuantity = useCallback((index, delta) => {
    let hitCap = null;
    setCartItems((prev) =>
      prev.map((item, i) => {
        if (i === index) {
          const cap =
            typeof item.maxQty === "number" && Number.isFinite(item.maxQty)
              ? Math.max(1, item.maxQty)
              : null;
          if (delta > 0 && cap !== null && item.quantity >= cap) {
            hitCap = cap;
            return item;
          }
          const rawQty = item.quantity + delta;
          const newQty = cap !== null ? Math.min(cap, Math.max(1, rawQty)) : Math.max(1, rawQty);
          return { ...item, quantity: newQty };
        }
        return item;
      }),
    );
    if (hitCap !== null && window.showToast) {
      window.showToast(`Only ${hitCap} available in stock.`, "warning");
    }
  }, []);

  const removeFromCart = useCallback((index) => {
    setCartItems((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const clearCart = useCallback(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    lastSavedCartRef.current = "[]";
    setCartItems([]);
    setAppliedOffer(null);
    setDiscount(0);
    localStorage.removeItem("strideCart");
    localStorage.removeItem("strideDiscount");
    localStorage.removeItem("strideAppliedOffer");
  }, []);

  const value = useMemo(
    () => ({
      cartItems,
      setCartItems,
      addToCart,
      updateQuantity,
      removeFromCart,
      isCartOpen,
      setIsCartOpen,
      discount,
      setDiscount,
      appliedOffer,
      clearCart,
    }),
    [
      cartItems,
      addToCart,
      updateQuantity,
      removeFromCart,
      isCartOpen,
      discount,
      appliedOffer,
      clearCart,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export const useCart = () => useContext(CartContext);
