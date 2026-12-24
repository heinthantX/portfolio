"use client";

import { useLenis } from "lenis/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createDotWave, type DotWave, isPlain } from "./dot-wave";
import { isActive, nav } from "./nav";
import { StatusDot } from "./primitives";

const pages = [{ href: "/", label: "Home" }, ...nav];

/** A small picture per page: x, y, width, height in px, and 1 for the parts in the accent colour. */
type Block = [x: number, y: number, w: number, h: number, lit?: 1];
const SKETCHES: Block[][] = [
  // home: headline, line, two buttons
  [
    [0, 8, 46, 8, 1],
    [0, 20, 34, 4],
    [0, 30, 16, 8, 1],
    [20, 30, 16, 8],
  ],
  // work: four sheets
  [
    [0, 0, 29, 18],
    [33, 0, 29, 18, 1],
    [0, 22, 29, 18, 1],
    [33, 22, 29, 18],
  ],
  // notes: a list
  [
    [0, 3, 5, 5, 1],
    [10, 4, 48, 3],
    [0, 17, 5, 5, 1],
    [10, 18, 38, 3],
    [0, 31, 5, 5, 1],
    [10, 32, 44, 3],
  ],
  // résumé: a timeline
  [
    [4, 0, 2, 42, 1],
    [12, 3, 26, 4],
    [12, 11, 44, 3],
    [12, 25, 22, 4],
    [12, 33, 48, 3],
  ],
  // uses: a terminal
  [
    [0, 0, 62, 40],
    [6, 8, 4, 4, 1],
    [13, 8, 30, 3],
    [6, 17, 4, 4, 1],
    [13, 17, 20, 3],
    [6, 27, 7, 9, 1],
  ],
  // contact: an envelope
  [
    [12, 6, 40, 28],
    [12, 6, 40, 3, 1],
    [28, 14, 8, 8, 1],
  ],
];

function Sketch({ page }: { page: number }) {
  return (
    <span className="dm-sketch" aria-hidden="true">
      {SKETCHES[page].map(([left, top, width, height, lit], k) => (
        <i
          key={`${left} ${top} ${height}`}
          data-lit={lit}
          style={{ left, top, width, height, "--k": k } as React.CSSProperties}
        />
      ))}
    </span>
  );
}

/** Stops the page behind the menu. Counts like the dialogs do, since one can open over the menu. */
function lockPage() {
  const { body, documentElement: html } = document;
  const behind = document.querySelectorAll<HTMLElement>("#main, #main ~ footer");
  const count = () => Number(body.getAttribute("data-scroll-locked") ?? 0);
  body.setAttribute("data-scroll-locked", `${count() + 1}`);
  html.style.overflow = "hidden";
  html.setAttribute("data-menu", "");
  for (const el of behind) el.inert = true;
  return () => {
    const left = count() - 1;
    if (left > 0) body.setAttribute("data-scroll-locked", `${left}`);
    else body.removeAttribute("data-scroll-locked");
    html.style.overflow = "";
    html.removeAttribute("data-menu");
    for (const el of behind) el.inert = false;
  };
}

/**
 * The menu below `md`: dots grow out of the hamburger until they cover the page, then the page
 * names rise one by one. It lives inside the header, under the header's own controls.
 */
