"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { type HeroLink, useHero } from "./store";

const StreamCanvas = dynamic(() => import("./StreamCanvas"), { ssr: false });

/** Leaving the home page: the stream fades out over this long, then the canvas unmounts. */
const FADE_MS = 600;

/** Hold the frame while the tab is hidden or a modal (command palette, dialogs) locks the page. */
function usePaused() {
  const [hidden, setHidden] = useState(false);
  const [modal, setModal] = useState(false);
  useEffect(() => {
    const vis = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", vis);
    const body = document.body;
    const sync = () => setModal(body.hasAttribute("data-scroll-locked"));
    const mo = new MutationObserver(sync);
    mo.observe(body, { attributes: true, attributeFilter: ["data-scroll-locked"] });
    return () => {
      document.removeEventListener("visibilitychange", vis);
      mo.disconnect();
    };
  }, []);
  return hidden || modal;
}

/** Which part of the page the reader is near: the canvas loads early and draws only when seen. */
function useStreamView(on: boolean) {
  const [view, setView] = useState({ near: false, seen: false });
  useEffect(() => {
    const below = on && document.querySelector("[data-stream]");
    if (!below) return;
    // the part below the hero is on screen, or the footer under it is
    const watch = (margin: string, key: keyof typeof view, keep: boolean) => {
      const io = new IntersectionObserver(
        ([e]) => {
          const hit = e.isIntersecting || e.boundingClientRect.top < 0;
          setView((v) => ({ ...v, [key]: hit || (keep && v[key]) }));
        },
        { rootMargin: `0px 0px ${margin} 0px` },
      );
      io.observe(below);
      return io;
    };
    const seers = [watch("90%", "near", true), watch("20%", "seen", false)];
    return () => {
      for (const io of seers) io.disconnect();
    };
  }, [on]);
  return view;
}

/**
 * The stream that runs down the home page, fixed behind it. The hero registers when it is live
 * (WebGL, motion allowed) and says where its system sits; the stream starts there and appears as
 * the hero scrolls away. Without a hero this renders nothing and the per-page ambient background
 * shows; leaving home freezes the last frame and fades it out instead of popping.
 */
export function HomeStream() {
  const hero = useHero();
  const paused = usePaused();
  const { near, seen } = useStreamView(hero !== null);
  const [kept, setKept] = useState<HeroLink | null>(null);

  useEffect(() => {
    if (hero) {
      setKept(hero);
      return;
    }
    const id = window.setTimeout(() => setKept(null), FADE_MS);
    return () => clearTimeout(id);
  }, [hero]);

  const link = hero ?? kept;
  if (!link || !near) return null;
  return (
    <div
      aria-hidden="true"
      data-home-stream
      data-hero={hero ? "true" : "false"}
      style={{
        opacity: hero ? 1 : 0,
        visibility: seen ? "visible" : "hidden",
        transitionDuration: `${FADE_MS}ms`,
      }}
      className="no-print pointer-events-none fixed inset-x-0 top-0 -z-10 h-[100lvh] transition-opacity ease-out"
    >
      <StreamCanvas link={link} frameloop={hero && seen && !paused ? "always" : "never"} />
    </div>
  );
}
