import { createContext, useContext, useState, useEffect, useCallback, useMemo } from "react";

const CurrencyContext = createContext();

export const CurrencyProvider = ({ children }) => {
  const [currency, setCurrency] = useState(localStorage.getItem("strideCurrency") || "USD");
  const [rate, setRate] = useState(parseFloat(localStorage.getItem("strideExchangeRate")) || 1);
  const [symbol, setSymbol] = useState(localStorage.getItem("strideCurrencySymbol") || "$");
  const [currencyReady, setCurrencyReady] = useState(() =>
    Boolean(localStorage.getItem("strideCurrencyTime"))
  );

  const updateCurrencyState = useCallback((newCurrency, newRate, newSymbol) => {
    setCurrency(newCurrency);
    setRate(newRate);
    setSymbol(newSymbol);
    setCurrencyReady(true);

    localStorage.setItem("strideCurrency", newCurrency);
    localStorage.setItem("strideExchangeRate", newRate);
    localStorage.setItem("strideCurrencySymbol", newSymbol);
    localStorage.setItem("strideCurrencyTime", String(Date.now()));
  }, []);

  useEffect(() => {
    const handleUpdate = () => {
      setCurrency(localStorage.getItem("strideCurrency") || "USD");
      setRate(parseFloat(localStorage.getItem("strideExchangeRate")) || 1);
      setSymbol(localStorage.getItem("strideCurrencySymbol") || "$");
      setCurrencyReady(true);
    };

    const fallbackTimer = !currencyReady
      ? setTimeout(() => setCurrencyReady(true), 800)
      : null;

    window.addEventListener("currencyUpdated", handleUpdate);
    return () => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      window.removeEventListener("currencyUpdated", handleUpdate);
    };
  }, [currencyReady]);

  const formatPrice = useCallback((amount) => {
    if (!currencyReady) {
      return "—";
    }
    if (amount === undefined || amount === null || isNaN(Number(amount))) {
      return `${symbol} 0`;
    }
    const num = Number(amount);
    const converted = Math.round(num * (rate || 1));

    if (currency === "PKR") {
      return `Rs ${converted.toLocaleString()}`;
    }

    try {
      const formatter = new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: currency || "USD",
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      });
      return formatter.format(converted);
    } catch {
      return `${symbol}${converted.toLocaleString()}`;
    }
  }, [currency, rate, symbol, currencyReady]);

  useEffect(() => {
    window.formatPrice = formatPrice;
  }, [formatPrice]);

  const value = useMemo(
    () => ({
      currency,
      rate,
      symbol,
      currencyReady,
      updateCurrencyState,
      formatPrice,
    }),
    [currency, rate, symbol, currencyReady, updateCurrencyState, formatPrice],
  );

  return (
    <CurrencyContext.Provider value={value}>
      {children}
    </CurrencyContext.Provider>
  );
};

export const useCurrency = () => useContext(CurrencyContext);
