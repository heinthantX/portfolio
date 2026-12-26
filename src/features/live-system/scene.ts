import { RINGS, Y } from "./geometry";
import type { Hit } from "./hit";
import type { Req } from "./log";
import { ease, mix, TAU, type Vec } from "./math";
import { MAX_PODS, type Model } from "./model";
import { planTrip, posAt, type Trip, type TripEvent } from "./requests";
import { REFUSALS, settle, success } from "./traffic";
import type { Action } from "./views";

/** A ring spreading over the screen (x, y) or the disk (x, z as y) since `at`. */
export interface Wave {
  x: number;
  y: number;
  at: number;
}
/** A blast through the name: its front moved from `from` to `r` this frame. */
export interface Shock {
  x: number;
  y: number;
  r: number;
  from: number;
  power: number;
  reach: number;
}
/** Flies from a pressed button to the part it changes. */
export interface Bolt {
  a: Vec;
  b: Vec;
  t: number;
  land: (() => void) | null;
}
export interface Spark extends Vec {
  vx: number;
  vy: number;
  vz: number;
  life: number;
  bad: boolean;
}

const keep = <T>(list: T[], item: T, max: number) => {
  list.push(item);
  if (list.length > max) list.shift();
};
const forget = (list: Wave[], before: number) => {
  while (list.length && list[0].at < before) list.shift();
};

/** The first order is quicker than the others, so the numbers do not stay at zero for long. */
const HURRY = 1.5;

export interface Device {
  small: boolean;
  reduced: boolean;
}

export type Scene = ReturnType<typeof createScene>;

