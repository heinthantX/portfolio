"use client";

import { useSyncExternalStore, ViewTransition } from "react";

const subscribe = (fn: () => void) => {
  document.addEventListener("visibilitychange", fn);
  const menu = new MutationObserver(fn);
  menu.observe(document.documentElement, { attributeFilter: ["data-menu"] });
  return () => {
    document.removeEventListener("visibilitychange", fn);
    menu.disconnect();
  };
};
const slides = () =>
  document.visibilityState === "visible" && !document.documentElement.hasAttribute("data-menu");

/**
 * Route changes slide the page sheet (D19). A hidden tab cannot run a view transition (the browser
 * aborts it with "InvalidStateError: Document hidden", e.g. on a background Fast Refresh), so the
 * boundary opts out while the tab is hidden. It also does behind the open phone menu (data-menu,
 * mobile-menu.tsx): the menu's dots show the new page, and a sliding sheet would paint over them.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const slide = useSyncExternalStore(subscribe, slides, () => true);
  return <ViewTransition default={slide ? "page" : "none"}>{children}</ViewTransition>;
}
