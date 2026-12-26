import { KIND, LOOSE, type Particles, SLOTS, Y } from "./geometry";
import { clamp, mix, smooth } from "./math";
import type { Model } from "./model";
import type { Palette, Rgb } from "./palette";
import { type Build, POSE } from "./pieces";
import type { Scene } from "./scene";

export type { Particles } from "./geometry";

/** Floats per point in the vertex buffers: place, colour, alpha, size. */
export const STRIDE = 8;

/** Where one particle belongs right now, and how it should look there. */
const o = { x: 0, y: 0, z: 0, glow: 0, bad: 0, alpha: 0, size: 0 };

/** Fast falling hill around 0, for rings of light that spread out. */
const hill = (d: number) => (d * d < 6 ? Math.exp(-d * d) : 0);

function screenPoint(p: Particles, i: number, v: Scene, now: number, live: number) {
  const screen = p.group[i] - 1;
  if (screen >= 0) {
    // hovering "Place an order" lights the screen that sends next
    o.glow = v.button[screen] * 1.2 + (v.preview === "order" && screen !== v.sender ? 0.7 : 0);
    o.alpha = 0.9;
    if (v.preview === "offline") o.bad = 0.7;
  }
  if (v.onScreen > 0.01) {
    const e = Math.exp(-((o.x - v.bump.x) ** 2 + (o.y - v.bump.y) ** 2) * 2) * v.onScreen;
    o.z += live * e * 0.75;
    o.glow += e;
  }
  for (const w of v.screenWaves) {
    const age = now - w.at;
    const e = hill((Math.hypot(o.x - w.x, o.y - w.y) - age * 4.4) * 3) * Math.exp(-age * 1.2);
    o.z += live * e * 1.1;
    o.glow += e * 1.5;
  }
}

function gatePoint(p: Particles, i: number, v: Scene, live: number) {
  const g = p.group[i];
  const angle = p.polar[i * 2 + 1];
  const hover = v.ringHover[g];
  const kick = v.ringKick[g];
  const r = p.polar[i * 2] * (1 + v.flash[g] * 0.045 + live * (hover * 0.05 + kick * 0.34));
  o.x = Math.cos(angle + v.ringTurn[g]) * r;
  o.z = Math.sin(angle + v.ringTurn[g]) * r;
  o.y += live * (hover * 0.2 + kick * 0.5 * Math.sin(angle * 3));
  o.glow = v.flash[g] + hover * 0.8 + kick * 1.2;
  o.bad = v.denied[g];
  o.alpha = 0.55;
}

function podPoint(p: Particles, i: number, v: Scene, m: Model, live: number) {
  const slot = p.group[i];
  const at = SLOTS[slot];
  const pod = m.pods[slot];
  const lift = v.lift[slot];
  if (!pod.on || pod.deadUntil) {
    // an empty slot: the cube's points lie flat on the floor
    o.x = at.x + o.x * 0.9;
    o.z = at.z + o.z * 0.9;
    o.y = Y.pod - 0.46 + live * lift * 0.3 * (1 + Math.sin(p.rand[i] * 40) * 0.3);
    o.alpha = (pod.on ? 0.4 : 0.2) + lift * 0.5;
    o.glow = lift * 0.8;
    return;
  }
  if (lift > 0.01) {
    if (Math.abs(o.x) < 0.18 && Math.abs(o.y) < 0.18 && Math.abs(o.z) < 0.18) {
      const a = m.now * 4 * live;
      const x = o.x * Math.cos(a) - o.z * Math.sin(a);
      o.z = o.x * Math.sin(a) + o.z * Math.cos(a);
      o.x = x;
      o.glow = lift;
    } else {
      const grow = 1 + live * lift * 0.26;
      o.x *= grow;
      o.y *= grow;
      o.z *= grow;
    }
    o.y += live * lift * 0.34;
  }
  o.x += at.x;
  o.y += Y.pod;
  o.z += at.z;
  o.glow += v.glow[slot] * 0.8 + lift * 0.35;
  o.alpha = m.now < pod.readyAt ? 0.3 : 0.72;
  o.bad = Math.max(v.mark[slot] * 0.8, clamp((m.util - 0.85) * 1.5, 0, 0.65));
}

