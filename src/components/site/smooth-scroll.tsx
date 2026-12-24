"use client";

import { ReactLenis } from "lenis/react";
import { routeWheel } from "./wheel";

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Lenis smooth scroll on every route. Native scroll for reduced motion. */
export function SmoothScroll({ children }: { children: React.ReactNode }) {
  return (
    <ReactLenis
      root
      options={{
        lerp: 0.2,
        wheelMultiplier: 1,
        smoothWheel: !reducedMotion(),
        anchors: true,
        virtualScroll: routeWheel,
      }}
    >
      {children}
    </ReactLenis>
  );
}
