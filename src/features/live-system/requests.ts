import {
  BRANCHES,
  branchAt,
  branchNear,
  LEAVES,
  leafAt,
  RINGS,
  ROOT,
  SCREENS,
  SLOTS,
  Y,
} from "./geometry";
import type { Req } from "./log";
import { clamp, type Vec } from "./math";
import type { Order } from "./model";

/** x, y, z and the time the request is there. */
export type Stop = [x: number, y: number, z: number, t: number];
export type TripEvent = { t: number } & (
  | { kind: "ring" | "deny"; ring: number }
  | { kind: "pod"; pod: number }
  | { kind: "hit"; x: number; z: number }
  | { kind: "scan" }
  | { kind: "answer" }
  | { kind: "done" }
);

/**
 * How far in a request gets once the checks let it pass: Redis has the answer, no worker is free,
 * the index leads to the row, or Postgres reads the whole table.
 */
export type Reach = "cache" | "busy" | "row" | "scan";

/** One request on its way through the system and back. */
export interface Trip {
  t: number;
  /** the screen that sent it and gets the answer: 0 the phone, 1 the web app */
  screen: number;
  path: Stop[];
  events: TripEvent[];
  reach: Reach;
  /** pod that works on it, or -1 */
  pod: number;
  /** the answer starts here: green on the way back, red when refused */
  turn: number;
  /** it has left its pod by now, so killing the pod no longer matters */
  out: number;
  end: number;
  refused: boolean;
  own: boolean;
  /** the part of the screen the visitor pressed: it leaves from there and comes back to it */
  home?: Vec;
  order: Order | null;
  /** what it asks and gets; null for a lookup straight in the database */
  req: Req | null;
  /** what its app does when the answer arrives */
  deliver?: () => void;
}

export interface Route {
  screen: number;
  /** ring that refuses it (0 rate limit, 1 role, 2 schema), or null when all three let it pass */
  deny: number | null;
  pod: number;
  reach: Reach;
  spin: number;
  rnd: () => number;
  /** where on the screen it starts and ends; left out, the order button */
  home?: Vec;
  /** a retry: carries on from here at this time instead of starting on its screen */
  from?: { at: Vec; t: number };
}

type Planned = Pick<Trip, "path" | "events" | "reach" | "pod" | "turn" | "out" | "end" | "refused">;

/** Works out the whole trip up front: where the request is when, and what happens on the way. */
export function planTrip(route: Route): Planned {
  const { screen, deny, pod, reach, spin, rnd, from, home = SCREENS[screen] } = route;
  const path: Stop[] = [];
  const events: TripEvent[] = [];
  let t = from?.t ?? 0;
  const go = (x: number, y: number, z: number, dt: number) => {
    t += dt;
    path.push([x, y, z, t]);
    return t;
  };
  if (from) go(from.at.x, from.at.y, from.at.z, 0);
  else {
    go(home.x, home.y, home.z, 0);
    // the web app hangs right over the gate, so its way in is lower
    if (screen) go(0.3, Y.api + 1.3, 0.3, 0.45);
    else go(0.9, Y.api + 1.9, 0.4, 0.55);
    for (const [ring, r] of RINGS.entries()) {
      go(0, Y.api + r.y, 0, ring ? 0.13 : 0.3);
      if (ring !== deny) {
        events.push({ t, kind: "ring", ring });
        continue;
      }
      events.push({ t, kind: "deny", ring });
      const turn = t;
      go(screen ? -0.8 - rnd() : 1.5 + rnd(), Y.api + 1.5, 0.9, 0.3);
      go(home.x, home.y, home.z, 0.6);
      return { path, events, reach, pod: -1, turn, out: 0, end: t, refused: true };
    }
  }
  const p = SLOTS[pod];
  events.push({ t: go(p.x, Y.pod, p.z, 0.42), kind: "pod", pod });
  go(p.x, Y.pod - 0.02, p.z, 0.14);
  if (reach === "row") {
    const leaf = Math.floor(rnd() * LEAVES.length);
    const b = branchAt(LEAVES[leaf].branch, spin);
    const l = leafAt(leaf, spin);
    go(ROOT.x, ROOT.y, ROOT.z, 0.36);
    go(b.x, b.y, b.z, 0.2);
    events.push({ t: go(l.x, l.y, l.z, 0.2), kind: "hit", x: l.x, z: l.z });
  } else if (reach === "scan") {
    events.push({ t: go(0, Y.db + 0.5, 0, 0.4), kind: "scan" });
    go(0, Y.db + 0.42, 0, 1.5);
  }
  const turn = t;
  // Redis and a full queue answer at the pod
  const out = go(p.x, Y.pod, p.z, reach === "row" || reach === "scan" ? 0.5 : 0.1);
  events.push({ t: out, kind: "answer" });
  go(0, Y.api - 0.6, 0, 0.42);
  go(0, Y.api + 0.9, 0, 0.3);
  events.push({ t: go(home.x, home.y, home.z, 0.65), kind: "done" });
  return { path, events, reach, pod, turn, out, end: t, refused: reach === "busy" };
}

/** A visitor's own lookup of the row at (x, z): in from the top, to the row, and back out. */
export function planLookup(x: number, z: number, indexed: boolean, spin: number): Planned {
  const top = Y.db + 2.6;
  const row = Y.db + 0.1;
  const b = branchAt(BRANCHES[branchNear(x, z, spin)].branch, spin);
  const path: Stop[] = indexed
    ? [
        [0, top, 0, 0],
        [ROOT.x, ROOT.y, ROOT.z, 0.16],
        [b.x, b.y, b.z, 0.36],
        [x, row, z, 0.56],
        [x, row, z, 0.72],
        [ROOT.x, ROOT.y, ROOT.z, 1.05],
        [0, Y.db + 3.2, 0, 1.4],
      ]
    : [
        [0, top, 0, 0],
        [0, Y.db + 0.5, 0, 0.3],
        [0, Y.db + 0.42, 0, 1.7],
        [x, row, z, 1.95],
        [0, Y.db + 3.2, 0, 2.6],
      ];
  const found = indexed ? 0.56 : 1.95;
  const events: TripEvent[] = [{ t: found, kind: "hit", x, z }];
  if (!indexed) events.unshift({ t: 0.3, kind: "scan" });
  const end = path[path.length - 1][3];
  const reach = indexed ? "row" : "scan";
  return { path, events, reach, pod: -1, turn: found, out: 0, end, refused: false };
}

/** Where on its path a request is at time `t`, along a smooth curve through the stops. */
export function posAt(path: Stop[], t: number, out: Vec): Vec {
  const n = path.length;
  let i = 0;
  while (i < n - 2 && t > path[i + 1][3]) i++;
  const a = path[Math.max(0, i - 1)];
  const b = path[i];
  const c = path[Math.min(n - 1, i + 1)];
  const d = path[Math.min(n - 1, i + 2)];
  const u = clamp((t - b[3]) / Math.max(1e-4, c[3] - b[3]), 0, 1);
  const u2 = u * u;
  const u3 = u2 * u;
  const along = (k: 0 | 1 | 2) =>
    (2 * u3 - 3 * u2 + 1) * b[k] +
    (u3 - 2 * u2 + u) * (c[k] - a[k]) * 0.32 +
    (3 * u2 - 2 * u3) * c[k] +
    (u3 - u2) * (d[k] - b[k]) * 0.32;
  out.x = along(0);
  out.y = along(1);
  out.z = along(2);
  return out;
}
