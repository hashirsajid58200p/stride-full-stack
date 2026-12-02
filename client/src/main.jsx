import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom"; // Import this here
import { CartProvider } from "./context/CartContext";
import { CurrencyProvider } from "./context/CurrencyContext";
import { OfferProvider } from "./context/OfferContext";
import { AuthRoleProvider } from "./context/AuthRoleContext";
import App from "./App.jsx";
import "./index.css";
import { scheduleDeferredSupabase } from "./utils/supabaseLoader";
import { initCurrencyDetection } from "./utils/currencyHelper";

import { HelmetProvider } from "react-helmet-async";

// Initialize Global Pricing Logic & Deferred Supabase Client
initCurrencyDetection();
scheduleDeferredSupabase();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <HelmetProvider>
      <BrowserRouter>
        <AuthRoleProvider>
          <CurrencyProvider>
            <OfferProvider>
              <CartProvider>
                <App />
              </CartProvider>
            </OfferProvider>
          </CurrencyProvider>
        </AuthRoleProvider>
      </BrowserRouter>
    </HelmetProvider>
  </React.StrictMode>,
);
