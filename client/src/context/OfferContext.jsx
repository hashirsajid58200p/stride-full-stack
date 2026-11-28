import { createContext, useContext, useState, useEffect } from "react";
import { getApiUrl } from "../utils/apiConfig";

const OfferContext = createContext();

export function OfferProvider({ children }) {
  const [flashSales, setFlashSales] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchFlashSales = async () => {
    try {
      const res = await fetch(getApiUrl("/api/offers/flash-sales"));
      if (res.ok) {
        const json = await res.json();
        setFlashSales(Array.isArray(json.flashSales) ? json.flashSales : []);
        return;
      }

      if (window.supabase) {
        const { data, error } = await window.supabase
          .from("offers")
          .select("id, type, target_product_id, discount_percentage, valid_until, status")
          .eq("type", "flash_sale")
          .eq("status", "Active");
        if (error) throw error;
        setFlashSales(data || []);
      }
    } catch (err) {
      console.error("Error fetching flash sales:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(fetchFlashSales, 0);
    return () => clearTimeout(t);
  }, []);

  const getDiscountedPrice = (product) => {
    if (!product || flashSales.length === 0) return product?.price || 0;

    // 1. Check for specific product flash sale
    const specificSale = flashSales.find(s => s.target_product_id === product.id);
    if (specificSale) {
      return product.price * (1 - (specificSale.discount_percentage / 100));
    }

    // 2. Check for general flash sale (target_product_id is null)
    const generalSale = flashSales.find(s => s.target_product_id === null);
    if (generalSale) {
      return product.price * (1 - (generalSale.discount_percentage / 100));
    }

    return product.price;
  };

  const getProductFlashSale = (product) => {
    if (!product || flashSales.length === 0) return null;
    return flashSales.find(s => s.target_product_id === product.id) || 
           flashSales.find(s => s.target_product_id === null) || 
           null;
  };

  return (
    <OfferContext.Provider value={{ flashSales, getDiscountedPrice, getProductFlashSale, refreshFlashSales: fetchFlashSales, loading }}>
      {children}
    </OfferContext.Provider>
  );
}

export const useOffers = () => useContext(OfferContext);
