import { TAU, type Vec } from "./math";
import { MAX_PODS } from "./model";

/** The system stands on the y axis: screens on top, then the API gateway, the pods and the rows. */
export const Y = { ui: 4.3, api: 1.35, pod: -1.35, db: -4.5 };
/** The API gateway: rate limit, role, schema. */
export const RINGS = [
  { y: 0.62, r: 2.5 },
  { y: 0, r: 1.95 },
  { y: -0.62, r: 1.4 },
];
/** The screens that send requests, by their order buttons: the phone, then the web app. */
export const SCREENS: Vec[] = [
  { x: 2.35, y: Y.ui - 0.78, z: 0.7 },
  { x: 0.59, y: Y.ui - 1.04, z: 0 },
];
export const [PHONE, WEB] = SCREENS;
/** The middle of the web app's window. */
export const WEB_X = -0.95;
/** The lines of text on each screen: height of the first over the middle, and the step down. */
export const LINES = [
  { top: 0.06, step: 0.18, count: 3 },
  { top: -0.22, step: 0.2, count: 4 },
];
/** Beside each screen, what it keeps while offline: the first column, and the step to the next. */
export const OUTBOXES = [
  { x: PHONE.x + 0.82, step: 0.16 },
  { x: -3.2, step: -0.16 },
];
export const DISK_R = 4.3;

/** Pod slots, nearest the middle first, so the cluster grows outward. */
export const SLOTS = Array.from({ length: MAX_PODS }, (_, i) => ({
  x: ((i % 4) - 1.5) * 1.45,
  z: (Math.floor(i / 4) - 1) * 1.45,
})).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));

export const KIND = { ui: 0, gate: 1, pod: 2, row: 3, dust: 4 } as const;

export interface Particles {
  n: number;
  /** resting place in the system (pod points are relative to their pod) */
  home: Float32Array;
  /** place in the name */
  name: Float32Array;
  pos: Float32Array;
  vel: Float32Array;
  /** 0..1 after a blast: a hot point's spring is loose, so it drifts before it comes back */
  heat: Float32Array;
  rand: Float32Array;
  kind: Uint8Array;
  /** ui: 1 on the phone's order button, 2 on the web app's; gate: ring; pod: slot */
  group: Uint8Array;
  /** gate and rows: radius and angle, since both turn */
  polar: Float32Array;
}

const SHARE = [0.2, 0.17, 0.24, 0.34];
type Point = [x: number, y: number, z: number];

