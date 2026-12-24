import { nameSpace } from "./camera";

export const NAME_FONT_WEIGHT = 700;
/** Canvas pixels the text is drawn on: enough for smooth edges, quick to read back. */
const AREA = 420_000;

interface Glyph {
  text: string;
  /** stage px */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Every letter of `el` with its place on the stage. */
function letters(el: HTMLElement, stage: DOMRect): Glyph[] {
  const out: Glyph[] = [];
  const range = document.createRange();
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const text = node.textContent ?? "";
    for (let i = 0; i < text.length; i++) {
      if (!text[i].trim()) continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const r = range.getBoundingClientRect();
      if (r.width)
        out.push({
          text: text[i],
          x: r.left - stage.left,
          y: r.top - stage.top,
          w: r.width,
          h: r.height,
        });
    }
  }
  return out;
}

/** `word` in the place of the name: as wide, one line per line of the name. */
function instead(word: string, name: Glyph[], px: number, x: CanvasRenderingContext2D): Glyph[] {
  const left = Math.min(...name.map((g) => g.x));
  const right = Math.max(...name.map((g) => g.x + g.w));
  const tops = [...new Set(name.map((g) => Math.round(g.y)))].sort((a, b) => a - b);
  const lines = tops.length > 1 ? word.split(" ") : [word];
  const middle = (tops[0] + tops[tops.length - 1] + name[0].h) / 2;
  const widest = Math.max(...lines.map((l) => x.measureText(l).width));
  const k = (right - left) / widest;
  const h = name[0].h * k;
  const step = px * k * 0.932;
  return lines.map((text, i) => {
    const w = x.measureText(text).width * k;
    const y = middle - h / 2 + (i - (lines.length - 1) / 2) * step;
    return { text, x: (left + right - w) / 2, y, w, h };
  });
}

/**
 * Points for the swarm over the real heading, wherever CSS put it: draws its letters in the same
 * font at the same place, then picks filled pixels. Writes world places for a stage of W x H.
 */
export function nameTargets(
  h1: HTMLElement,
  stage: HTMLElement,
  out: Float32Array,
  rnd: () => number,
  word?: string,
) {
  const box = stage.getBoundingClientRect();
  const x = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  let glyphs = letters(h1, box);
  if (!x || !glyphs.length) return;
  const css = getComputedStyle(h1);
  const px = Number.parseFloat(css.fontSize);
  const font = (size: number) => `${NAME_FONT_WEIGHT} ${size}px ${css.fontFamily}`;
  x.font = font(px);
  if (word) glyphs = instead(word, glyphs, px, x);

  const x0 = Math.min(...glyphs.map((g) => g.x));
  const y0 = Math.min(...glyphs.map((g) => g.y));
  const w = Math.max(...glyphs.map((g) => g.x + g.w)) - x0;
  const h = Math.max(...glyphs.map((g) => g.y + g.h)) - y0;
  const k = Math.sqrt(AREA / (w * h));
  x.canvas.width = Math.ceil(w * k);
  x.canvas.height = Math.ceil(h * k);
  for (const g of glyphs) {
    x.font = font(px);
    const m = x.measureText(g.text);
    const size = (px * g.h) / (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent);
    x.font = font(size * k);
    x.fillText(
      g.text,
      (g.x - x0) * k,
      (g.y - y0) * k + x.measureText(g.text).fontBoundingBoxAscent,
    );
  }

  const { width, height } = x.canvas;
  const { data } = x.getImageData(0, 0, width, height);
  const filled: number[] = [];
  for (let i = 0; i < height; i += 2)
    for (let j = 0; j < width; j += 2) if (data[(i * width + j) * 4 + 3] > 120) filled.push(j, i);
  if (!filled.length) return;
  const world = nameSpace(box.width, box.height);
  for (let i = 0; i < out.length; i += 3) {
    const q = Math.floor((rnd() * filled.length) / 2) * 2;
    out[i] = world.x(x0 + (filled[q] + rnd() * 2) / k);
    out[i + 1] = world.y(y0 + (filled[q + 1] + rnd() * 2) / k);
    out[i + 2] = (rnd() - 0.5) * 0.35;
  }
}
