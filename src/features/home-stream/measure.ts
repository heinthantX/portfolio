import { type Box, sectionRegimes, type WaveLayout, type WaveSection } from "./waveDriver";

const HOME_IDS = ["about", "experience", "work", "how-i-work", "stack", "notes", "contact"];
const TEXT = "main h1, main h2, main h3, main p, main li, main blockquote";

/**
 * Reads the home page into document coordinates: the sections the stream passes, where it starts
 * (just under the hero) and lands (the Contact CTA), and the text it must thin under. Call on
 * resize and layout changes, never per frame. Null when the hero is not on the page.
 */
export function measureLayout(vw: number, vh: number): WaveLayout | null {
  const main = document.getElementById("main");
  const hero = main?.querySelector("[data-live-hero]");
  if (!main || !hero) return null;
  const sy = window.scrollY;
  const docRect = (el: Element) => {
    const r = el.getBoundingClientRect();
    return { l: r.left, r: r.right, t: r.top + sy, b: r.bottom + sy };
  };

  const blocks = HOME_IDS.flatMap((id) => {
    const el = document.getElementById(id);
    return el ? [{ el, id }] : [];
  });
  const rects = blocks.map((b) => ({ ...b, ...docRect(b.el) })).filter((b) => b.b - b.t > 40);
  if (!rects.length) return null;

  // the stream lands just left of the last section's CTA
  const last = rects[rects.length - 1];
  const cta = last.el.querySelector("a[data-magnetic]");
  let yEnd: number;
  let endX: number;
  if (cta) {
    const c = docRect(cta);
    yEnd = (c.t + c.b) / 2;
    endX = Math.max(24, c.l - 22);
  } else {
    yEnd = last.b - Math.min(160, 0.2 * vh);
    endX = vw / 2;
  }
  const spans = rects.map((r) => ({ t: r.t, b: r.b, id: r.id }));
  if (spans[spans.length - 1].id !== "contact")
    spans.push({ t: yEnd - 500, b: yEnd + 100, id: "" });
  const sections: WaveSection[] = spans.map((s, i) => ({
    top: s.t,
    bottom: s.b,
    ...sectionRegimes(s.id || undefined, i, i === spans.length - 1),
  }));

  // the system pours into the stream: from inside its lower edge, or on phones, where the
  // controls sit there, from just above the hero's end
  const yStart = docRect(hero).b - (vw < 768 ? 0.02 : 0.2) * vh;

  /** where the text of an element is: its own box can be much wider */
  const textRect = (el: Element): Box | null => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return { l: r.left, r: r.right, t: r.top + sy, b: r.bottom + sy };
  };
  const text: Box[] = [];
  for (const el of main.querySelectorAll(TEXT)) {
    const r = hero.contains(el) ? null : textRect(el);
    if (r && r.b > yStart) text.push(r);
  }

  // each section's heading block (eyebrow + title), by the extent of its text, not its box
  const heads: Box[] = [];
  for (const { el } of rects) {
    const block = el.querySelector('[data-reveal="headline"]');
    if (!block) continue;
    let box: Box | null = null;
    for (const child of block.children) {
      const b = textRect(child);
      if (!b) continue;
      box = box
        ? {
            l: Math.min(box.l, b.l),
            r: Math.max(box.r, b.r),
            t: Math.min(box.t, b.t),
            b: Math.max(box.b, b.b),
          }
        : b;
    }
    if (box && box.b > yStart) heads.push(box);
  }

  return {
    vw,
    vh,
    yStart,
    yEnd: Math.max(yEnd, yStart + 600),
    startX: vw / 2,
    endX,
    sections,
    text,
    heads,
  };
}
