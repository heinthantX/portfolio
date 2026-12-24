import { mulberry32 } from "@/lib/random";

/**
 * The building sites behind the work pages: app screens made of dots. A frame rises from the
 * ground, a crane lowers each part of the screen into it, the finished app runs for a while, then
 * its dots lift off and the next app starts. Pure: a dot's place follows from the site's clock.
 * Everything moves up or down, never sideways.
 */

/** Space between two dots, in scene units. */
const GAP = 0.11;

/** Seconds: the frame, the gap between two loads, one load, the finished app, the lift-off. */
const FRAME = 2.4;
const STEP = 1.3;
const LOAD = 1.9;
const RUN = 10;
const LEAVE = 2.4;
/** Seconds a knocked down app takes to be gone. */
export const FALL = 2;
/** The crane's arm above the app, and how far under it a load starts. */
const ARM = 0.62;
const HANG = 0.35;
/** Space between two braces of the crane. */
const BRACE = 0.28;

type Fill = "box" | "solid" | "text" | "code" | "bars";
/** x and y are its bottom left corner, from the app's bottom left. */
type Part = [fill: Fill, x: number, y: number, w: number, h: number];

export interface Dot {
  x: number;
  y: number;
  /** the part it belongs to, or -1 for the frame */
  part: number;
  alpha: number;
  /** how much accent it has while it stands, 0 to 1 */
  tone: number;
  r: number;
  /** column of a bar chart, or -1 */
  bar: number;
}
export interface App {
  w: number;
  h: number;
  parts: Part[];
  dots: Dot[];
}
export interface Placed {
  y: number;
  alpha: number;
  /** 0 grey, 1 the accent */
  glow: number;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
/** Fast, then slow, like a load that must not hit the ground. */
const settle = (v: number) => 1 - (1 - clamp(v)) ** 3;

function draw(w: number, h: number, phone: boolean, parts: Part[], seed: number): App {
  const rnd = mulberry32(seed);
  const dots: Dot[] = [];
  const put = (x: number, y: number, part: number, alpha: number, tone = 0, bar = -1) =>
    dots.push({ x, y, part, alpha, tone, r: rnd(), bar });
  const row = (x: number, y: number, len: number, part: number, alpha: number, gap = GAP) => {
    const n = Math.max(1, Math.round(len / gap));
    for (let i = 0; i <= n; i++) put(x + (len * i) / n, y, part, alpha);
  };
  const box = (x: number, y: number, bw: number, bh: number, part: number, alpha: number) => {
    row(x, y, bw, part, alpha);
    row(x, y + bh, bw, part, alpha);
    const n = Math.max(2, Math.round(bh / GAP));
    for (let i = 1; i < n; i++)
      for (const side of [x, x + bw]) put(side, y + (bh * i) / n, part, alpha);
  };

  box(0, 0, w, h, -1, 1);
  if (phone) row(w / 2 - 0.22, h - 0.17, 0.44, -1, 0.9, 0.07);
  else {
    row(0, h - 0.34, w, -1, 0.8);
    for (const x of [0.16, 0.32, 0.48]) put(x, h - 0.17, -1, 1, x < 0.2 ? 1 : 0);
  }
  for (const [part, [fill, x, y, pw, ph]] of parts.entries()) {
    if (fill === "box") {
      box(x, y, pw, ph, part, 0.8);
      row(x + 0.14, y + 0.16, pw * 0.5, part, 0.6);
    } else if (fill === "bars") {
      const columns = Math.floor(pw / 0.33);
      for (let c = 0; c < columns; c++)
        for (let up = 0; up <= ph; up += GAP)
          for (const side of [0, GAP]) put(x + c * 0.33 + side, y + up, part, 0.85, 0.3, c);
    } else if (fill === "solid") {
      // every other dot, like a brick wall
      const rows = Math.round(ph / GAP);
      const cols = Math.round(pw / GAP);
      for (let j = 0; j <= rows; j++)
        for (let i = j % 2; i <= cols; i += 2)
          put(x + (pw * i) / cols, y + (ph * j) / rows, part, 0.7, 0.45);
    } else
      for (let up = ph; up >= 0; up -= 0.24) {
        const indent = fill === "code" ? Math.floor(rnd() * 3) * 0.24 : 0;
        row(x + indent, y + up, (pw - indent) * (0.45 + rnd() * 0.55), part, 0.7, 0.085);
      }
  }
  return { w, h, parts, dots };
}

const windowApp = (parts: Part[], seed: number) => draw(5, 3.3, false, parts, seed);
const phoneApp = (parts: Part[], seed: number) => draw(1.9, 3.7, true, parts, seed);

/** Browser windows: a dashboard, a code editor, a shop, a board. Lower parts come first. */
export const WINDOWS: App[] = [
  windowApp(
    [
      ["solid", 0.18, 0.2, 0.7, 2.55],
      ["bars", 1.15, 0.2, 2.2, 1.45],
      ["text", 3.65, 0.24, 1.15, 1.4],
      ["box", 1.15, 1.95, 1.05, 0.75],
      ["box", 2.45, 1.95, 1.05, 0.75],
      ["box", 3.75, 1.95, 1.05, 0.75],
    ],
    3,
  ),
  windowApp(
    [
      ["solid", 1.3, 0.18, 3.5, 0.5],
      ["text", 0.18, 0.24, 0.8, 2.5],
      ["code", 1.3, 0.95, 3.5, 0.72],
      ["code", 1.3, 1.95, 3.5, 0.8],
    ],
    5,
  ),
  windowApp(
    [
      ["box", 0.2, 0.2, 1.34, 1.15],
      ["box", 1.83, 0.2, 1.34, 1.15],
      ["box", 3.46, 0.2, 1.34, 1.15],
      ["text", 0.2, 1.7, 1.7, 0.98],
      ["solid", 2.3, 1.65, 2.5, 1.05],
    ],
    8,
  ),
  windowApp(
    [
      ["box", 0.2, 0.2, 1.35, 1.2],
      ["box", 1.83, 0.2, 1.35, 0.7],
      ["solid", 3.45, 0.2, 1.35, 1.5],
      ["box", 1.83, 1.15, 1.35, 1.45],
      ["solid", 0.2, 1.65, 1.35, 0.95],
      ["box", 3.45, 1.95, 1.35, 0.65],
    ],
    13,
  ),
];

/** Phones: a feed, a chat, a wallet. */
export const PHONES: App[] = [
  phoneApp(
    [
      ["solid", 0.2, 0.2, 1.5, 0.3],
      ["text", 0.2, 0.78, 1.5, 0.72],
      ["solid", 0.2, 1.8, 1.5, 0.95],
      ["box", 0.2, 3, 1.5, 0.36],
    ],
    21,
  ),
  phoneApp(
    [
      ["box", 0.2, 0.2, 1.5, 0.36],
      ["solid", 0.75, 0.85, 0.95, 0.45],
      ["solid", 0.2, 1.55, 1.1, 0.6],
      ["solid", 0.6, 2.4, 1.1, 0.34],
      ["solid", 0.2, 3, 0.8, 0.34],
    ],
    34,
  ),
  phoneApp(
    [
      ["text", 0.2, 0.22, 1.5, 0.96],
      ["bars", 0.22, 1.5, 1.6, 0.95],
      ["box", 0.2, 2.65, 1.5, 0.7],
    ],
    55,
  ),
];

/** When a part touches down, when the finished app lifts off, and how long a site takes. */
export const landsAt = (part: number) => FRAME + part * STEP + LOAD;
export const leavesAt = (app: App) => landsAt(app.parts.length - 1) + RUN;
export const cycleOf = (app: App) => leavesAt(app) + LEAVE;

/** How far a part hangs above its place when the crane starts to lower it. */
const dropOf = (app: App, part: number) =>
  app.h + ARM - HANG - (app.parts[part][2] + app.parts[part][4]);

/** A bar's height, 0.2 to 1: a new value every 1.7 seconds, each column at its own moment. */
function barLevel(bar: number, t: number) {
  const at = t / 1.7 + bar * 0.37;
  const k = Math.floor(at);
  const value = (n: number) =>
    0.2 + 0.8 * Math.abs((Math.sin(n * 12.9898 + bar * 78.233) * 43758.5453) % 1);
  return value(k) + (value(k + 1) - value(k)) * smooth((at - k) * 2.2);
}

/** Where a dot is `t` seconds into its app. `fall`: seconds since a click knocked it down. */
export function placeDot(app: App, d: Dot, t: number, fall: number, out: Placed): Placed {
  const high = d.y / app.h;
  out.y = d.y;
  out.alpha = d.alpha;
  if (d.part < 0) {
    const since = t - high * (FRAME - 1) - d.r * 0.25;
    const u = clamp(since / 0.75);
    out.y -= (1 - settle(u)) * 1.5;
    out.alpha *= u;
    out.glow = Math.max(d.tone, u < 1 ? 0.9 : 0.9 * Math.exp(-(since - 0.75) * 3));
  } else {
    const since = t - landsAt(d.part);
    const u = clamp(1 + since / LOAD);
    out.y += (1 - settle(u)) * dropOf(app, d.part);
    out.alpha *= clamp(u * 2.5);
    out.glow = Math.max(d.tone, since < 0 ? 0.8 : Math.exp(-since * 2.4));
    if (d.bar >= 0) {
      const [, , base, , tall] = app.parts[d.part];
      const over = barLevel(d.bar, t) * tall - (d.y - base);
      out.alpha *= clamp(over / GAP + 1);
      if (over < GAP) out.glow = 1;
    }
  }
  // the finished app runs: a line of light climbs through it again and again
  const run = t - landsAt(app.parts.length - 1) - 0.6;
  if (run > 0) {
    const scan = ((run * 1.1) % (app.h + 1.6)) - 0.8;
    out.glow = Math.max(out.glow, Math.exp(-((d.y - scan) ** 2) * 14));
  }
  const gone = clamp((t - leavesAt(app) - (1 - high) * 0.9 - d.r * 0.5) / 1);
  if (gone > 0) {
    out.y += gone * gone * 2.8;
    out.alpha *= 1 - gone;
    out.glow = Math.max(out.glow, 0.8 * gone);
  }
  if (fall > 0) {
    // the lower parts give way first, and everything ends as rubble on the ground
    const down = Math.max(0, fall - high * 0.45 - d.r * 0.2);
    out.y = Math.max(Math.min(out.y, d.r * 0.3 - 0.45), out.y - 5 * down * down);
    out.alpha *= clamp((FALL - fall) * 1.6);
    out.glow = Math.max(out.glow, clamp(down * 4) * 0.9);
  }
  return out;
}

/** The crane's cables: the middle of the part each one holds, where its hook is, how clear it is. */
export function cables(app: App, t: number) {
  const out: { x: number; y: number; alpha: number }[] = [];
  for (const [part, [, x, y, w, h]] of app.parts.entries()) {
    const since = t - landsAt(part);
    if (since < -LOAD || since > 0.7) continue;
    // after the touch-down the empty hook goes back up
    const lift =
      (since < 0 ? 1 - settle(1 + since / LOAD) : (since / 0.7) ** 2) * dropOf(app, part);
    const alpha = since < 0 ? clamp((1 + since / LOAD) * 2.5) : 1 - since / 0.7;
    out.push({ x: x + w / 2, y: y + h + lift, alpha });
  }
  return out;
}

/** The top of the crane, where its light sits. */
export const beacon = (app: App) => ({ x: app.w + 0.4, y: app.h + ARM + 0.58 });
/** Height of the arm the cables hang from. */
export const armY = (app: App) => app.h + ARM;

/** A tower crane with its mast right of the app and its arm over it: lines as x, y, x2, y2. */
export function crane(app: App) {
  const out: [number, number, number, number][] = [];
  const [arm, top] = [armY(app), armY(app) + 0.16];
  const [left, right] = [app.w + 0.3, app.w + 0.5];
  const [tip, tail] = [-0.3, app.w + 1.05];
  const light = beacon(app);
  out.push(
    [left, -0.5, left, top],
    [right, -0.5, right, top],
    [left - 0.2, -0.5, right + 0.2, -0.5],
  );
  const steps = Math.round((top + 0.5) / BRACE);
  const rung = (top + 0.5) / steps;
  for (let i = 0; i < steps; i++) {
    const y = -0.5 + i * rung;
    out.push(i % 2 ? [right, y, left, y + rung] : [left, y, right, y + rung]);
  }
  out.push([tip, arm, tail, arm], [tip + BRACE / 2, top, tail, top]);
  const braces = Math.round((tail - tip) / BRACE);
  for (let i = 0; i < braces; i++) {
    const x = tip + ((tail - tip) * i) / braces;
    const next = tip + ((tail - tip) * (i + 0.5)) / braces;
    out.push([x, arm, next, top], [next, top, next * 2 - x, arm]);
  }
  out.push([left, top, light.x, light.y], [right, top, light.x, light.y]);
  out.push([light.x, light.y, app.w * 0.35, top], [light.x, light.y, tail, top]);
  // the counterweight
  out.push([tail - 0.25, arm, tail - 0.25, arm - 0.3], [tail, arm, tail, arm - 0.3]);
  out.push([tail - 0.25, arm - 0.3, tail, arm - 0.3]);
  return out;
}

/** The level line that climbs with the frame: its height, and how clear it is. */
export function levelLine(app: App, t: number) {
  const u = t / (FRAME - 0.6);
  return { y: clamp(u) * app.h, alpha: clamp(t * 4) * clamp((FRAME + 0.3 - t) * 2) };
}

/** The drawing around the app (corner marks, dimension lines): there from the frame to lift-off. */
export const drawingAlpha = (app: App, t: number) =>
  clamp(t * 1.5) * clamp((leavesAt(app) + 1.2 - t) * 1.2);

export interface Site {
  /** middle of the site as a share of the view at its depth, -0.5 to 0.5 */
  u: number;
  v: number;
  z: number;
  scale: number;
  /** the crane stands on the left */
  mirror: boolean;
  /** steps back once the page scrolls and text moves over it */
  front: boolean;
  /** all of one size */
  apps: App[];
  /** the app being built, its clock, and the seconds since a click knocked it down (0: standing) */
  app: number;
  t: number;
  fall: number;
}

/**
 * Sites start at different stages, so the page opens in the middle of the work. A still picture
 * starts later, when there is more to see.
 */
export function createSites(low: boolean, still = false): Site[] {
  const site = (place: number[], apps: App[], app: number, t: number, more = {}): Site => {
    const [u, v, z, scale] = place;
    return {
      u,
      v,
      z,
      scale,
      mirror: false,
      front: false,
      apps,
      app,
      t: still ? t + 6 : t,
      fall: 0,
      ...more,
    };
  };
  return low
    ? [
        site([0.2, 0.14, -1.5, 1.05], PHONES, 0, 2.2),
        site([-0.12, -0.34, -3, 0.95], WINDOWS, 0, 4.4),
      ]
    : [
        site([0.269, 0.131, 0, 0.8], WINDOWS, 0, 1.2, { front: true }),
        site([-0.47, -0.06, -1, 0.95], PHONES, 1, 6),
        site([0.47, -0.42, -1, 0.95], PHONES, 0, 1.2, { mirror: true }),
        site([-0.2, -0.46, -3.5, 1.1], WINDOWS, 1, 7),
      ];
}

/** Moves a site's clock on; a finished or knocked down app makes room for the next build. */
export function stepSite(site: Site, dt: number) {
  if (site.fall > 0) {
    site.fall += dt;
    if (site.fall < FALL) return;
    Object.assign(site, { fall: 0, t: 0 });
    return;
  }
  site.t += dt;
  if (site.t < cycleOf(site.apps[site.app])) return;
  site.t = 0;
  site.app = (site.app + 1) % site.apps.length;
}
