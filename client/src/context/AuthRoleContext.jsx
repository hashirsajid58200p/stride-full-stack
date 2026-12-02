import { createContext, useContext, useState, useEffect, useMemo } from "react";
import { whenFirebaseReady } from "../utils/firebaseLoader";

const AuthRoleContext = createContext({
  user: null,
  role: null,
  isAdmin: false,
  loading: true,
});

export function AuthRoleProvider({ children }) {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let unsubscribe = () => {};
    let active = true;

    const cancelWait = whenFirebaseReady(({ auth, onIdTokenChanged }) => {
      if (!active) return;
      if (!auth) {
        setLoading(false);
        return;
      }

      unsubscribe = onIdTokenChanged(auth, async (firebaseUser) => {
        if (!active) return;
        if (!firebaseUser) {
          setUser(null);
          setRole(null);
          setIsAdmin(false);
          setLoading(false);
          return;
        }

        setUser(firebaseUser);
        try {
          const idTokenResult = await firebaseUser.getIdTokenResult();
          const hasAdminClaim = idTokenResult.claims?.role === "admin";
          const currentRole = hasAdminClaim ? "admin" : "client";
          if (!active) return;
          setRole(currentRole);
          setIsAdmin(hasAdminClaim);
        } catch (err) {
          console.error("[AuthRoleContext] Failed to verify ID token claims:", err);
          if (!active) return;
          setRole("client");
          setIsAdmin(false);
        } finally {
          if (active) setLoading(false);
        }
      });
    });

    return () => {
      active = false;
      cancelWait();
      unsubscribe();
    };
  }, []);

  const value = useMemo(
    () => ({ user, role, isAdmin, loading }),
    [user, role, isAdmin, loading],
  );

  return (
    <AuthRoleContext.Provider value={value}>
      {children}
    </AuthRoleContext.Provider>
  );
}

export const useAuthRole = () => useContext(AuthRoleContext);
