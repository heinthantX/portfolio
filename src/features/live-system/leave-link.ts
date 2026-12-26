/**
 * The page a click on a link opens in this tab, or null. New tabs, downloads, files, anchors on
 * this page and other sites are left to the browser.
 */
export function pageOf(e: MouseEvent, here: { href: string }) {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
    return null;
  const a = (e.target as Element).closest?.<HTMLAnchorElement>("a[href]");
  if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return null;
  const from = new URL(here.href);
  const to = new URL(a.href, from);
  if (to.origin !== from.origin || to.pathname === from.pathname) return null;
  if (/\.\w+$/.test(to.pathname)) return null;
  return to.pathname + to.search + to.hash;
}
