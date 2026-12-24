/**
 * The sheet behind the phone menu: a grid of dots that grow out of one point until they touch and
 * cover the screen, and shrink back into another. Canvas only; mobile-menu.tsx owns the DOM.
 */

/** Seconds the sheet takes to open and to close. */
const OPEN = 0.62;
const CLOSE = 0.46;
/** Average frame time (ms) of one run over which the next run draws less. */
const SLOW = 24;
/** Space between dots, by level: all of them, then fewer. A level past the last draws none. */
const GAPS = [15, 22];
/** How far the finger's light reaches, in px. */
const REACH = 95;

const easeOut = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - (1 - t) ** 3);

/** Growth of a dot when the sheet is `p` open; `far` is 0 at the origin, 1 at the last corner. */
export const growth = (p: number, far: number) => (p * 1.55 - far) / 0.55;
/** Its radius: over half the diagonal of its cell at the end, so the dots leave no hole. */
export const radius = (p: number, far: number, gap: number) => easeOut(growth(p, far)) * gap * 0.74;
/** What a phone gets after a run at `frameMs` a frame: fewer dots, then a plain fade. */
export const nextLevel = (level: number, frameMs: number) =>
  Math.min(GAPS.length, level + (frameMs > SLOW ? 1 : 0));

/** Kept for the whole visit: a phone that was slow once stays on the cheaper sheet. */
let level = 0;
/** True when the menu should just fade: no canvas can keep up, or the visitor wants no motion. */
export const isPlain = () =>
  level >= GAPS.length || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A dot in one colour, to stamp at any size. */
function stamp(color: string, size: number) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d");
  if (g) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

export type DotWave = NonNullable<ReturnType<typeof createDotWave>>;

export function createDotWave(canvas: HTMLCanvasElement) {
  const g = canvas.getContext("2d");
  if (!g) return null;
  let sheet = "";
  let stamps: HTMLCanvasElement[] = [];
  let W = 0;
  let H = 0;
  let gap = GAPS[0];
  let p = 0;
  let want = 0;
  const from = { x: 0, y: 0 };
  const finger = { x: 0, y: 0, on: false, heat: 0 };
  let raf = 0;
  let last = 0;
  let frames = 0;
  let spent = 0;
  let odd = false;

  function paint() {
    const css = getComputedStyle(document.documentElement);
    sheet = css.getPropertyValue("--surface");
    stamps = [
      stamp(sheet, 64),
      stamp(css.getPropertyValue("--muted"), 16),
      stamp(css.getPropertyValue("--accent"), 32),
    ];
  }
  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!g || !w || !h || (w === W && h === H)) return;
    W = w;
    H = h;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw(now: number) {
    if (!g) return;
    raf = requestAnimationFrame(draw);
    const ms = Math.max(0, now - last);
    last = now;
    const dt = Math.min(0.05, ms / 1000);
    const { heat } = finger;
    finger.heat += ((finger.on ? 1 : 0) - heat) * Math.min(1, dt * 9);
    if (p !== want) {
      const step = dt / (want ? OPEN : CLOSE);
      p = want ? Math.min(1, p + step) : Math.max(0, p - step);
      if (frames++) spent += ms;
      if (p === want) {
        // closing shares its time with a new page, so only opening tells how fast the phone is
        if (want) level = nextLevel(level, spent / Math.max(1, frames - 1));
        frames = 0;
        spent = 0;
      }
    } else {
      // at rest only the slow wave moves, and half the frames are enough for it
      odd = !odd;
      if (odd && finger.heat < 0.02) return;
    }
    g.globalAlpha = 1;
    g.clearRect(0, 0, W, H);
    if (!p && !want) {
      cancelAnimationFrame(raf);
      raf = 0;
      return;
    }

    const [big, dim, lit] = stamps;
    const reach = Math.hypot(Math.max(from.x, W - from.x), Math.max(from.y, H - from.y));
    if (p === 1) {
      g.fillStyle = sheet;
      g.fillRect(0, 0, W, H);
    } else
      for (let y = gap / 2; y < H + gap; y += gap)
        for (let x = gap / 2; x < W + gap; x += gap) {
          const r = radius(p, Math.hypot(x - from.x, y - from.y) / reach, gap);
          if (r > 0.3) g.drawImage(big, x - r, y - r, r * 2, r * 2);
        }
    for (let y = gap / 2; y < H + gap; y += gap)
      for (let x = gap / 2; x < W + gap; x += gap) {
        const grown = growth(p, Math.hypot(x - from.x, y - from.y) / reach);
        if (grown < 0.35) continue;
        const dx = x - finger.x;
        const dy = y - finger.y;
        const d = Math.hypot(dx, dy);
        const near = Math.max(0, 1 - d / REACH) * finger.heat;
        // the front of the wave glows as it passes
        const front = p < 1 ? 1 - Math.abs(grown - 0.8) * 2 : 0;
        const hot = Math.max(near, front);
        const r = 1 + near * 1.7;
        const push = (near * near * 13) / (d || 1);
        const wave = 0.5 + 0.5 * Math.sin(y * 0.03 + x * 0.011 - now * 0.0011);
        g.globalAlpha = hot > 0.04 ? 0.12 + hot * 0.75 : 0.1 + wave * 0.16;
        g.drawImage(hot > 0.04 ? lit : dim, x + dx * push - r, y + dy * push - r, r * 2, r * 2);
      }
  }
  function run(x: number, y: number, to: number) {
    Object.assign(from, { x, y });
    want = to;
    frames = 0;
    spent = 0;
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(draw);
  }

  return {
    paint,
    resize,
    /** Grows the sheet out of a point. */
    open(x: number, y: number) {
      gap = GAPS[Math.min(level, GAPS.length - 1)];
      paint();
      resize();
      run(x, y, 1);
    },
    /** Shrinks it into a point. */
    close(x: number, y: number) {
      finger.on = false;
      if (p) run(x, y, 0);
    },
    /** Where the finger is, or null when it left. */
    touch(at: { x: number; y: number } | null) {
      finger.on = at !== null;
      if (at) Object.assign(finger, at);
    },
    destroy: () => cancelAnimationFrame(raf),
  };
}
