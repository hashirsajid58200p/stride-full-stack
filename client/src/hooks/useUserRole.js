import { useAuthRole } from "../context/AuthRoleContext";

/**
 * Authoritative user role hook backed by a single shared Firebase Custom Claims listener.
 */
export function useUserRole() {
  return useAuthRole();
}
