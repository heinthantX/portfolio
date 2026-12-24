"use client";

import { useTheme } from "next-themes";
import { useEffect, useId, useRef, useState } from "react";

// Mermaid's colour parser only knows hex/rgb/hsl; the browser resolves tokens to lab()/oklch().
// Painting one pixel converts any CSS colour to sRGB.
function toRgb(color: string, fallback: string): string {
  if (!color) return fallback;
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!ctx) return fallback;
  ctx.fillStyle = fallback;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `rgb(${r}, ${g}, ${b})`;
}

/** the smallest size a diagram may shrink to: 13px text stays about 10px */
const MIN_SCALE = 0.78;

interface MermaidProps {
  chart: string;
}

export function Mermaid({ chart }: MermaidProps) {
  const containerRef = useRef<HTMLElement>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const { resolvedTheme } = useTheme();
  const rawId = useId();
  const diagramId = `mermaid-${rawId.replace(/[^a-zA-Z0-9]/g, "")}`;

  // 1. Observe when the diagram is scrolled into view
  useEffect(() => {
    const el = containerRef.current;
    if (!el || isVisible) return;

    if (!("IntersectionObserver" in window)) {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "250px" },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [isVisible]);

  // 2. Lazy-import mermaid and render SVG with theme 'base' & tokens
  // biome-ignore lint/correctness/useExhaustiveDependencies: resolvedTheme triggers a re-render on theme change
  useEffect(() => {
    if (!isVisible || !chart) return;
    let isCancelled = false;

    async function renderDiagram() {
      try {
        const mermaid = (await import("mermaid")).default;

        const rootStyles = getComputedStyle(document.documentElement);
        const lineStrong = toRgb(
          rootStyles.getPropertyValue("--line-strong").trim() ||
            rootStyles.getPropertyValue("--color-line-strong").trim(),
          "#3A4350",
        );
        const text = toRgb(
          rootStyles.getPropertyValue("--text").trim() ||
            rootStyles.getPropertyValue("--color-text").trim(),
          "#E6EAF0",
        );
        const surface = toRgb(
          rootStyles.getPropertyValue("--surface").trim() ||
            rootStyles.getPropertyValue("--color-surface").trim(),
          "#12161B",
        );
        const isDark =
          document.documentElement.classList.contains("dark") ||
          !document.documentElement.classList.contains("light");

        mermaid.initialize({
          startOnLoad: false,
          theme: "base",
          themeVariables: {
            darkMode: isDark,
            background: "transparent",
            mainBkg: surface,
            textColor: text,
            lineColor: lineStrong,
            primaryColor: surface,
            primaryTextColor: text,
            primaryBorderColor: lineStrong,
            nodeBorder: lineStrong,
            clusterBkg: "transparent",
            clusterBorder: lineStrong,
            edgeLabelBackground: surface,
            fontFamily: "var(--font-mono, ui-monospace, monospace)",
            fontSize: "13px",
          },
          securityLevel: "strict",
        });

        const { svg: renderedSvg } = await mermaid.render(diagramId, chart);

        if (!isCancelled) {
          setSvg(renderedSvg);
          setFailed(false);
        }
      } catch (err) {
        console.error("Mermaid rendering failed:", err);
        if (!isCancelled) {
          setFailed(true);
        }
      }
    }

    renderDiagram();

    return () => {
      isCancelled = true;
    };
  }, [isVisible, chart, diagramId, resolvedTheme]);

  if (failed) {
    return (
      <figure className="my-6 overflow-hidden rounded-md border border-line bg-surface p-4">
        <figcaption className="mb-2 font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground">
          Diagram (raw code)
        </figcaption>
        <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-text">
          <code>{chart}</code>
        </pre>
      </figure>
    );
  }

  const width = Number(svg?.match(/viewBox="\S+ \S+ (\S+)/)?.[1] ?? 0);

  return (
    <section
      ref={containerRef}
      aria-label="Diagram"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a wide diagram scrolls, also with the arrow keys
      tabIndex={0}
      className="my-8 flex min-h-[140px] w-full items-center overflow-x-auto rounded-md border border-line bg-surface/60 p-4 transition-colors hover:border-line-strong sm:p-6"
    >
      {svg ? (
        <div
          className="mx-auto w-full shrink-0 [&_svg]:mx-auto [&_svg]:block [&_svg]:h-auto"
          // on a phone the diagram scrolls sideways instead of shrinking until nobody can read it
          style={{ minWidth: width * MIN_SCALE }}
          // biome-ignore lint/security/noDangerouslySetInnerHtml: Mermaid produces sanitized SVGs
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <div className="mx-auto flex items-center gap-2.5 font-mono text-xs text-muted-foreground animate-pulse">
          <span className="size-2 rounded-full bg-signal" />
          <span>Rendering diagram…</span>
        </div>
      )}
    </section>
  );
}
