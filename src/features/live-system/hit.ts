import { type Camera, TAN } from "./camera";
import { PHONE, RINGS, SLOTS, Y } from "./geometry";
import type { Vec } from "./math";
import { posAt, type Trip } from "./requests";

export type PartKind = "ui" | "phone" | "pod" | "slot" | "ring" | "row" | "trip";
/** A part of the system under the pointer, and the point on it. */
export interface Hit extends Vec {
  kind: PartKind;
  /** pod slot or ring */
  i: number;
  /** a request on its way */
  trip?: Trip;
}

/**
 * The nearest part under a stage px, or null. `running` says whether a slot has a pod in it.
 * Fingers get bigger targets than a mouse.
 */
export function findPart(
  cam: Camera,
  px: number,
  py: number,
  running: (slot: number) => boolean,
  coarse: boolean,
): Hit | null {
  const ray = cam.ray(px, py);
  let best: Hit | null = null;
  let depth = Number.POSITIVE_INFINITY;
  const offer = (t: number, kind: PartKind, i: number, p: Vec) => {
    if (!(t > 0) || t >= depth) return;
    depth = t;
    best = { kind, i, x: p.x, y: p.y, z: p.z };
  };

  const pxPerUnit = cam.H / (2 * TAN);
  for (const [i, s] of SLOTS.entries()) {
    const on = running(i);
    const q = cam.project(s.x, Y.pod - (on ? 0 : 0.46), s.z);
    const reach = Math.max(coarse ? 22 : 10, ((on ? 0.62 : 0.42) * pxPerUnit) / q.w);
    if (Math.hypot(q.x - px, q.y - py) < reach)
      offer(q.w - (on ? 0.4 : 0), on ? "pod" : "slot", i, { x: s.x, y: Y.pod, z: s.z });
  }
  for (const [i, r] of RINGS.entries()) {
    const t = (Y.api + r.y - ray.o.y) / ray.d.y;
    const p = ray.point(t);
    if (Math.abs(Math.hypot(p.x, p.z) - r.r - 0.08) < (coarse ? 0.42 : 0.27))
      offer(t, "ring", i, p);
  }
  let t = (Y.db - ray.o.y) / ray.d.y;
  let p = ray.point(t);
  if (Math.hypot(p.x, p.z) < 4.4) offer(t, "row", 0, p);
  t = -ray.o.z / ray.d.z;
  p = ray.point(t);
  if (p.x > -3.05 && p.x < 1.15 && Math.abs(p.y - Y.ui) < 1.35) offer(t, "ui", 0, p);
  t = (PHONE.z - ray.o.z) / ray.d.z;
  p = ray.point(t);
  if (Math.abs(p.x - PHONE.x) < 0.66 && Math.abs(p.y - Y.ui) < 1.22) offer(t, "phone", 0, p);
  return best;
}

const at: Vec = { x: 0, y: 0, z: 0 };
/**
 * The request nearest to a stage px, or null. A pod, slot or screen under the pointer (`over`)
 * keeps its click unless the pointer is right on the dot, and a finger always means the part.
 */
export function findTrip(
  cam: Camera,
  trips: Trip[],
  px: number,
  py: number,
  over: Hit | null,
  coarse: boolean,
): Hit | null {
  const solid = over !== null && over.kind !== "ring" && over.kind !== "row";
  let near = solid ? (coarse ? 0 : 6) : coarse ? 22 : 13;
  let best: Hit | null = null;
  for (const q of trips) {
    // on its screen, or done
    if (!q.req || q.t < 0.2 || q.t > q.end - 0.15) continue;
    posAt(q.path, q.t, at);
    const { x, y } = cam.project(at.x, at.y, at.z);
    const d = Math.hypot(x - px, y - py);
    if (d >= near) continue;
    near = d;
    best = { kind: "trip", i: 0, x: at.x, y: at.y, z: at.z, trip: q };
  }
  return best;
}
