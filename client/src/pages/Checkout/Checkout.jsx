import { useCallback, useMemo, useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getApiUrl } from "../../utils/apiConfig";
import { getDetectedCountry, initCurrencyDetection } from "../../utils/currencyHelper";
import { useCart } from "../../context/CartContext";
import Coupon from "../../components/ECommerce/Coupon";
import SEO from "../../components/SEO/SEO";
import styles from "./Checkout.module.css";
import { whenFirebaseReady } from "../../utils/firebaseLoader";
import { loadSupabase } from "../../utils/supabaseLoader";
import { optimizeCloudinaryUrl } from "../../utils/imageOptimizer";
import { getAdminTestConfig } from "../../utils/testConfig";

export default function Checkout() {
  const navigate = useNavigate();
  const { cartItems, discount, appliedOffer } = useCart();

  useEffect(() => {
    if (cartItems.length === 0) {
      navigate("/cart", { replace: true });
    }
  }, [cartItems.length, navigate]);

  // Step Navigation
  const [step, setStep] = useState(1);
  const flowRef = useRef(null);

  // Auth State
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    let unsubscribe = null;
    const cancelReady = whenFirebaseReady(({ auth, onAuthStateChanged }) => {
      if (!auth) {
        setAuthLoading(false);
        return;
      }
      setCurrentUser(auth.currentUser);
      setAuthLoading(false);
      unsubscribe = onAuthStateChanged(auth, (user) => {
        setCurrentUser(user);
        setAuthLoading(false);
      });
    });
    return () => {
      cancelReady();
      if (unsubscribe) unsubscribe();
    };
  }, []);

  // Form State
  const [formData, setFormData] = useState({
    email: "",
    fname: "",
    lname: "",
    address: "",
    apartment: "",
    city: "",
    postal: "",
    country: "",
  });

  useEffect(() => {
    if (currentUser) {
      // 1. Name parsing from displayName
      let autoFname = "";
      let autoLname = "";
      if (currentUser.displayName) {
        const parts = currentUser.displayName.trim().split(/\s+/);
        autoFname = parts[0] || "";
        autoLname = parts.slice(1).join(" ") || "";
      }

      // 2. Extra profile info from localStorage
      let extraData = {};
      try {
        const stored = localStorage.getItem(`stride_profile_${currentUser.uid}`);
        if (stored) extraData = JSON.parse(stored);
      } catch {
        /* ignore profile cache */
      }

      const t = setTimeout(() => {
        setFormData((prev) => ({
          ...prev,
          email: prev.email || currentUser.email || "",
          fname: prev.fname || autoFname || "",
          lname: prev.lname || autoLname || "",
          address: prev.address || extraData.address || "",
          city: prev.city || extraData.city || "",
          postal: prev.postal || extraData.postalCode || "",
        }));
      }, 0);
      return () => clearTimeout(t);
    }
  }, [currentUser]);
  const [countryError, setCountryError] = useState(false);

  // Dropdown State
  const [countries, setCountries] = useState([]);
  const [searchCountryQuery, setSearchCountryQuery] = useState("");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  // Shipping & Payment State
  const [shippingOptions, setShippingOptions] = useState([]);
  const [shippingLoading, setShippingLoading] = useState(true);
  const [shippingError, setShippingError] = useState(null);
  const [selectedShippingId, setSelectedShippingId] = useState(null);
  const [selectedShippingCost, setSelectedShippingCost] = useState(0);
  const [selectedShippingTitle, setSelectedShippingTitle] = useState("");

  // Identify which item gets the discount for UI display
  const discountedItemId = useMemo(() => {
    if (!appliedOffer || cartItems.length === 0) return null;
    if (appliedOffer.type === "product") return appliedOffer.target_product_id;
    
    // Overall coupon -> Most expensive item
    let maxPrice = -1;
    let targetId = null;
    cartItems.forEach(item => {
      if (item.price > maxPrice) {
        maxPrice = item.price;
        targetId = item.id;
      }
    });
    return targetId;
  }, [appliedOffer, cartItems]);

  // Calculate Subtotals
  const subtotal = cartItems.reduce(
    (acc, item) => acc + item.price * item.quantity,
    0,
  );
  const finalTotal = Math.max(0, subtotal + selectedShippingCost - discount);

  // Lazily load Stripe SDK only when user visits /checkout
  useEffect(() => {
    if (typeof window === "undefined" || window.Stripe) return;
    if (document.querySelector('script[src="https://js.stripe.com/v3/"]')) return;
    const stripeScript = document.createElement("script");
    stripeScript.src = "https://js.stripe.com/v3/";
    stripeScript.async = true;
    document.head.appendChild(stripeScript);
  }, []);

  // ==========================================
  // BULLETPROOF IP TRACKING & COUNTRIES LOAD
  // ==========================================
  useEffect(() => {
    const loadCountries = async () => {
      try {
        const { countriesData } = await import("../../utils/countriesData");
        let localCountries = structuredClone(countriesData);

        let userCountryName = null;
        try {
          const getGeo = async () => {
            const cached = getDetectedCountry();
            if (cached) return cached;
            try {
              const geo = await initCurrencyDetection();
              if (geo?.country) return geo.country;
            } catch {
              /* fallback to timezone */
            }

            // Timezone fallback
            const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
            if (tz.includes("Karachi")) return "Pakistan";
            if (tz.includes("Kolkata") || tz.includes("Calcutta")) return "India";
            if (tz.includes("London")) return "United Kingdom";
            if (tz.includes("New_York") || tz.includes("Los_Angeles")) return "United States";
            if (tz.includes("Dubai")) return "United Arab Emirates";
            if (tz.includes("Riyadh")) return "Saudi Arabia";
            if (tz.includes("Toronto") || tz.includes("Vancouver")) return "Canada";
            if (tz.includes("Sydney") || tz.includes("Melbourne")) return "Australia";
            return null;
          };

          userCountryName = await getGeo();
        } catch {
          console.warn("Geo-location failed, using default.");
        }

        if (userCountryName) {
          const userIndex = localCountries.findIndex(
            (c) =>
              c.name.common.toLowerCase() === userCountryName.toLowerCase(),
          );
          if (userIndex > -1) {
            const userCountryObj = localCountries.splice(userIndex, 1)[0];
            localCountries.unshift(userCountryObj);
            setFormData((prev) => ({
              ...prev,
              country: userCountryObj.name.common,
            })); // Auto-select
          }
        }

        const sortedCountries = userCountryName
          ? [
              localCountries[0],
              ...localCountries
                .slice(1)
                .sort((a, b) => a.name.common.localeCompare(b.name.common)),
            ]
          : localCountries.sort((a, b) =>
              a.name.common.localeCompare(b.name.common),
            );

        setCountries(sortedCountries);
      } catch (error) {
        console.error("Failed to load countries:", error);
      }
    };
    loadCountries();
  }, []);

  // ==========================================
  // FETCH SUPABASE SHIPPING OPTIONS
  // ==========================================
  const fetchShipping = useCallback(async () => {
    const supabaseClient = window.supabase || (await loadSupabase().catch(() => null));
    if (!supabaseClient) return;
    setShippingLoading(true);
    setShippingError(null);
    try {
      const { data, error } = await supabaseClient
        .from("delivery_options")
        .select("id, name, cost, estimated_time, status")
        .eq("status", "Active")
        .order("cost", { ascending: true });

      if (error) throw error;
      if (!data || data.length === 0) {
        setShippingOptions([]);
        setSelectedShippingId(null);
        setShippingError("No shipping options are currently available. Please retry.");
        return;
      }

      setShippingOptions(data);
      setSelectedShippingId(data[0].id);
      setSelectedShippingCost(parseFloat(data[0].cost));
      setSelectedShippingTitle(data[0].name);
    } catch (err) {
      console.error("Failed to load shipping options:", err);
      setShippingError("Unable to load shipping options. Please check your connection and retry.");
    } finally {
      setShippingLoading(false);
    }
  }, []);

  useEffect(() => {
    let t = null;
    if (window.supabase) {
      t = setTimeout(fetchShipping, 0);
    } else {
      window.addEventListener("supabaseInitialized", fetchShipping);
    }
    return () => {
      if (t) clearTimeout(t);
      window.removeEventListener("supabaseInitialized", fetchShipping);
    };
  }, [fetchShipping]);

  // ==========================================
  // COUPON / DISCOUNT SYNC (Handled by CartContext)
  // ==========================================

  // ==========================================
  // HANDLERS
  // ==========================================
  const handleInputChange = (e) => {
    setFormData({
      ...formData,
      [e.target.id.replace("chk-", "")]: e.target.value,
    });
  };

  const goToStep = (stepNumber) => {
    setStep(stepNumber);
    if (flowRef.current) {
      const offsetTop =
        flowRef.current.getBoundingClientRect().top + window.scrollY - 100;
      window.scrollTo({ top: offsetTop, behavior: "smooth" });
    }
  };

  const handleStep1Submit = (e) => {
    e.preventDefault();
    if (cartItems.length === 0) {
      if (window.showToast)
        window.showToast(
          "Your cart is empty! Please add items to continue.",
          "error",
        );
      return;
    }
    if (!formData.country) {
      setCountryError(true);
      return;
    }
    setCountryError(false);
    localStorage.setItem("strideShippingFormData", JSON.stringify(formData));
    goToStep(2);
  };

  const handleStep2Submit = (e) => {
    e.preventDefault();
    if (cartItems.length === 0) {
      if (window.showToast)
        window.showToast(
          "Your cart is empty! Please add items to continue.",
          "error",
        );
      return;
    }

    if (shippingLoading || shippingError || !selectedShippingId) {
      if (window.showToast) {
        window.showToast("Please select a valid shipping method before continuing.", "error");
      }
      return;
    }
    
    // Testing Lab Override
    const testConfig = getAdminTestConfig();
    if (testConfig.enableStripeCheckout === false) {
      if (window.showToast) window.showToast("Stripe Checkout Disabled (Testing Lab Mode)", "info");
      setStep(3); // Go to step 3 but don't call initiateStripeCheckout
      return;
    }

    goToStep(3);
    initiateStripeCheckout();
  };

  // ==========================================
  // STRIPE PAYMENT INTEGRATION
  // ==========================================
  const initiateStripeCheckout = async () => {

    // Find the item that gets the discount for Stripe
    let discountTargetId = null;
    let mostExpensiveId = null;
    
    if (appliedOffer) {
      if (appliedOffer.type === "coupon") {
        let maxPrice = -1;
        cartItems.forEach(item => {
          if (item.price > maxPrice) {
            maxPrice = item.price;
            mostExpensiveId = item.id;
          }
        });
        discountTargetId = mostExpensiveId;
      } else if (appliedOffer.type === "product") {
        discountTargetId = appliedOffer.target_product_id;
      }
    }

    const checkoutItems = cartItems.map((item) => {
      let finalPrice = item.price;
      if (appliedOffer && item.id === discountTargetId) {
        finalPrice = item.price - (item.price * (appliedOffer.discount_percentage / 100));
      }
      return { ...item, price: Math.max(0, finalPrice) };
    });

    const customerFullName =
      `${formData.fname || ""} ${formData.lname || ""}`.trim() ||
      currentUser?.displayName ||
      "Customer";
    const customerEmail = formData.email || currentUser?.email || "";

    // Cache checkout details immediately before API call
    const checkoutPayload = {
      customerName: customerFullName,
      customerEmail: customerEmail,
      items: checkoutItems,
      subtotal: Number(subtotal) || 0,
      discount: Number(discount) || 0,
      total: Number(finalTotal) || 0,
      shippingCost: Number(selectedShippingCost) || 0,
      shippingInfo: {
        address: formData.address,
        apartment: formData.apartment,
        city: formData.city,
        country: formData.country,
        postalCode: formData.postal || formData.postalCode || "",
        phone: formData.phone || "",
      },
      createdAt: Date.now(),
    };

    try {
      localStorage.setItem("strideCheckoutData", JSON.stringify(checkoutPayload));
    } catch (storageErr) {
      console.warn("[Checkout] Failed to cache checkout data locally:", storageErr);
    }

    try {
      const idToken = currentUser ? await currentUser.getIdToken().catch(() => null) : null;
      const response = await fetch(
        getApiUrl("/api/payments/create-checkout-session"),
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
          },
          body: JSON.stringify({
            items: cartItems.map((i) => ({
              id: i.id,
              size: i.size,
              color: i.color,
              quantity: i.quantity,
            })),
            customerEmail: customerEmail,
            customerName: customerFullName,
            shippingInfo: checkoutPayload.shippingInfo,
            couponCode: appliedOffer?.code || null,
            deliveryOptionId: selectedShippingId,
            deliveryOptionName: selectedShippingTitle,
          }),
        },
      );

      const session = await response.json();
      if (!response.ok)
        throw new Error(session.error || "Failed to create payment session");

      if (!window.Stripe) {
        throw new Error("Stripe script not loaded yet. Please try again in a moment.");
      }
      const stripe = window.Stripe(window.stripePublishableKey);
      const result = await stripe.redirectToCheckout({ sessionId: session.id });

      if (result.error) throw new Error(result.error.message);
    } catch (error) {
      console.error("Stripe Checkout Error:", error);
      if (window.showToast)
        window.showToast("Payment Error: " + error.message, "error");
      goToStep(2);
    }
  };

  // Click outside for dropdown
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (cartItems.length === 0) {
    return null;
  }

  return (
    <main className={styles["checkout-page"]}>
      <SEO
        title="Secure Checkout"
        description="Complete your order securely with encrypted Stripe checkout."
        noindex={true}
      />
      <div className={`container ${styles.container}`}>
        <div className={styles["checkout-layout"]}>
          {/* PROGRESS TRACKER */}
          <div className={styles["progress-tracker"]}>
            <div
              className={`${styles.step} ${step >= 1 ? (step === 1 ? styles["step-active"] : styles["step-completed"]) : ""}`}
            >
              <div className={styles["step-icon"]}>1</div>
              <span className={styles["step-label"]}>Information</span>
            </div>
            <div
              className={`${styles["progress-line"]} ${step >= 2 ? styles.completed : ""}`}
            ></div>

            <div
              className={`${styles.step} ${step >= 2 ? (step === 2 ? styles["step-active"] : styles["step-completed"]) : ""}`}
            >
              <div className={styles["step-icon"]}>2</div>
              <span className={styles["step-label"]}>Shipping</span>
            </div>
            <div
              className={`${styles["progress-line"]} ${step >= 3 ? styles.completed : ""}`}
            ></div>

            <div
              className={`${styles.step} ${step === 3 ? styles["step-active"] : ""}`}
            >
              <div className={styles["step-icon"]}>3</div>
              <span className={styles["step-label"]}>Payment</span>
            </div>
          </div>

          {/* LEFT COLUMN: FLOW */}
          <div className={styles["checkout-flow"]} ref={flowRef}>
            {/* STEP 1: INFO */}
            {step === 1 && (
              <div className={styles["checkout-step"]}>
                <div className={styles["step-header"]}>
                  <h2>Contact Information</h2>
                  {!authLoading && !currentUser && (
                    <p>
                      Already have an account?{" "}
                      <Link to="/login" className={styles["text-link"]}>
                        Log in
                      </Link>
                    </p>
                  )}
                </div>
                <form
                  className={styles["checkout-form"]}
                  onSubmit={handleStep1Submit}
                >
                  <div
                    className={`${styles["form-group"]} ${styles["full-width"]}`}
                  >
                    <input
                      type="email"
                      id="chk-email"
                      placeholder="Email address"
                      value={formData.email}
                      onChange={handleInputChange}
                      required
                    />
                  </div>

                  <div
                    className={`${styles["form-group"]} ${styles["full-width"]} ${styles["mt-3"]}`}
                  >
                    <h2>Shipping Address</h2>
                  </div>

                  <div
                    className={`${styles["form-group"]} ${styles["full-width"]}`}
                  >
                    <div
                      className={`${styles["custom-select-wrapper"]} ${isDropdownOpen ? styles.dropdownActive : ""}`}
                      ref={dropdownRef}
                    >
                      <div
                        className={`${styles["custom-select-display"]} ${formData.country ? styles["has-value"] : ""}`}
                        role="combobox"
                        tabIndex={0}
                        aria-expanded={isDropdownOpen}
                        aria-haspopup="listbox"
                        aria-label="Country"
                        onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setIsDropdownOpen((prev) => !prev);
                          } else if (e.key === "Escape") {
                            setIsDropdownOpen(false);
                          }
                        }}
                        style={{ borderColor: countryError ? "#ef4444" : "" }}
                      >
                        <span className={styles["text-placeholder"]}>
                          {formData.country || "Select Country"}
                        </span>
                        <i className="bi bi-chevron-down"></i>
                      </div>

                      <div className={styles["custom-select-options"]} role="listbox" aria-label="Countries">
                        <input
                          type="text"
                          placeholder="Search country..."
                          aria-label="Search country"
                          className={styles["country-search-input"]}
                          value={searchCountryQuery}
                          onChange={(e) =>
                            setSearchCountryQuery(e.target.value)
                          }
                        />
                        {countries
                          .filter((c) =>
                            c.name.common
                              .toLowerCase()
                              .includes(searchCountryQuery.toLowerCase()),
                          )
                          .map((c, i) => (
                            <div
                              key={c.name.common}
                              role="option"
                              tabIndex={0}
                              aria-selected={formData.country === c.name.common}
                              className={`${styles["custom-select-option"]} ${formData.country === c.name.common ? styles.selected : ""}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setFormData({
                                  ...formData,
                                  country: c.name.common,
                                });
                                setCountryError(false);
                                setIsDropdownOpen(false);
                                setSearchCountryQuery("");
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setFormData({
                                    ...formData,
                                    country: c.name.common,
                                  });
                                  setCountryError(false);
                                  setIsDropdownOpen(false);
                                  setSearchCountryQuery("");
                                } else if (e.key === "Escape") {
                                  setIsDropdownOpen(false);
                                }
                              }}
                            >
                              {i === 0 && formData.country === c.name.common ? (
                                <strong>{c.name.common}</strong>
                              ) : (
                                c.name.common
                              )}
                            </div>
                          ))}
                      </div>
                    </div>
                    {countryError && (
                      <p className={styles["error-msg"]}>
                        Please select a country.
                      </p>
                    )}
                  </div>

                  <div className={styles["form-row"]}>
                    <div className={styles["form-group"]}>
                      <input
                        type="text"
                        id="chk-fname"
                        placeholder="First name"
                        value={formData.fname}
                        onChange={handleInputChange}
                        required
                      />
                    </div>
                    <div className={styles["form-group"]}>
                      <input
                        type="text"
                        id="chk-lname"
                        placeholder="Last name"
                        value={formData.lname}
                        onChange={handleInputChange}
                        required
                      />
                    </div>
                  </div>

                  <div
                    className={`${styles["form-group"]} ${styles["full-width"]}`}
                  >
                    <input
                      type="text"
                      id="chk-address"
                      placeholder="Address"
                      value={formData.address}
                      onChange={handleInputChange}
                      required
                    />
                  </div>
                  <div
                    className={`${styles["form-group"]} ${styles["full-width"]}`}
                  >
                    <input
                      type="text"
                      id="chk-apartment"
                      placeholder="Apartment, suite, etc. (optional)"
                      value={formData.apartment}
                      onChange={handleInputChange}
                    />
                  </div>

                  <div className={styles["form-row"]}>
                    <div className={styles["form-group"]}>
                      <input
                        type="text"
                        id="chk-city"
                        placeholder="City"
                        value={formData.city}
                        onChange={handleInputChange}
                        required
                      />
                    </div>
                    <div className={styles["form-group"]}>
                      <input
                        type="text"
                        id="chk-postal"
                        placeholder="Postal code"
                        value={formData.postal}
                        onChange={handleInputChange}
                        required
                      />
                    </div>
                  </div>

                  <div className={styles["form-actions"]}>
                    <Link to="/cart" className={styles["back-link"]}>
                      <i className="bi bi-chevron-left"></i> Return to cart
                    </Link>
                    <button
                      type="submit"
                      className={`${styles.btn} ${styles["btn-primary"]}`}
                    >
                      Continue to Shipping
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* STEP 2: SHIPPING */}
            {step === 2 && (
              <div className={styles["checkout-step"]}>
                <div className={styles["summary-box"]}>
                  <div className={styles["summary-row"]}>
                    <span className={styles["summary-label"]}>Contact</span>
                    <span className={styles["summary-value"]}>
                      {formData.email}
                    </span>
                    <button
                      type="button"
                      className={styles["edit-btn"]}
                      onClick={() => goToStep(1)}
                    >
                      Change
                    </button>
                  </div>
                  <div className={styles["summary-divider"]}></div>
                  <div className={styles["summary-row"]}>
                    <span className={styles["summary-label"]}>Ship to</span>
                    <span
                      className={styles["summary-value"]}
                    >{`${formData.address}, ${formData.city}, ${formData.country}`}</span>
                    <button
                      type="button"
                      className={styles["edit-btn"]}
                      onClick={() => goToStep(1)}
                    >
                      Change
                    </button>
                  </div>
                </div>

                <div className={`${styles["step-header"]} ${styles["mt-4"]}`}>
                  <h2>Shipping Method</h2>
                </div>
                <form
                  className={styles["checkout-form"]}
                  onSubmit={handleStep2Submit}
                >
                  <div className={styles["shipping-methods"]}>
                    {shippingLoading ? (
                      <div
                        style={{
                          textAlign: "center",
                          color: "var(--color-muted-fg)",
                          padding: "1rem",
                        }}
                      >
                        Loading shipping options...
                      </div>
                    ) : shippingError ? (
                      <div
                        style={{
                          textAlign: "center",
                          color: "#ef4444",
                          padding: "1rem",
                        }}
                      >
                        <p style={{ marginBottom: "0.75rem" }}>{shippingError}</p>
                        <button
                          type="button"
                          className={`${styles.btn} ${styles["btn-outline"]}`}
                          onClick={fetchShipping}
                        >
                          Retry Loading Shipping
                        </button>
                      </div>
                    ) : (
                      shippingOptions.map((opt) => (
                        <label
                          key={opt.id}
                          className={styles["shipping-option"]}
                        >
                          <div className={styles["shipping-left"]}>
                            <input
                              type="radio"
                              name="shipping-rate"
                              value={opt.cost}
                              checked={selectedShippingId === opt.id}
                              onChange={() => {
                                setSelectedShippingId(opt.id);
                                setSelectedShippingCost(parseFloat(opt.cost));
                                setSelectedShippingTitle(opt.name);
                              }}
                            />
                            <div className={styles["shipping-info"]}>
                              <span className={styles["shipping-title"]}>
                                {opt.name}
                              </span>
                              <span className={styles["shipping-desc"]}>
                                {opt.estimated_time}
                              </span>
                            </div>
                          </div>
                          <span className={styles["shipping-price"]}>
                            {parseFloat(opt.cost) === 0
                              ? "Free"
                              : window.formatPrice
                                ? window.formatPrice(opt.cost)
                                : `$${parseFloat(opt.cost).toFixed(2)}`}
                          </span>
                        </label>
                      ))
                    )}
                  </div>

                  <div
                    className={`${styles["form-actions"]} ${styles["mt-4"]}`}
                  >
                    <button
                      type="button"
                      className={styles["back-link"]}
                      onClick={() => goToStep(1)}
                    >
                      <i className="bi bi-chevron-left"></i> Return to
                      information
                    </button>
                    <button
                      type="submit"
                      disabled={shippingLoading || Boolean(shippingError) || !selectedShippingId}
                      className={`${styles.btn} ${styles["btn-primary"]} ${styles["btn-large"]}`}
                    >
                      Continue to Payment
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* STEP 3: PAYMENT LOADER */}
            {step === 3 && (
              <div className={styles["checkout-step"]}>
                <div className={styles["summary-box"]}>
                  <div className={styles["summary-row"]}>
                    <span className={styles["summary-label"]}>Contact</span>
                    <span className={styles["summary-value"]}>
                      {formData.email}
                    </span>
                    <button
                      type="button"
                      className={styles["edit-btn"]}
                      onClick={() => goToStep(1)}
                    >
                      Change
                    </button>
                  </div>
                  <div className={styles["summary-divider"]}></div>
                  <div className={styles["summary-row"]}>
                    <span className={styles["summary-label"]}>Ship to</span>
                    <span
                      className={styles["summary-value"]}
                    >{`${formData.address}, ${formData.city}, ${formData.country}`}</span>
                    <button
                      type="button"
                      className={styles["edit-btn"]}
                      onClick={() => goToStep(1)}
                    >
                      Change
                    </button>
                  </div>
                  <div className={styles["summary-divider"]}></div>
                  <div className={styles["summary-row"]}>
                    <span className={styles["summary-label"]}>Method</span>
                    <span className={styles["summary-value"]}>
                      {selectedShippingTitle} -{" "}
                      {selectedShippingCost === 0
                        ? "Free"
                        : window.formatPrice
                          ? window.formatPrice(selectedShippingCost)
                          : `$${selectedShippingCost.toFixed(2)}`}
                    </span>
                    <button
                      type="button"
                      className={styles["edit-btn"]}
                      onClick={() => goToStep(2)}
                    >
                      Change
                    </button>
                  </div>
                </div>

                <div className={styles["payment-loader"]}>
                  {(() => {
                    const testConfig = getAdminTestConfig();
                    if (testConfig.enableStripeCheckout === false) {
                      return (
                        <>
                          <div className={`${styles.spinner} ${styles.paused}`} style={{ borderTopColor: "var(--color-muted-fg)", animation: "none" }}></div>
                          <h2>Stripe Checkout Disabled</h2>
                          <p style={{ color: "var(--color-muted-fg)", marginBottom: "1.5rem" }}>
                            Testing Lab Mode: Stride has been disabled. The process stops before payment.
                          </p>
                          <Link to="/" className={styles["btn-outline"]} style={{ textDecoration: "none" }}>Return to Home</Link>
                        </>
                      );
                    }
                    return (
                      <>
                        <div className={styles.spinner}></div>
                        <h2>Redirecting to Secure Payment...</h2>
                        <p style={{ color: "var(--color-muted-fg)" }}>
                          Please do not close or refresh this window.
                        </p>
                      </>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: SUMMARY */}
          <div className={styles["checkout-summary"]}>
            <div className={styles["summary-card"]}>
              <h3 className={styles["summary-title"]}>Your Order</h3>

              <div className={styles["order-items"]}>
                {cartItems.length === 0 ? (
                  <p
                    style={{
                      color: "var(--color-muted-fg)",
                      textAlign: "center",
                      padding: "1rem 0",
                    }}
                  >
                    Your cart is empty.
                  </p>
                ) : (
                  cartItems.map((item, idx) => (
                    <div
                      key={`${item.id}-${idx}`}
                      className={styles["order-item"]}
                    >
                      <div className={styles["item-img-wrapper"]}>
                        <img
                          src={optimizeCloudinaryUrl(item.img, 200)}
                          alt={item.name}
                          width={64}
                          height={64}
                          loading="lazy"
                          decoding="async"
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = "/images/logos/stride_logo_dark.png";
                          }}
                        />
                        <span className={styles["item-badge"]}>
                          {item.quantity}
                        </span>
                      </div>
                      <div className={styles["item-info"]}>
                        <span className={styles["item-name"]}>{item.name}</span>
                        <span className={styles["item-brand"]}>
                          {item.brand}
                        </span>
                      </div>
                      <div className={styles["item-price-wrapper"]}>
                        {discountedItemId === item.id && appliedOffer && (
                          <span className={styles["old-price"]}>
                            {window.formatPrice
                              ? window.formatPrice(item.price * item.quantity)
                              : `$${(item.price * item.quantity).toFixed(2)}`}
                          </span>
                        )}
                        <span className={`${styles["item-price"]} ${discountedItemId === item.id ? styles["discounted-price"] : ""}`}>
                          {window.formatPrice
                            ? window.formatPrice(
                                (item.price * item.quantity) - 
                                (discountedItemId === item.id ? (item.price * item.quantity * (appliedOffer.discount_percentage / 100)) : 0)
                              )
                            : `$${((item.price * item.quantity) - (discountedItemId === item.id ? (item.price * item.quantity * (appliedOffer.discount_percentage / 100)) : 0)).toFixed(2)}`}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className={styles["coupon-section"]}>
                <Coupon />
              </div>

              <div className={styles["price-breakdown"]}>
                <div className={styles["price-row"]}>
                  <span>Subtotal</span>
                  <span>
                    {window.formatPrice
                      ? window.formatPrice(subtotal)
                      : `$${subtotal.toFixed(2)}`}
                  </span>
                </div>
                <div className={styles["price-row"]}>
                  <span>Shipping</span>
                  <span>
                    {selectedShippingCost === 0
                      ? "Free"
                      : window.formatPrice
                        ? window.formatPrice(selectedShippingCost)
                        : `$${selectedShippingCost.toFixed(2)}`}
                  </span>
                </div>
                {discount > 0 && (
                  <div
                    className={`${styles["price-row"]} ${styles["text-accent"]}`}
                  >
                    <span>Discount</span>
                    <span>
                      -
                      {window.formatPrice
                        ? window.formatPrice(discount)
                        : `$${discount.toFixed(2)}`}
                    </span>
                  </div>
                )}
              </div>

              <div className={styles["total-row"]}>
                <span>Total</span>
                <div className={styles["total-price-wrapper"]}>
                  {discount > 0 && (
                    <span className={styles["original-total-price"]}>
                      {window.formatPrice
                        ? window.formatPrice(subtotal + selectedShippingCost)
                        : `$${(subtotal + selectedShippingCost).toFixed(2)}`}
                    </span>
                  )}
                  <span className={styles["total-price"]}>
                    {window.formatPrice
                      ? window.formatPrice(finalTotal)
                      : `$${finalTotal.toFixed(2)}`}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
