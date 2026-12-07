/**
 * The path the admin lives under: "" for its own address, "/admin" when it
 * shares an address with the site (Netlify). Pages and API routes are written
 * as if the admin lived at the root; `u()` adds the path where it is needed.
 * Used on the server and in the browser.
 */

export const base = (import.meta.env?.BASE_URL ?? '/').replace(/\/$/, '');

/** "/series" → "/admin/series" */
export const u = (path: string) => base + path;

/** "/admin/series" → "/series" */
export function strip(pathname: string) {
  if (!base) return pathname;
  if (pathname === base) return '/';
  return pathname.startsWith(`${base}/`) ? pathname.slice(base.length) : pathname;
}
