import type { VirtualScrollData } from "lenis";

/**
 * Returns false to take the event over: Lenis skips it and the page does not scroll natively.
 * "native" makes Lenis skip it and leaves the scroll to the browser.
 */
type Interceptor = (data: VirtualScrollData) => boolean | "native";
let interceptor: Interceptor | null = null;

/** One section at a time may steer the wheel (the home hero's two stops). Returns the release. */
export function interceptWheel(fn: Interceptor) {
  interceptor = fn;
  return () => {
    if (interceptor === fn) interceptor = null;
  };
}

/** Lenis' virtualScroll hook: lets the active interceptor (if any) take the event over. */
export function routeWheel(data: VirtualScrollData): boolean {
  const verdict = interceptor ? interceptor(data) : true;
  if (verdict === true) return true;
  if (verdict === false && data.event.cancelable) data.event.preventDefault();
  return false;
}
