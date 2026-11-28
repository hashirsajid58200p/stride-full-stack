import { useState, useEffect, useCallback } from "react";
import { getApiUrl } from "../../../utils/apiConfig";
import styles from "./Coupon.module.css";

export default function Coupon() {
  const [code, setCode] = useState("");
  const [status, setStatus] = useState(() => {
    try {
      return localStorage.getItem("strideAppliedOffer") ? "applied" : "idle";
    } catch {
      return "idle";
    }
  }); // 'idle' | 'loading' | 'applied'
  const [appliedCode, setAppliedCode] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("strideAppliedOffer") || "null");
      return saved?.code || "";
    } catch {
      return "";
    }
  });

  const handleReset = useCallback(() => {
    localStorage.removeItem("strideAppliedOffer");
    localStorage.removeItem("strideDiscount");
    setCode("");
    setAppliedCode("");
    setStatus("idle");
    window.dispatchEvent(new CustomEvent("couponApplied", { detail: { offer: null } }));
  }, []);

  useEffect(() => {
    window.resetCouponComponent = handleReset;
    return () => {
      delete window.resetCouponComponent;
    };
  }, [handleReset]);

  const handleApply = async () => {
    const trimmedCode = code.trim();

    if (!trimmedCode) {
      if (typeof window.showToast === "function") {
        window.showToast("Please enter a discount code.", "error");
      }
      return;
    }

    setStatus("loading");

    try {
      const response = await fetch(getApiUrl("/api/offers/validate"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: trimmedCode }),
      });
      const result = await response.json();

      if (!response.ok || !result.offer) {
        throw new Error(result.error || "Invalid or expired discount code.");
      }

      const offer = result.offer;
      localStorage.setItem("strideAppliedOffer", JSON.stringify(offer));

      window.dispatchEvent(
        new CustomEvent("couponApplied", {
          detail: { offer, code: trimmedCode },
        }),
      );

      setAppliedCode(offer.code || trimmedCode);
      setStatus("applied");
      setCode("");
    } catch (err) {
      console.error("Coupon verification failed:", err);
      if (typeof window.showToast === "function") {
        window.showToast(err.message, "error");
      } else {
        alert(err.message);
      }
      handleReset();
    }
  };

  return (
    <div className={styles.wrapper}>
      <input
        type="text"
        placeholder={
          status === "applied"
            ? `Code ${appliedCode} Applied!`
            : "Discount code"
        }
        value={code}
        onChange={(e) => setCode(e.target.value)}
        disabled={status === "applied" || status === "loading"}
      />
      <button
        type="button"
        onClick={handleApply}
        disabled={status === "applied" || status === "loading"}
      >
        {status === "loading"
          ? "Verifying..."
          : status === "applied"
            ? "Applied"
            : "Apply"}
      </button>
    </div>
  );
}
