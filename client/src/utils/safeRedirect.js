/**
 * Sanitizes client redirect paths to prevent Open Redirect attacks (allows relative paths only).
 */
export function getSafeRedirectPath(rawPath, fallback = "/user-dashboard") {
  if (!rawPath || typeof rawPath !== "string") return fallback;
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return fallback;
  }
  return trimmed;
}