function rowPoint(p: Particles, i: number, v: Scene, now: number, live: number) {
  const r = p.polar[i * 2];
  const a = p.polar[i * 2 + 1] + v.spin;
  o.x = Math.cos(a) * r;
  o.z = Math.sin(a) * r;
  o.y += live * 0.05 * Math.sin(r * 2.3 - now * 1.1);
  o.alpha = 0.5 + 0.35 * p.rand[i];
  o.size = 0.034;
  if (v.onDisk > 0.01) {
    const e = Math.exp(-((o.x - v.bump.x) ** 2 + (o.z - v.bump.z) ** 2) * 1.7) * v.onDisk;
    o.y += live * e * 0.95;
    o.glow += e * 1.1;
  }
  for (const w of v.diskWaves) {
    const age = now - w.at;
    const e = hill((Math.hypot(o.x - w.x, o.z - w.y) - age * 3.8) * 2.3) * Math.exp(-age * 0.8);
    o.y += live * e * 0.75;
    o.glow += e * 1.5;
  }
  for (const at of v.scans) o.glow += 1.1 * hill((r - ((now - at) / 1.5) * 4.8) * 3.2);
  for (const w of v.reads) {
    const d = (o.x - w.x) ** 2 + (o.z - w.y) ** 2;
    if (d < 0.3) o.glow += 1.6 * Math.exp(-d * 16 - (now - w.at) * 2.6);
  }
  if (v.out > 0) {
    // the page moves on: the rows let go and pour into the stream below
    const fall = smooth(p.rand[i] * 0.45, 0.5 + p.rand[i] * 0.45, v.out);
    o.y -= fall * 9;
    o.x *= 1 - fall * 0.7;
    o.z *= 1 - fall * 0.7;
  }
}

function dustPoint(p: Particles, i: number, now: number, live: number) {
  const r = p.rand[i];
  o.y += live * ((now * 0.12 * (0.4 + r) + r * 15) % 15) - 7.5 * live;
  if (o.y > 7.5) o.y -= 15;
  o.alpha = 0.1 + 0.12 * r;
  o.size = 0.024;
}

/**
 * Moves every particle a frame and writes the vertex buffer. `skip` 2 draws every other one, for
 * slow devices. Returns how many points were written.
 */