export function MobileMenu({ status }: { status: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const list = useRef<HTMLElement>(null);
  const wave = useRef<DotWave | null>(null);
  /** where the dots go when the menu closes: the picked name, or the hamburger */
  const goal = useRef<Element | null>(null);
  const lenis = useLenis();
  const links = path === "/" ? pages.slice(1) : pages;

  // The menu stays until the new page is there, so a slow network never shows the old one again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: close whenever the route changes
  useEffect(() => setOpen(false), [path]);

  useEffect(() => {
    if (!canvas.current) return;
    const made = createDotWave(canvas.current);
    wave.current = made;
    const size = new ResizeObserver(() => made?.resize());
    size.observe(canvas.current);
    const theme = new MutationObserver(() => made?.paint());
    theme.observe(document.documentElement, { attributeFilter: ["class"] });
    return () => {
      size.disconnect();
      theme.disconnect();
      made?.destroy();
    };
  }, []);

  useLayoutEffect(() => {
    const at = sheet.current;
    if (!open || !at) return;
    const centre = (el: Element | null) => {
      const s = at.getBoundingClientRect();
      const r = (el ?? at).getBoundingClientRect();
      return [r.left + r.width / 2 - s.left, r.top + r.height / 2 - s.top] as const;
    };
    const plain = isPlain() || !wave.current;
    at.toggleAttribute("data-plain", plain);
    goal.current = null;
    if (!plain) wave.current?.open(...centre(button.current));
    const unlock = lockPage();
    lenis?.stop();
    list.current?.focus({ preventScroll: true });

    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      setOpen(false);
      button.current?.focus();
    };
    const wide = window.matchMedia("(min-width: 768px)");
    const grow = () => wide.matches && setOpen(false);
    document.addEventListener("keydown", key);
    wide.addEventListener("change", grow);
    return () => {
      document.removeEventListener("keydown", key);
      wide.removeEventListener("change", grow);
      lenis?.start();
      unlock();
      wave.current?.close(...centre(goal.current ?? button.current));
      for (const a of at.querySelectorAll("[data-hit]")) a.removeAttribute("data-hit");
    };
  }, [open, lenis]);

  /** The dots and the names answer to the finger, also while it slides over them. */
  const touch = (e: PointerEvent<HTMLElement>, on: boolean) => {
    const at = e.currentTarget.getBoundingClientRect();
    wave.current?.touch(on ? { x: e.clientX - at.left, y: e.clientY - at.top } : null);
    const under = on ? document.elementFromPoint(e.clientX, e.clientY)?.closest("a") : null;
    for (const a of e.currentTarget.querySelectorAll("a"))
      a.toggleAttribute("data-hit", a === under);
  };

  return (
    <div className="md:hidden">
      <button
        ref={button}
        type="button"
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        aria-controls="mobile-menu"
        onClick={() => setOpen((o) => !o)}
        className="menu-button -mr-2.5"
      >
        <i />
        <i />
        <i />
      </button>
      <div
        ref={sheet}
        id="mobile-menu"
        data-open={open ? "" : undefined}
        inert={!open}
        className="dot-menu"
        style={{ "--n": links.length } as React.CSSProperties}
        onPointerMove={(e) => touch(e, true)}
        onPointerDown={(e) => touch(e, true)}
        onPointerUp={(e) => e.pointerType !== "mouse" && touch(e, false)}
        onPointerCancel={(e) => touch(e, false)}
        onPointerLeave={(e) => touch(e, false)}
      >
        <canvas ref={canvas} />
        <nav ref={list} aria-label="Main" tabIndex={-1}>
          <ul>
            {links.map((item, i) => {
              const page = pages.indexOf(item);
              return (
                <li key={item.href} style={{ "--i": i } as React.CSSProperties}>
                  <Link
                    href={item.href}
                    draggable={false}
                    aria-current={isActive(path, item.href) ? "page" : undefined}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                      goal.current = e.currentTarget.querySelector(".dm-name");
                      e.currentTarget.setAttribute("data-hit", "");
                      if (item.href === path) setOpen(false);
                    }}
                  >
                    <em aria-hidden="true">0{page}</em>
                    <span className="dm-name">
                      <span>{item.label}</span>
                    </span>
                    <Sketch page={page} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="dm-foot" style={{ "--i": links.length } as React.CSSProperties}>
          <StatusDot label={status} />
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              window.dispatchEvent(new Event("open-search"));
            }}
          >
            Search
          </button>
        </div>
      </div>
    </div>
  );
}
