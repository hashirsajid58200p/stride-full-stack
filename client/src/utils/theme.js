/**
 * Synchronizes the active color theme across the root `data-theme` attribute
 * and `<meta name="color-scheme">` so both CSS variables and native browser UI stay aligned.
 */
export function applyTheme(theme) {
  const resolved = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", resolved);

  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  if (colorSchemeMeta) {
    colorSchemeMeta.setAttribute("content", resolved);
  }
}
