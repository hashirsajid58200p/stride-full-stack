import { useState, useEffect } from "react";
import { whenFirebaseReady } from "../utils/firebaseLoader";

/**
 * Authoritative user role hook backed strictly by Firebase Custom Claims.
 */
export function useUserRole() {
  const [role, setRole] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState(null);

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
          setRole(currentRole);
          setIsAdmin(hasAdminClaim);
        } catch (err) {
          console.error("[useUserRole] Failed to verify ID token claims:", err);
          setRole("client");
          setIsAdmin(false);
        } finally {
          setLoading(false);
        }
      });
    });

    return () => {
      active = false;
      cancelWait();
      unsubscribe();
    };
  }, []);

  return { role, isAdmin, loading, user };
}

export default useUserRole;