/** Everything that moves or glows, on top of what the model says is true. */
export function createScene(m: Model, rnd: () => number, { small, reduced }: Device) {
  const maxTrips = small ? 34 : 80;
  const maxSparks = small ? 300 : 700;

  const v = {
    small,
    reduced,
    /** 0 the name, 1 the system */
    s: 0,
    /** how far the page has moved on past the system */
    out: 0,
    light: false,
    /** fades the points in over the real text */
    appear: 0,
    /** the open tab: 0 all layers, 1 to 4 one of them */
    focus: 0,
    /** brightness per layer: with a tab open, the others step back */
    lit: [1, 1, 1, 1],
    /** the index tree, 0 gone to 1 there */
    tree: 1,
    spin: 0,

    // per pod
    glow: new Float32Array(MAX_PODS),
    lift: new Float32Array(MAX_PODS),
    mark: new Float32Array(MAX_PODS),
    // per ring
    flash: [0, 0, 0],
    denied: [0, 0, 0],
    ringHover: [0, 0, 0],
    ringKick: [0, 0, 0],
    ringTurn: [0, 0, 0],
    // the screens: how lit each order button is, and which one the visitor last sent from
    button: [0, 0],
    sender: 1,
    screenWaves: [] as Wave[],
    // the rows
    diskWaves: [] as Wave[],
    scans: [] as number[],
    reads: [] as Wave[],

    /** the part under the pointer, and the bump that follows the pointer over screens and rows */
    hover: null as Hit | null,
    bump: { x: 0, y: 0, z: 0 },
    onScreen: 0,
    onDisk: 0,
    /** the control under the pointer, and the pod "Kill a pod" would hit */
    preview: null as Action | null,
    target: -1,

    // the name
    pointer: { x: 0, y: 0 },
    vortexOn: false,
    holding: false,
    vortex: 0,
    charge: 0,
    calmUntil: 0,
    shocks: [] as Shock[],

    trips: [] as Trip[],
    /** the dots fade while the system is not in one piece */
    flow: 0,
    flowing: false,
    /** the first order through a system that was just built, until its answer is back */
    lead: null as Trip | null,
    /** traffic runs: from the moment that order reaches the rows */
    open: false,
    /** the request the visitor opened */
    picked: null as Req | null,
    sparks: [] as Spark[],
    bolts: [] as Bolt[],

    /** Full: no room for another request on screen. */
    full: () => v.trips.length >= maxTrips,

    /** The answer to a request leaves the server, and the log has it. */
    answer(q: Trip, status = q.refused ? 503 : 0) {
      if (q.req && !q.req.status)
        q.deliver = settle(m, q.req, q.order, status || success(q.req), rnd);
    },
    /** The answer to a request is back on its screen. */
    finish(q: Trip) {
      v.answer(q);
      q.deliver?.();
      q.deliver = undefined;
      if (q !== v.lead) return;
      v.lead = null;
      v.open = true;
    },
    burst(at: Vec, count: number, bad: boolean, speed: number) {
      if (reduced) return;
      for (let i = 0; i < count; i++) {
        const a = rnd() * TAU;
        const up = rnd() * 2 - 1;
        const sp = speed * (0.3 + rnd());
        const flat = sp * Math.sqrt(1 - up * up);
        const spark = {
          x: at.x,
          y: at.y,
          z: at.z,
          vx: Math.cos(a) * flat,
          vy: up * sp,
          vz: Math.sin(a) * flat,
          life: 1,
          bad,
        };
        keep(v.sparks, spark, maxSparks);
      }
    },
    screenWave: (x: number, y: number) => keep(v.screenWaves, { x, y, at: m.now }, 4),
    diskWave: (x: number, z: number) => keep(v.diskWaves, { x, y: z, at: m.now }, 4),
    shock(x: number, y: number, power: number) {
      if (reduced) return;
      keep(v.shocks, { x, y, r: 0, from: 0, power, reach: power > 1.4 ? 14 : 6.5 }, 4);
      v.calmUntil = m.now + 0.95;
    },

    step(dt: number) {
      const near = ease(dt, 12);
      v.appear = Math.min(1, v.appear + dt / 0.4);
      for (const i of [0, 1]) v.button[i] *= Math.exp(-dt * 3.4);
      v.tree = mix(v.tree, m.indexed ? 1 : 0, ease(dt, 4));
      if (!reduced) v.spin += dt * 0.045;
      for (let i = 0; i < 4; i++)
        v.lit[i] = mix(v.lit[i], v.focus === 0 || v.focus === i + 1 ? 1 : 0.22, ease(dt, 4));

      const { hover, preview } = v;
      const screen = hover?.kind === "ui" || hover?.kind === "phone";
      if (hover) {
        const k = v.onScreen + v.onDisk < 0.05 ? 1 : near;
        v.bump.x = mix(v.bump.x, hover.x, k);
        v.bump.y = mix(v.bump.y, hover.y, k);
        v.bump.z = mix(v.bump.z, hover.z, k);
      }
      v.onScreen = mix(v.onScreen, screen ? 1 : 0, near);
      v.onDisk = mix(v.onDisk, hover?.kind === "row" ? 1 : 0, near);
      forget(v.screenWaves, m.now - 2);
      forget(v.diskWaves, m.now - 2.6);
      while (v.scans.length && v.scans[0] < m.now - 3) v.scans.shift();
      forget(v.reads, m.now - 3);

      for (let g = 0; g < 3; g++) {
        const lit = (hover?.kind === "ring" && hover.i === g) || ringOf(preview) === g;
        v.ringHover[g] = mix(v.ringHover[g], lit || preview === "spike" ? 1 : 0, ease(dt, 7));
        v.ringKick[g] *= Math.exp(-dt * 3.6);
        v.flash[g] *= Math.exp(-dt * 5);
        v.denied[g] *= Math.exp(-dt * 2.6);
        if (!reduced)
          v.ringTurn[g] += dt * (g === 1 ? -1 : 1) * (0.07 + g * 0.02) * (1 + v.ringHover[g] * 18);
      }
      for (let i = 0; i < MAX_PODS; i++) {
        const up = m.up(i);
        const over = (hover?.kind === "pod" || hover?.kind === "slot") && hover.i === i;
        const doomed = up && preview === "kill" && v.target === i;
        v.lift[i] = mix(
          v.lift[i],
          over || doomed || (up && preview === "ship") ? 1 : 0,
          ease(dt, 9),
        );
        v.mark[i] = mix(v.mark[i], doomed || (up && over) ? 1 : 0, near);
        v.glow[i] *= Math.exp(-dt * 3.2);
      }

      if (v.holding) v.charge = Math.min(1, v.charge + dt / 1.1);
      else v.charge *= Math.exp(-dt * 9);
      const vortex = v.vortexOn && (m.now > v.calmUntil || v.charge > 0.05);
      v.vortex = mix(v.vortex, vortex ? 1 : 0, ease(dt, 6));
      for (const q of v.shocks) {
        q.from = q.r;
        q.r += dt * 30;
      }
      while (v.shocks.length && v.shocks[0].from > 26) v.shocks.shift();

      for (const q of v.sparks) {
        q.life -= dt * 1.5;
        q.x += q.vx * dt;
        q.y += q.vy * dt;
        q.z += q.vz * dt;
        q.vy -= dt * 3;
      }
      while (v.sparks.length && v.sparks[0].life <= 0) v.sparks.shift();
      for (const b of v.bolts) {
        b.t += dt / 0.3;
        if (b.t < 1 || !b.land) continue;
        const land = b.land;
        b.land = null;
        land();
      }
      while (v.bolts.length && v.bolts[0].t > 1.8) v.bolts.shift();

      v.flow = mix(v.flow, v.flowing ? 1 : 0, ease(dt, 9));
      if (!v.flowing && v.flow < 0.03) for (const q of v.trips.splice(0)) v.finish(q);
      for (let i = v.trips.length - 1; i >= 0; i--) {
        const q = v.trips[i];
        // one under the pointer slows down, so it can be clicked
        q.t += hover?.trip === q ? dt * 0.15 : q === v.lead ? dt * HURRY : dt;
        while (q.events.length && q.t >= q.events[0].t) arrive(q, q.events[0]);
        if (q.t > q.end + 0.3) {
          v.finish(q);
          v.trips.splice(i, 1);
        }
      }
    },
  };

  function arrive(q: Trip, e: TripEvent) {
    q.events.shift();
    if (q === v.lead) wake(e);
    if (e.kind === "done") {
      v.finish(q);
      // the part the visitor pressed lights up with the answer
      if (q.home) v.screenWave(q.home.x, q.home.y);
    } else if (e.kind === "answer") {
      v.answer(q);
      if (q.pod >= 0) v.glow[q.pod] = 1;
    } else if (e.kind === "ring") v.flash[e.ring] = 1;
    else if (e.kind === "deny") {
      v.answer(q, REFUSALS[e.ring]);
      v.flash[e.ring] = 1;
      v.denied[e.ring] = 1;
      v.burst({ x: 0, y: Y.api + RINGS[e.ring].y, z: 0 }, small ? 8 : 16, true, 2.4);
    } else if (e.kind === "pod" && !m.up(e.pod)) {
      // replaced while the request was on its way: the gateway knows, and picks another
      const from = { at: posAt(q.path, q.t, { x: 0, y: 0, z: 0 }), t: q.t };
      const { screen, reach, home } = q;
      Object.assign(
        q,
        planTrip({ screen, deny: null, pod: m.pick(), reach, spin: v.spin, rnd, home, from }),
      );
    } else if (e.kind === "pod") {
      v.glow[e.pod] = 1;
      if (q.req) q.req.pod = m.pods[e.pod].id;
    } else if (e.kind === "hit") keep(v.reads, { x: e.x, y: e.z, at: m.now }, 7);
    else if (!v.scans.length || m.now - v.scans[v.scans.length - 1] > 0.3) keep(v.scans, m.now, 5);
  }

  /** The first order passes a layer and wakes it up; at the rows, the traffic starts. */
  function wake(e: TripEvent) {
    if (e.kind === "ring") v.ringKick[e.ring] = 0.5;
    else if (e.kind === "pod") v.glow.fill(1.4);
    else if (e.kind === "hit" || e.kind === "scan") {
      v.diskWave(0, 0);
      v.open = true;
    }
  }

  return v;
}

/** The ring a control is about. */
export function ringOf(a: Action | null): number {
  if (a === "flood") return 0;
  if (a === "viewer" || a === "editor" || a === "admin") return 1;
  return a === "bad" ? 2 : -1;
}