/** Places `n` points over the system. Every other point alone still draws the whole shape. */
export function buildParticles(n: number, rnd: () => number): Particles {
  const p: Particles = {
    n,
    home: new Float32Array(n * 3),
    name: new Float32Array(n * 3),
    pos: new Float32Array(n * 3),
    vel: new Float32Array(n * 3),
    heat: new Float32Array(n),
    rand: new Float32Array(n),
    kind: new Uint8Array(n),
    group: new Uint8Array(n),
    polar: new Float32Array(n * 2),
  };
  const [nUi, nGate, nPod, nRow] = SHARE.map((s) => Math.floor(s * n));
  let i = 0;
  const put = (x: number, y: number, z: number, kind: number, group = 0, r = 0, a = 0) => {
    if (i >= n) return;
    p.home.set([x, y, z], i * 3);
    p.kind[i] = kind;
    p.group[i] = group;
    p.polar.set([r, a], i * 2);
    p.rand[i] = rnd();
    i++;
  };
  /** `count` points along the outline of a rect, or over its area. */
  const rect = (
    count: number,
    [cx, cy, z]: Point,
    w: number,
    h: number,
    fill: "outline" | "area" = "outline",
    group = 0,
  ) => {
    for (let j = 0; j < count; j++) {
      let x = (rnd() - 0.5) * w;
      let y = (rnd() - 0.5) * h;
      if (fill === "outline") {
        const t = rnd() * 2 * (w + h);
        if (t < 2 * w) {
          x = (t % w) - w / 2;
          y = t < w ? h / 2 : -h / 2;
        } else {
          x = t < 2 * w + h ? -w / 2 : w / 2;
          y = ((t - 2 * w) % h) - h / 2;
        }
      }
      const jitter = (s: number) => (rnd() - 0.5) * s;
      put(cx + x + jitter(0.012), cy + y + jitter(0.012), z + jitter(0.02), KIND.ui, group);
    }
  };

  // the web app: window, title bar, three dots, side menu, cards, lines of text, order button
  const u = nUi / 100;
  const bx = WEB_X;
  const y = Y.ui;
  rect(u * 20, [bx, y, 0], 4.1, 2.6);
  rect(u * 5, [bx, y + 1.02, 0], 4.1, 0.001);
  for (const d of [-1.85, -1.68, -1.51]) rect(u, [bx + d, y + 1.17, 0], 0.06, 0.06, "area");
  rect(u * 8, [bx - 1.5, y - 0.14, 0], 0.7, 1.9, "area");
  rect(u * 5, [bx - 0.53, y + 0.46, 0], 1.15, 0.78);
  for (const d of [0.62, 1.62]) rect(u * 4, [bx + d, y + 0.46, 0], 0.86, 0.78);
  const [phone, web] = LINES;
  for (let l = 0; l < web.count; l++) {
    const short = l % 2;
    const at: Point = [bx + 0.52 - short * 0.16, y + web.top - l * web.step, 0];
    rect(u * 2.4, at, 2.9 - short * 0.32, 0.02);
  }
  rect(u * 6.5, [WEB.x, WEB.y, WEB.z], 0.86, 0.24, "area", 2);
  // the phone: frame, picture, text, order button
  rect(u * 17, [PHONE.x, y - 0.02, PHONE.z], 1.16, 2.3);
  rect(u * 4, [PHONE.x, y + 0.58, PHONE.z], 0.86, 0.62, "area");
  for (let l = 0; l < phone.count; l++) {
    const at: Point = [PHONE.x - 0.08 * l, y + phone.top - l * phone.step, PHONE.z];
    rect(u * 1.6, at, 0.84 - 0.16 * l, 0.02);
  }
  rect(u * 9, [PHONE.x, PHONE.y, PHONE.z], 0.86, 0.24, "area", 1);
  while (i < nUi) rect(1, [bx, y, 0], 4.1, 2.6);

  // the gate: three rings, each cut into 12 arcs
  let end = nUi + nGate;
  while (i < end) {
    const g = rnd() < 0.45 ? 0 : rnd() < 0.55 ? 1 : 2;
    const a = rnd() * TAU;
    if (((a * 12) / TAU) % 1 > 0.8 && rnd() < 0.93) continue;
    const r = RINGS[g].r + (rnd() < 0.3 ? 0.17 : 0) + (rnd() - 0.5) * 0.035;
    put(0, Y.api + RINGS[g].y + (rnd() - 0.5) * 0.04, 0, KIND.gate, g, r, a);
  }

  // the pods: 12 cubes drawn by their edges, with a core
  end += nPod;
  while (i < end) {
    const s = 0.42;
    const c = [0, 0, 0].map(() => (rnd() < 0.5 ? -s : s));
    const axis = Math.floor(rnd() * 3);
    if (rnd() < 0.8) c[axis] = (rnd() * 2 - 1) * s;
    else for (let k = 0; k < 3; k++) c[k] = (rnd() - 0.5) * 0.34;
    put(c[0], c[1], c[2], KIND.pod, (i >> 1) % MAX_PODS);
  }

  // the rows: a sunflower disk, denser in the middle
  end += nRow;
  const first = i;
  while (i < end) {
    const q = (i - first + 0.5) / nRow;
    const r = DISK_R * q ** 0.56;
    const lift = (rnd() - 0.5) * 0.16 * (1.3 - q) + 0.24 * Math.exp(-r * r);
    put(0, Y.db + lift, 0, KIND.row, 0, r, (i - first) * 2.399963);
  }

  while (i < n) {
    const r = 5 + rnd() * 9;
    const a = rnd() * TAU;
    put(Math.cos(a) * r, (rnd() - 0.5) * 15, Math.sin(a) * r - 3, KIND.dust);
  }
  return p;
}

/** The index: a root over the disk, six branches, three leaves each. */
export interface TreeNode {
  r: number;
  a: number;
  branch: number;
}
export const BRANCHES: TreeNode[] = Array.from({ length: 6 }, (_, b) => ({
  r: 1.25,
  a: (b * TAU) / 6,
  branch: b,
}));
export const LEAVES: TreeNode[] = BRANCHES.flatMap((b) =>
  [-1, 0, 1].map((l) => ({ r: 2.75 + 0.35 * Math.abs(l), a: b.a + l * 0.33, branch: b.branch })),
);
export const ROOT: Vec = { x: 0, y: Y.db + 1.25, z: 0 };
const place = (o: TreeNode, lift: number, spin: number): Vec => ({
  x: Math.cos(o.a + spin) * o.r,
  y: Y.db + lift,
  z: Math.sin(o.a + spin) * o.r,
});
export const branchAt = (b: number, spin: number) => place(BRANCHES[b], 0.62, spin);
export const leafAt = (l: number, spin: number) => place(LEAVES[l], 0.12, spin);

/** The branch whose part of the disk holds the point (x, z). */
export function branchNear(x: number, z: number, spin: number) {
  const a = Math.atan2(z, x) - spin;
  return BRANCHES.reduce((best, b) => (Math.cos(b.a - a) > Math.cos(best.a - a) ? b : best)).branch;
}

/** Which row a point on the disk stands for: 1 in the middle, 1,000,000 at the edge. */
export function rowNumber(x: number, z: number) {
  const q = Math.min(1, Math.hypot(x, z) / DISK_R) ** (1 / 0.56);
  return (1 + Math.floor(q * 999_999)).toLocaleString("en");
}
