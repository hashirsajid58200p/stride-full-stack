/**
 * currencyHelper.js
 * Handles IP-based currency detection and global price formatting.
 */

import { getApiUrl } from "./apiConfig";

// Cache values in memory to avoid hitting localStorage on every render
let cachedCurrency = localStorage.getItem("strideCurrency") || "USD";
let cachedRate = parseFloat(localStorage.getItem("strideExchangeRate")) || 1;
let cachedSymbol = localStorage.getItem("strideCurrencySymbol") || "$";
let cachedCountry = localStorage.getItem("strideDetectedCountry") || "";
let currencyReady = Boolean(localStorage.getItem("strideCurrencyTime"));
let cachedFormatter = null;
let detectPromise = null;

function getFormatter(currencyCode) {
  if (!cachedFormatter || cachedFormatter._currencyCode !== currencyCode) {
    const fmt = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currencyCode,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    });
    fmt._currencyCode = currencyCode;
    cachedFormatter = fmt;
  }
  return cachedFormatter;
}

// Sync in-memory caches if storage changes across tabs
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === "strideCurrency") {
      cachedCurrency = e.newValue || "USD";
      cachedFormatter = null;
    } else if (e.key === "strideExchangeRate") {
      cachedRate = parseFloat(e.newValue) || 1;
    } else if (e.key === "strideCurrencySymbol") {
      cachedSymbol = e.newValue || "$";
    } else if (e.key === "strideDetectedCountry") {
      cachedCountry = e.newValue || "";
    }
  });
}

// 1. Global Format Function (Optimized: zero localStorage reads in hot render path)
window.formatPrice = (amount) => {
  if (!currencyReady) {
    return "—";
  }
  const num = Number(amount) || 0;
  const converted = Math.round(num * cachedRate);

  if (cachedCurrency === "PKR") {
    return `Rs ${converted.toLocaleString()}`;
  }

  try {
    return getFormatter(cachedCurrency).format(converted);
  } catch {
    return `${cachedSymbol}${converted.toLocaleString()}`;
  }
};

function detectTimezoneFallback() {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  if (tz.includes("Karachi")) return { currency: "PKR", country: "Pakistan" };
  if (tz.includes("Kolkata") || tz.includes("Calcutta")) return { currency: "INR", country: "India" };
  if (tz.includes("London")) return { currency: "GBP", country: "United Kingdom" };
  if (tz.includes("Berlin") || tz.includes("Paris")) return { currency: "EUR", country: "Germany" };
  if (tz.includes("Dubai")) return { currency: "AED", country: "United Arab Emirates" };
  if (tz.includes("Toronto") || tz.includes("Vancouver")) return { currency: "CAD", country: "Canada" };
  if (tz.includes("Sydney") || tz.includes("Melbourne")) return { currency: "AUD", country: "Australia" };
  return { currency: "USD", country: "" };
}

export const getDetectedCountry = () => cachedCountry || localStorage.getItem("strideDetectedCountry") || "";

// 2. Detection Logic (Deduplicated single-flight with country caching)
export const initCurrencyDetection = async () => {
  if (detectPromise) return detectPromise;

  const lastTime = localStorage.getItem("strideCurrencyTime");
  if (lastTime && Date.now() - parseInt(lastTime, 10) < 3600000) {
    return { currency: cachedCurrency, country: cachedCountry };
  }

  detectPromise = (async () => {
    const detectGeo = async () => {
      try {
        const res = await fetch(getApiUrl("/api/currency/detect-ip"));
        if (res.ok) {
          const data = await res.json();
          if (data.success && data.currency) {
            return { currency: data.currency, country: data.country || "" };
          }
          const fb = detectTimezoneFallback();
          return { currency: fb.currency, country: data.country || fb.country };
        }
      } catch {
        // Fallback below
      }
      return detectTimezoneFallback();
    };
    const { currency: detectedCurrency, country: detectedCountry } = await detectGeo();

    try {
      const detectedSymbol = getSymbolFromCurrency(detectedCurrency);
      let nextRate = 1;

      if (detectedCurrency !== "USD") {
        const rateRes = await fetch(getApiUrl(`/api/currency?target=${encodeURIComponent(detectedCurrency)}`));
        const rateData = await rateRes.json();
        if (rateData.rate) nextRate = rateData.rate;
      }

      cachedCurrency = detectedCurrency;
      cachedRate = nextRate;
      cachedSymbol = detectedSymbol;
      cachedCountry = detectedCountry;
      cachedFormatter = null;
      currencyReady = true;

      localStorage.setItem("strideCurrency", detectedCurrency);
      localStorage.setItem("strideExchangeRate", String(nextRate));
      localStorage.setItem("strideCurrencyTime", String(Date.now()));
      localStorage.setItem("strideCurrencySymbol", detectedSymbol);
      if (detectedCountry) localStorage.setItem("strideDetectedCountry", detectedCountry);

      window.dispatchEvent(new Event("currencyUpdated"));
    } catch {
      currencyReady = true;
      window.dispatchEvent(new Event("currencyUpdated"));
    } finally {
      currencyReady = true;
      detectPromise = null;
    }

    return { currency: detectedCurrency, country: detectedCountry };
  })();

  return detectPromise;
};

const getSymbolFromCurrency = (currency) => {
  const symbols = {
    USD: "$",
    PKR: "Rs",
    GBP: "£",
    EUR: "€",
    INR: "₹",
    AED: "DH",
    CAD: "C$",
    AUD: "A$",
  };
  return symbols[currency] || currency;
};
