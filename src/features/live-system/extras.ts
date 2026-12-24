import {
  BRANCHES,
  branchAt,
  LEAVES,
  leafAt,
  OUTBOXES,
  RINGS,
  ROOT,
  SCREENS,
  SLOTS,
  Y,
} from "./geometry";
import { mix, smooth, type Vec } from "./math";
import { MAX_PODS, type Model, OUTBOX_MAX } from "./model";
import type { Palette, Rgb } from "./palette";
import { STRIDE } from "./particles";
import { posAt } from "./requests";
import type { Scene } from "./scene";

/** Points behind the head of a request and of a bolt. */
const TAIL = 16;
const BOLT_TAIL = 18;
const MAX_BOLTS = 12;
export const maxExtras = (small: boolean) =>
  (small ? 34 : 80) * TAIL +
  2 + // the halos of the hovered and the opened request
  (small ? 300 : 700) +
  OUTBOX_MAX +
  MAX_PODS +
  3 +
  MAX_BOLTS * BOLT_TAIL;
/** Floats per line: two ends of place, colour, alpha. */
export const LINE = 14;
export const MAX_LINES = 64;

const at: Vec = { x: 0, y: 0, z: 0 };

/** Requests, sparks, the outboxes, halos and bolts: every point that is not part of the swarm. */
export function writeExtras(v: Scene, m: Model, c: Palette, scale: number, out: Float32Array) {
  let w = 0;
  const put = (x: number, y: number, z: number, color: Rgb, alpha: number, size: number) => {
    if (alpha < 0.004 || w + STRIDE > out.length) return;
    out[w] = x;
    out[w + 1] = y;
    out[w + 2] = z;
    out[w + 3] = color[0];
    out[w + 4] = color[1];
    out[w + 5] = color[2];
    out[w + 6] = alpha;
    out[w + 7] = size;
    w += STRIDE;
  };

  for (const q of v.trips) {
    const marked = v.hover?.trip === q || (q.req !== null && q.req === v.picked);
    for (let k = 0; k < TAIL; k++) {
      const t = q.t - k * 0.017;
      if (t < 0 || t > q.end) continue;
      posAt(q.path, t, at);
      const f = 1 - k / TAIL;
      const color = t < q.turn ? c.amber : q.refused ? c.bad : c.ok;
      const size = k ? 0.075 * f + 0.02 : q.own || marked ? 0.2 : 0.13;
      put(at.x, at.y, at.z, color, f * f * (k ? 0.75 : 1) * v.s, size * scale);
      if (marked && !k) put(at.x, at.y, at.z, color, 0.5 * v.s, 1.3);
    }
  }
  for (const q of v.sparks) put(q.x, q.y, q.z, q.bad ? c.bad : c.amber, q.life, 0.05 * scale);
  const kept = [0, 0];
  for (const { screen } of m.outbox) {
    const i = kept[screen]++;
    const { x, step } = OUTBOXES[screen];
    const y = Y.ui - 1.05 + (i % 12) * 0.17;
    put(x + Math.floor(i / 12) * step, y, SCREENS[screen].z, c.amber, v.s, 0.12 * scale);
  }

  // soft light around what is running; a size over 1 makes a halo
  const halo = v.s * (v.light ? 0.7 : 1);
  for (let i = 0; i < MAX_PODS; i++)
    if (m.up(i))
      put(SLOTS[i].x, Y.pod, SLOTS[i].z, c.pod, (0.1 + v.glow[i] * 0.16) * v.lit[2] * halo, 1.9);
  put(0, Y.db + 0.6, 0, c.db, 0.16 * v.lit[3] * halo * (1 - v.out), 4.6);
  if (!m.offline)
    for (const [i, q] of SCREENS.entries())
      put(q.x, q.y, q.z, c.amber, (0.12 + v.button[i] * 0.3) * v.lit[0] * halo, 2.2);

  for (const b of v.bolts)
    for (let k = 0; k < BOLT_TAIL; k++) {
      const t = b.t - k * 0.045;
      if (t < 0 || t > 1) continue;
      const u = t * t * (3 - 2 * t);
      put(
        mix(b.a.x, b.b.x, u),
        mix(b.a.y, b.b.y, u) + Math.sin(u * Math.PI) * 1.1,
        mix(b.a.z, b.b.z, u),
        c.amber,
        1 - k / BOLT_TAIL,
        (0.24 - 0.011 * k) * scale,
      );
    }
  return w / STRIDE;
}

const gateOut: Vec = { x: 0, y: Y.api + RINGS[2].y, z: 0 };
const gateIn: Vec = { x: 0, y: Y.api + RINGS[0].y, z: 0 };

/** What is connected to what: screens, gate, pods, and the index down to its leaves. */
export function writeLinks(v: Scene, m: Model, c: Palette, out: Float32Array) {
  let n = 0;
  const base = smooth(0.75, 1, v.s) * (v.light ? 0.5 : 0.34) * (1 - v.out);
  const line = (a: Vec, b: Vec, color: Rgb, alpha: number, end = alpha) => {
    if (n >= MAX_LINES || alpha < 0.004) return;
    out.set([a.x, a.y, a.z, ...color, alpha, b.x, b.y, b.z, ...color, end], n * LINE);
    n++;
  };
  if (base <= 0) return 0;
  const { lit, preview } = v;
  for (let i = 0; i < MAX_PODS; i++) {
    if (!m.up(i)) continue;
    const pod = { x: SLOTS[i].x, y: Y.pod, z: SLOTS[i].z };
    const k = base * (0.6 + v.glow[i]);
    line(gateOut, pod, c.pod, k * 0.5 * Math.max(lit[1], lit[2]));
    line(pod, ROOT, c.db, k * 0.45 * Math.max(lit[2], lit[3]));
  }
  // hovering "Drop the index" shows the tree it is about to take away
  const color = preview === "index" ? (m.indexed ? c.bad : c.ok) : c.db;
  const trunk = preview === "index" ? Math.max(v.tree, 0.5) * 1.8 : v.tree;
  // thin lines need more light on black to stand out from the rows
  const tree = base * lit[3] * (v.light ? 1 : 1.9);
  for (const b of BRANCHES)
    line(ROOT, branchAt(b.branch, v.spin), color, Math.min(1, tree * 1.6 * trunk));
  const leaf = tree * v.tree;
  for (const [i, l] of LEAVES.entries())
    line(branchAt(l.branch, v.spin), leafAt(i, v.spin), color, leaf * 1.3, leaf * 0.3);
  const cut = m.offline || preview === "offline";
  const net = preview === "offline" ? 1.6 : m.offline ? 0.12 : 0.5;
  for (const q of SCREENS)
    line(q, gateIn, cut ? c.bad : c.amber, base * net * Math.max(lit[0], lit[1]));
  return n;
}