export function stepParticles(
  p: Particles,
  v: Scene,
  m: Model,
  b: Build,
  c: Palette,
  dt: number,
  scale: number,
  out: Float32Array,
  skip: number,
): number {
  const { now } = m;
  const live = v.reduced ? 0 : 1;
  const { s, light, charge, vortex, pointer, shocks } = v;
  const layers = [c.ui, c.api, c.pod, c.db];
  const q = b.poses;
  const button: Rgb = m.offline ? c.bad : c.amber;
  const cool = Math.exp(-dt * 1.35);
  const swirlR = (v.small ? 1 : 1.5) + charge * 17;
  const swirlOut = v.small ? 0.8 : 1.2;
  let w = 0;

  for (let i = 0; i < p.n; i += skip) {
    const j = i * 3;
    const r = p.rand[i];
    const kind = p.kind[i];
    o.x = p.home[j];
    o.y = p.home[j + 1];
    o.z = p.home[j + 2];
    o.glow = 0;
    o.bad = 0;
    o.alpha = 0.8;
    o.size = 0.032;
    let color = kind === KIND.dust ? c.name : layers[kind];
    // s of this particle: each one leaves the name at its own moment
    const t = s <= 0 ? 0 : s >= 1 ? 1 : smooth(r * 0.42, 0.58 + r * 0.42, s);
    if (t > 0) {
      if (kind === KIND.ui) {
        screenPoint(p, i, v, now, live);
        if (p.group[i]) color = button;
      } else if (kind === KIND.gate) gatePoint(p, i, v, live);
      else if (kind === KIND.pod) podPoint(p, i, v, m, live);
      else if (kind === KIND.row) rowPoint(p, i, v, now, live);
      else dustPoint(p, i, now, live);
    }
    // a piece moves as one rigid body, so its shift is added after the springs
    let ay = 0;
    let az = 0;
    let seen = 1;
    const g = p.piece[i] * POSE;
    if (t > 0 && p.piece[i] !== LOOSE) {
      const y = o.y - q[g + 1];
      const z = o.z - q[g + 2];
      ay = (q[g + 3] * y + q[g + 4] * z + q[g + 5] - y) * t;
      az = (q[g + 3] * z - q[g + 4] * y - z) * t;
      seen = mix(1, q[g + 6], t);
      o.glow += q[g + 7];
    }

    let caught = 0;
    if (t < 1) {
      let nx = p.name[j];
      let ny = p.name[j + 1];
      let nz = p.name[j + 2];
      if (vortex > 0.01) {
        const d = Math.hypot(nx - pointer.x, ny - pointer.y);
        if (d < swirlR) {
          caught = smooth(swirlR, swirlR * 0.4, d) * vortex;
          const a = now * (4.2 - 2.4 * r) + r * 83;
          const orbit = (0.22 + swirlOut * Math.sqrt((r * 7.3) % 1)) * (1 + charge * 0.55);
          const ox = Math.cos(a) * orbit;
          const oy = Math.sin(a) * orbit;
          nx = mix(nx, pointer.x + ox, caught);
          ny = mix(ny, pointer.y + oy * 0.5 + ox * 0.22, caught);
          nz = mix(nz, oy * 0.9, caught);
        }
      }
      const mid = 4 * t * (1 - t);
      o.x = mix(nx, o.x, t) + mid * Math.sin(r * 61 + p.name[j + 1] * 0.7) * 1.5;
      o.y = mix(ny, o.y, t) - mid * 0.9;
      o.z = mix(nz, o.z, t) + mid * Math.cos(r * 47) * 2.2;
      o.alpha = mix(0.72, o.alpha, t);
      o.size = mix(0.03, o.size, t);
    }

    if (!live || !v.appear) {
      p.pos[j] = o.x;
      p.pos[j + 1] = o.y;
      p.pos[j + 2] = o.z;
    } else {
      const hot = p.heat[i];
      const pull = (38 + 44 * r) * dt * (1 - 0.94 * hot);
      const damp = 1 / (1 + dt * (13 - 10.6 * hot));
      let vx = (p.vel[j] + (o.x - p.pos[j]) * pull) * damp;
      let vy = (p.vel[j + 1] + (o.y - p.pos[j + 1]) * pull) * damp;
      let vz = (p.vel[j + 2] + (o.z - p.pos[j + 2]) * pull) * damp;
      p.heat[i] = hot * cool;
      if (t < 0.5)
        for (const w of shocks) {
          const ex = p.pos[j] - w.x;
          const ey = p.pos[j + 1] - w.y;
          const d = Math.hypot(ex, ey) + 0.001;
          if (d < w.from || d >= w.r) continue;
          const push = w.power * Math.exp(-d / w.reach) * (0.25 + 1.05 * ((r * 5.7) % 1));
          vx += ((ex - ey * 0.45) / d) * push;
          vy += ((ey + ex * 0.45) / d) * push;
          vz += (((r * 11.3) % 1) - 0.25) * push * 1.3;
          p.heat[i] = Math.max(p.heat[i], Math.min(1, push * 1.7));
        }
      p.vel[j] = vx;
      p.vel[j + 1] = vy;
      p.vel[j + 2] = vz;
      p.pos[j] += vx * dt * 7;
      p.pos[j + 1] += vy * dt * 7;
      p.pos[j + 2] += vz * dt * 7;
    }

    // in the name some points are always amber, and so are swirling and flying ones
    const amber = Math.max(
      r < 0.16 && t < 1 ? 1 - t : 0,
      caught * (0.35 + 0.6 * ((r * 3.1) % 1)),
      p.heat[i] * 0.9,
    );
    const glow = Math.min(o.glow, 1.7);
    const white = light ? 0 : Math.min(0.6, glow * 0.45);
    const bad = Math.min(1, o.bad * t);
    const shade = mix(1, kind === KIND.dust ? 0.7 : v.lit[kind], t);
    out[w] = p.pos[j];
    out[w + 1] = p.pos[j + 1] + ay;
    out[w + 2] = p.pos[j + 2] + az;
    for (let k = 0; k < 3; k++) {
      const base = mix(mix(c.name[k], color[k], t), c.amber[k], amber);
      out[w + 3 + k] = mix(mix(base, 1, white), c.bad[k], bad);
    }
    out[w + 6] = Math.min(1, (o.alpha + glow * 0.55) * shade) * seen * v.appear;
    out[w + 7] = o.size * scale * (1 + glow * 0.6) * (0.75 + 0.5 * r);
    w += STRIDE;
  }
  return w / STRIDE;
}

/** Blows a pod's cube apart; the points drift, then settle back. */
export function scatterPod(p: Particles, slot: number, rnd: () => number) {
  for (let i = 0; i < p.n; i++) {
    if (p.kind[i] !== KIND.pod || p.group[i] !== slot) continue;
    const a = rnd() * Math.PI * 2;
    const speed = 0.5 + rnd() * 1.7;
    p.vel[i * 3] += Math.cos(a) * speed;
    p.vel[i * 3 + 1] += 0.3 + rnd() * 1.3;
    p.vel[i * 3 + 2] += Math.sin(a) * speed;
    p.heat[i] = 1;
  }
}

/** Tosses a pod's points up: it was just added, or replaced by a new version. */
export function tossPod(
  p: Particles,
  slot: number,
  least: number,
  extra: number,
  rnd: () => number,
) {
  for (let i = 0; i < p.n; i++)
    if (p.kind[i] === KIND.pod && p.group[i] === slot) p.vel[i * 3 + 1] += least + rnd() * extra;
}
