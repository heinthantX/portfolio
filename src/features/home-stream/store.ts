"use client";

import { useSyncExternalStore } from "react";

/** What the hero tells the stream below it. Plain numbers the hero rewrites every frame. */
export interface HeroLink {
  /** horizontal middle of the system, 0..1 of the screen: where the stream starts */
  centre: number;
  /** how far the page has scrolled past the system, 0..1 of a screen */
  passed: number;
  /** colour of the system's lowest layer, which pours into the stream (sRGB, 0..1) */
  tint: readonly [number, number, number];
}

let hero: HeroLink | null = null;
const subs = new Set<() => void>();
const emit = () => {
  for (const fn of subs) fn();
};

/** The hero is live on the home page, so the stream runs below it. Returns the unregister call. */
export function registerHero(link: HeroLink) {
  hero = link;
  emit();
  return () => {
    if (hero !== link) return;
    hero = null;
    emit();
  };
}

const subscribe = (fn: () => void) => {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
};
const get = () => hero;

/** The live hero, or null. Re-renders on register and unregister only. */
export const useHero = () => useSyncExternalStore(subscribe, get, () => null);
