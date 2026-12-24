import { useEffect, useState } from "react";
import type * as THREE from "three";

/**
 * Mutable state shared with the scenes; nothing here triggers React renders. Colours: `strong` is
 * the theme's line, `soft` its quiet text; `t` marks the value each one eases to.
 */
export interface Shared {
  strong: THREE.Color;
  soft: THREE.Color;
  accent: THREE.Color;
  tStrong: THREE.Color;
  tSoft: THREE.Color;
  tAccent: THREE.Color;
  alpha: number;
  tAlpha: number;
  // pointer in -1..1 (raw + smoothed)
  x: number;
  y: number;
  sx: number;
  sy: number;
  low: boolean;
  moved: boolean;
  still: boolean;
}

/** Distance of the camera from the z = 0 plane. */
export const CAMERA_Z = 10;

export const ease = (dt: number, k: number) => 1 - Math.exp(-dt * k);

/** How far the whole scene has moved up with the page, in scene units. */
export const pageRise = () => Math.min(window.scrollY, 4000) * 0.0015;

export function useDisposable<T extends { dispose(): void }>(make: () => T): T {
  const [obj] = useState(make);
  useEffect(() => () => obj.dispose(), [obj]);
  return obj;
}
