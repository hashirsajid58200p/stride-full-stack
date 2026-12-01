let firebasePromise = null;

export function loadFirebase() {
  if (!firebasePromise) {
    firebasePromise = Promise.all([
      import("../firebaseConfig"),
      import("firebase/auth"),
    ]).then(([configMod, authMod]) => {
      if (typeof window !== "undefined" && configMod.db) {
        window.firebaseDb = configMod.db;
      }
      return {
        auth: configMod.auth,
        db: configMod.db,
        googleProvider: configMod.googleProvider,
        onAuthStateChanged: authMod.onAuthStateChanged,
        onIdTokenChanged: authMod.onIdTokenChanged,
        signOut: authMod.signOut,
        signInWithEmailAndPassword: authMod.signInWithEmailAndPassword,
        signInWithPopup: authMod.signInWithPopup,
        createUserWithEmailAndPassword: authMod.createUserWithEmailAndPassword,
        updateProfile: authMod.updateProfile,
        sendPasswordResetEmail: authMod.sendPasswordResetEmail,
        setPersistence: authMod.setPersistence,
        browserLocalPersistence: authMod.browserLocalPersistence,
        browserSessionPersistence: authMod.browserSessionPersistence,
      };
    });
  }
  return firebasePromise;
}

const IMMEDIATE_AUTH_PATHS = [
  "/admin-dashboard",
  "/user-dashboard",
  "/checkout",
  "/order-confirmation",
  "/login",
  "/signup",
  "/forgot-password",
];

/**
 * Loads Firebase immediately for authenticated sessions or auth-sensitive routes,
 * and defers it until interaction/idle on public landing routes to speed up initial paint.
 */
export function whenFirebaseReady(onReady) {
  let cancelled = false;
  const run = () => {
    loadFirebase().then((fb) => {
      if (!cancelled) onReady(fb);
    });
  };

  const needsImmediate =
    typeof window !== "undefined" &&
    (Boolean(localStorage.getItem("userRole")) ||
      IMMEDIATE_AUTH_PATHS.some((p) => window.location.pathname.startsWith(p)));

  if (needsImmediate) {
    run();
    return () => {
      cancelled = true;
    };
  }

  const events = ["pointerdown", "keydown", "scroll"];
  const trigger = () => {
    cleanup();
    run();
  };
  const idleId =
    typeof window.requestIdleCallback === "function"
      ? window.requestIdleCallback(trigger, { timeout: 2000 })
      : null;
  const timerId = setTimeout(trigger, 2000);
  events.forEach((ev) => window.addEventListener(ev, trigger, { once: true, passive: true }));

  function cleanup() {
    events.forEach((ev) => window.removeEventListener(ev, trigger));
    if (idleId !== null && typeof window.cancelIdleCallback === "function") {
      window.cancelIdleCallback(idleId);
    }
    clearTimeout(timerId);
  }

  return () => {
    cancelled = true;
    cleanup();
  };
}
