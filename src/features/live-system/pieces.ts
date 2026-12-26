import { clamp, smooth } from "./math";
import type { Scene } from "./scene";

/**
 * The system as a kit of parts. Every particle belongs to one rigid piece (a side of a window, an
 * arc of a ring, a pillar of a pod, a plate of the disk). A piece comes down into its seat, and
 * lifts off again; the clocks here move it between the two. The database is built first and the
 * screens last, as on the building sites of the work page.
 */
export interface Piece {
  /** 0 screens, 1 gateway, 2 pods, 3 rows */
  layer: number;
  /** its turn within the layer, 0 first to 1 last */
  order: number;
  /** middle of the piece; for arcs and plates, x is the radius and z the angle */
  x: number;
  y: number;
  z: number;
  /** ring or pod slot */
  group: number;
}

/** Floats per pose: middle of the seat, cos and sin of the tilt, height over it, alpha, glow, seated. */
export const POSE = 9;

const ROWS = 3;
/** Seconds until each layer starts, screens first. */
const WAIT = [1.35, 0.95, 0.5, 0];
/** Seconds between the first and the last piece of a layer, and the time one piece moves. */
const SPREAD = 0.75;
const MOVE = 0.5;
const LENGTH = SPREAD + MOVE;
/** Taking apart is faster: a page switch waits for it (0.45 s). */
const BACK = 2.8;
/** The light a piece gives off as it locks, seconds. */
const TAIL = 0.6;
/** How high over its seat a piece starts. */
const HIGH = 2.1;
const HIGH_ROWS = 1.5;

/** Fast out, a hair past the seat, and back into it. */
const lock = (u: number) => {
  const q = u - 1;
  return 1 + 1.6 * q * q * q + 0.6 * q * q;
};

export function createBuild(pieces: Piece[]) {
  const b = {
    pieces,
    poses: new Float32Array(pieces.length * POSE),
    /** seconds each layer has been building */
    t: [0, 0, 0, 0],
    wait: [0, 0, 0, 0],
    rising: [false, false, false, false],
    /** 0 apart to 1 seated, per layer */
    joined: [0, 0, 0, 0],

    /** Every layer that should stand does: all of them, or the one whose tab is open. */
    done: (focus: number) => b.joined.every((j, l) => j >= 1 || (focus > 0 && focus !== l + 1)),
    gone: () => b.t.every((t) => t <= 0),
    /** Jumps to the end, for reduced motion. */
    settle: () => b.t.fill(LENGTH + TAIL),

    /** Moves the clocks. `up` is whether the system should stand; with a tab open only its layer does. */
    step(dt: number, up: boolean, focus: number) {
      const none = b.gone();
      for (let l = 0; l < 4; l++) {
        const want = up && (focus === 0 || focus === l + 1);
        // from nothing the layers take turns; one that comes back later starts at once
        if (want && !b.rising[l]) b.wait[l] = none && !focus ? WAIT[l] : 0;
        b.rising[l] = want;
        if (!want) b.t[l] = Math.max(0, Math.min(LENGTH, b.t[l]) - dt * BACK);
        else if (b.wait[l] > 0) b.wait[l] -= dt;
        else b.t[l] = Math.min(LENGTH + TAIL, b.t[l] + dt);
      }
    },

    /** Works out where every piece is this frame. */
    pose(v: Scene) {
      // the page moves on: the layers lift off, while the rows pour into the stream (particles.ts)
      const hold = 1 - smooth(0.04, 0.6, v.out);
      const at = b.t.map((t, l) => (l === ROWS ? t : t * hold));
      for (let l = 0; l < 4; l++) b.joined[l] = clamp(at[l] / LENGTH, 0, 1);
      for (const [i, p] of pieces.entries()) {
        const t = at[p.layer] - p.order * SPREAD;
        const u = clamp(t / MOVE, 0, 1);
        const off = 1 - lock(u);
        const tilt = p.layer === ROWS ? 0 : off * 0.5 * (p.order - 0.5);
        const round = p.layer === 1 || p.layer === ROWS;
        const angle = round ? p.z + (p.layer === 1 ? v.ringTurn[p.group] : v.spin) : 0;
        const shine = b.rising[p.layer] && t > MOVE ? Math.exp(-(t - MOVE) * 9) : 0;
        b.poses.set(
          [
            round ? Math.cos(angle) * p.x : p.x,
            p.y,
            round ? Math.sin(angle) * p.x : p.z,
            Math.cos(tilt),
            Math.sin(tilt),
            off * (p.layer === ROWS ? HIGH_ROWS : HIGH),
            smooth(0, 0.35, u),
            shine * 0.9,
            u,
          ],
          i * POSE,
        );
      }
    },
  };
  return b;
}
export type Build = ReturnType<typeof createBuild>;
