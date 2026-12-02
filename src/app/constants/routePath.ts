/**
 * The path part of a router URL, without the `?query` and `#fragment`.
 *
 * Compare routes with this, never with the raw `router.url` / `NavigationEnd.url`: those carry
 * the query string, so `url === '/page/home'` is false for `/page/home?utm_source=...`,
 * `?org=...` or `?portal=reset`. That exact match decided `isHomePage` in RootComponent, and a
 * logged-in user opening any home link with a query string got an empty page (header and
 * footer only).
 */
export function routePath(url: string | null | undefined): string {
  return (url || '').split(/[?#]/)[0]
}

/** True for the logged-in home, the public home and the site root, whatever the query string. */
export function isHomeRoute(url: string | null | undefined): boolean {
  const path = routePath(url)
  return path === '/page/home' || path === '/public/home' || path === '/'
}
