import React, { createContext, useContext, useState, useEffect } from "react";

const CartContext = createContext();

export function CartProvider({ children }) {
  const [cartItems, setCartItems] = useState(
    JSON.parse(localStorage.getItem("strideCart")) || [],
  );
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
  const [flashSales, setFlashSales] = useState([]);

  // Fetch active flash sales to sync cart prices
  const fetchFlashSales = async () => {
    if (!window.supabase) return;
    try {
      const { data } = await window.supabase
        .from("offers")
        .select("*")
        .eq("type", "flash_sale")
        .eq("status", "Active");
      setFlashSales(data || []);
    } catch (e) {}
  };

  useEffect(() => {
    fetchFlashSales();
    // Listen for global refresh
    window.addEventListener("refreshFlashSales", fetchFlashSales);
    return () => window.removeEventListener("refreshFlashSales", fetchFlashSales);
  }, []);

  // 1. Sync cart to LocalStorage (DEDICATED)
  useEffect(() => {
    localStorage.setItem("strideCart", JSON.stringify(cartItems));
  }, [cartItems]);

  // 2. Apply Flash Sales (CONTROLLED)
  useEffect(() => {
    if (flashSales.length === 0) return;

    setCartItems(prev => {
      let changed = false;
      const updated = prev.map(item => {
        const sale = flashSales.find(s => s.target_product_id === item.id) || 
                     flashSales.find(s => s.target_product_id === null);
        
        const targetPrice = sale 
          ? (item.basePrice ? item.basePrice * (1 - (sale.discount_percentage / 100)) : item.price)
          : (item.basePrice || item.price);

        if (Math.abs(item.price - targetPrice) > 0.01) {
          changed = true;
          return { ...item, price: targetPrice };
        }
        return item;
      });

      return changed ? updated : prev;
    });
  }, [flashSales]); // ONLY re-run when flashSales change

  // Sync with LocalStorage whenever cart changes
  useEffect(() => {
    localStorage.setItem("strideCart", JSON.stringify(cartItems));
  }, [cartItems]);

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
        return;
      }
      calculatedDiscount = targetItem.price * (targetItem.quantity || 1) * (appliedOffer.discount_percentage / 100);
    }

    if (Math.abs(discount - calculatedDiscount) > 0.01) {
      setDiscount(calculatedDiscount);
      localStorage.setItem("strideDiscount", calculatedDiscount.toString());
    }
  }, [cartItems, appliedOffer, discount]);

  const addToCart = (product) => {
    setCartItems((prev) => {
      const existing = prev.find(
        (item) => item.id === product.id && item.size === product.size && item.color === product.color,
      );

      // Determine starting price (handle flash sale if passed, or use product.price)
      const basePrice = product.basePrice || product.price;
      const initialPrice = product.price;

      if (existing) {
        return prev.map((item) =>
          item.id === product.id && item.size === product.size && item.color === product.color
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        );
      }
      return [...prev, { ...product, basePrice, quantity: 1 }];
    });
    if (window.showToast) window.showToast(`${product.name} added to cart!`);
  };

  const updateQuantity = (index, delta) => {
    setCartItems((prev) =>
      prev.map((item, i) => {
        if (i === index) {
          const newQty = Math.max(1, item.quantity + delta);
          return { ...item, quantity: newQty };
        }
        return item;
      }),
    );
  };

  const removeFromCart = (index) => {
    setCartItems((prev) => prev.filter((_, i) => i !== index));
  };

  const clearCart = () => {
    setCartItems([]);
    setAppliedOffer(null);
    setDiscount(0);
    localStorage.removeItem("strideDiscount");
    localStorage.removeItem("strideAppliedOffer");
  };

  return (
    <CartContext.Provider
      value={{
        cartItems,
        setCartItems,
        addToCart,
        updateQuantity,
        removeFromCart,
        isCartOpen,
        setIsCartOpen,
        discount,
        setDiscount,
        clearCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => useContext(CartContext);
