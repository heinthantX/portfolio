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
import { type Build, POSE } from "./pieces";
import { posAt } from "./requests";
import type { Scene } from "./scene";

/** Points behind the head of a request and of a bolt. */
const TAIL = 16;
const BOLT_TAIL = 18;
const MAX_BOLTS = 12;
/** Dashes of the line that shows where a hanging piece belongs. */
const DASHES = 6;
export const maxExtras = (small: boolean) =>
  (small ? 34 : 80) * TAIL +
  4 + // the halos of the hovered, the opened, the traced and the first request
  (small ? 300 : 700) +
  OUTBOX_MAX +
  MAX_PODS +
  3 +
  MAX_BOLTS * BOLT_TAIL;
/** Floats per line: two ends of place, colour, alpha. */
export const LINE = 14;
export const MAX_LINES = 64 + 190 * DASHES;
/** Lines of the finished system start to show when its layers are this far together. */
const firm = (joined: number) => smooth(0.7, 1, joined);

const at: Vec = { x: 0, y: 0, z: 0 };

/** Requests, sparks, the outboxes, halos and bolts: every point that is not part of the swarm. */
export function writeExtras(
  v: Scene,
  m: Model,
  b: Build,
  c: Palette,
  scale: number,
  out: Float32Array,
) {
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
    const marked =
      v.hover?.trip === q ||
      (q.req !== null && (q.req === v.picked || (q.req === m.traced && q.t >= q.out)));
    const first = q === v.lead;
    for (let k = 0; k < TAIL; k++) {
      const t = q.t - k * 0.017;
      if (t < 0 || t > q.end) continue;
      posAt(q.path, t, at);
      const f = 1 - k / TAIL;
      const color = t < q.turn ? c.amber : q.refused ? c.bad : c.ok;
      const size = k
        ? (first ? 0.15 : 0.075) * f + 0.02
        : first
          ? 0.26
          : q.own || marked
            ? 0.2
            : 0.13;
      put(at.x, at.y, at.z, color, f * f * (k ? 0.75 : 1) * v.s * v.flow, size * scale);
      if ((marked || first) && !k)
        put(at.x, at.y, at.z, color, (first ? 0.8 : 0.5) * v.s * v.flow, first ? 1.7 : 1.3);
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
  const [ui, , pod, db] = b.joined.map(firm);
  for (let i = 0; i < MAX_PODS; i++)
    if (m.up(i))
      put(
        SLOTS[i].x,
        Y.pod,
        SLOTS[i].z,
        c.pod,
        (0.1 + v.glow[i] * 0.16) * v.lit[2] * halo * pod,
        1.9,
      );
  put(0, Y.db + 0.6, 0, c.db, 0.16 * v.lit[3] * halo * db * (1 - v.out), 4.6);
  if (!m.offline)
    for (const [i, q] of SCREENS.entries())
      put(q.x, q.y, q.z, c.amber, (0.12 + v.button[i] * 0.3) * v.lit[0] * halo * ui, 2.2);

  for (const bolt of v.bolts)
    for (let k = 0; k < BOLT_TAIL; k++) {
      const t = bolt.t - k * 0.045;
      if (t < 0 || t > 1) continue;
      const u = t * t * (3 - 2 * t);
      put(
        mix(bolt.a.x, bolt.b.x, u),
        mix(bolt.a.y, bolt.b.y, u) + Math.sin(u * Math.PI) * 1.1,
        mix(bolt.a.z, bolt.b.z, u),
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
export function writeLinks(v: Scene, m: Model, b: Build, c: Palette, out: Float32Array) {
  let n = 0;
  const base = smooth(0.75, 1, v.s) * (v.light ? 0.5 : 0.34) * (1 - v.out);
  const line = (from: Vec, to: Vec, color: Rgb, alpha: number, end = alpha) => {
    if (n >= MAX_LINES || alpha < 0.004) return;
    out.set([from.x, from.y, from.z, ...color, alpha, to.x, to.y, to.z, ...color, end], n * LINE);
    n++;
  };
  const { lit, preview } = v;
  if (v.s > 0.4) guides(b, v, m, c, line);
  if (base <= 0) return n;
  const [ui, api, pods, db] = b.joined.map(firm);
  for (let i = 0; i < MAX_PODS; i++) {
    if (!m.up(i)) continue;
    const pod = { x: SLOTS[i].x, y: Y.pod, z: SLOTS[i].z };
    const k = base * (0.6 + v.glow[i]);
    line(gateOut, pod, c.pod, k * 0.5 * Math.max(lit[1], lit[2]) * api * pods);
    line(pod, ROOT, c.db, k * 0.45 * Math.max(lit[2], lit[3]) * pods * db);
  }
  // hovering "Drop the index" shows the tree it is about to take away
  const color = preview === "index" ? (m.indexed ? c.bad : c.ok) : c.db;
  const trunk = preview === "index" ? Math.max(v.tree, 0.5) * 1.8 : v.tree;
  // thin lines need more light on black to stand out from the rows
  const tree = base * lit[3] * (v.light ? 1 : 1.9) * db;
  for (const { branch } of BRANCHES)
    line(ROOT, branchAt(branch, v.spin), color, Math.min(1, tree * 1.6 * trunk));
  const leaf = tree * v.tree;
  for (const [i, l] of LEAVES.entries())
    line(branchAt(l.branch, v.spin), leafAt(i, v.spin), color, leaf * 1.3, leaf * 0.3);
  const cut = m.offline || preview === "offline";
  const net = preview === "offline" ? 1.6 : m.offline ? 0.12 : 0.5;
  for (const q of SCREENS)
    line(q, gateIn, cut ? c.bad : c.amber, base * net * Math.max(lit[0], lit[1]) * ui * api);
  return n;
}

const seat: Vec = { x: 0, y: 0, z: 0 };
const hung: Vec = { x: 0, y: 0, z: 0 };
/** Dashed lines from every piece in the air down to its seat, as on an assembly drawing. */
function guides(
  b: Build,
  v: Scene,
  m: Model,
  c: Palette,
  line: (from: Vec, to: Vec, color: Rgb, alpha: number) => void,
) {
  const colors = [c.ui, c.api, c.pod, c.db];
  const q = b.poses;
  const base = (v.light ? 0.55 : 0.42) * smooth(0.6, 0.95, v.s) * (1 - v.out);
  for (const [i, p] of b.pieces.entries()) {
    const w = i * POSE;
    const u = q[w + 8];
    if (u >= 1 || u <= 0 || (p.layer === 2 && !m.pods[p.group].on)) continue;
    const alpha = base * (1 - u) * v.lit[p.layer];
    if (alpha < 0.01) continue;
    seat.x = hung.x = q[w];
    seat.z = hung.z = q[w + 2];
    for (let k = 0; k < DASHES; k++) {
      seat.y = q[w + 1] + (q[w + 5] * k) / DASHES;
      hung.y = q[w + 1] + (q[w + 5] * (k + 0.55)) / DASHES;
      line(seat, hung, colors[p.layer], alpha);
    }
  }
}
