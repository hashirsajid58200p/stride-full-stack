let supabasePromise = null;

export function loadSupabase() {
  if (!supabasePromise) {
    supabasePromise = import("../supabaseClient").then((mod) => mod.supabase);
  }
  return supabasePromise;
}

const IMMEDIATE_SUPABASE_PATHS = [
  "/products/",
  "/product-detail",
  "/cart",
  "/checkout",
  "/user-dashboard",
  "/admin-dashboard",
];

/**
 * Loads Supabase immediately on routes that query Supabase directly on mount,
 * and defers it until interaction/idle on public landing pages so critical-path paint stays lean.
 */
export function scheduleDeferredSupabase() {
  if (typeof window === "undefined") return;
  const needsImmediate = IMMEDIATE_SUPABASE_PATHS.some((p) =>
    window.location.pathname.startsWith(p)
  );
  if (needsImmediate) {
    loadSupabase();
    return;
  }

  const events = ["pointerdown", "keydown", "scroll"];
  const trigger = () => {
    cleanup();
    loadSupabase();
  };
  const idleId =
    typeof window.requestIdleCallback === "function"
      ? window.requestIdleCallback(trigger, { timeout: 1500 })
      : null;
  const timerId = setTimeout(trigger, 1500);
  events.forEach((ev) =>
    window.addEventListener(ev, trigger, { once: true, passive: true })
  );

  function cleanup() {
    events.forEach((ev) => window.removeEventListener(ev, trigger));
    if (idleId !== null && typeof window.cancelIdleCallback === "function") {
      window.cancelIdleCallback(idleId);
    }
    clearTimeout(timerId);
  }
}
