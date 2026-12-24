import { Y } from "./geometry";
import { clamp, ease, mix, type Vec } from "./math";

/** Vertical field of view, and the tangent of half of it. */
export const FOV = (35 * Math.PI) / 180;
export const TAN = Math.tan(FOV / 2);
/** Camera distance while the particles spell the name. */
export const NAME_D = 20;

/** The stage in css px, and the part of it the system may use (the rest is the text panel's). */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  W: number;
  H: number;
}

/**
 * Per tab: the height to look at, the width and height that must fit, the pitch, and how much
 * farther back to stand because the near edge of a deep system looks bigger than its middle.
 */
const SHOTS = [
  { y: -0.35, w: 9.4, h: 11.6, pitch: 0.3, back: 2.3 },
  { y: Y.ui, w: 7, h: 3.7, pitch: 0.08, back: 0 },
  { y: Y.api, w: 6.7, h: 3.7, pitch: 0.42, back: 0 },
  { y: Y.pod, w: 7, h: 4.2, pitch: 0.55, back: 0 },
  { y: Y.db - 0.4, w: 9.2, h: 5.6, pitch: 0.6, back: 0 },
];

export interface Shot {
  y: number;
  d: number;
  pitch: number;
  /** shift of the picture in clip space, so the system sits beside the panel and not under it */
  ox: number;
  oy: number;
}

/** Where the camera should be for tab `focus`, `s` of the way from the name to the system. */
export function shotFor(focus: number, box: Box, s: number): Shot {
  const c = SHOTS[focus];
  const fitH = c.h / (2 * TAN * (box.h / box.H));
  const fitW = c.w / (2 * TAN * (box.W / box.H) * (box.w / box.W));
  return {
    y: mix(0, c.y, s),
    d: mix(NAME_D, Math.max(fitH, fitW) + c.back, s),
    pitch: mix(0, c.pitch, s),
    ox: mix(0, ((box.x + box.w / 2) / box.W) * 2 - 1, s),
    oy: mix(0, 1 - ((box.y + box.h / 2) / box.H) * 2, s),
  };
}

export type Camera = ReturnType<typeof createCamera>;

export function createCamera() {
  const mat = new Float32Array(16);
  // the view's axes in world space: right, up, back
  let right = [1, 0, 0];
  let up = [0, 1, 0];
  let back = [0, 0, 1];

  const cam = {
    y: 0,
    d: NAME_D,
    pitch: 0,
    ox: 0,
    oy: 0,
    yaw: 0,
    mat,
    W: 1,
    H: 1,

    /** Eases toward the shot. `rate` Infinity cuts straight to it. */
    move(to: Shot, yaw: number, dt: number, rate: number) {
      const k = rate === Number.POSITIVE_INFINITY ? 1 : ease(dt, rate);
      cam.y = mix(cam.y, to.y, k);
      cam.d = mix(cam.d, to.d, k);
      cam.pitch = mix(cam.pitch, to.pitch, k);
      cam.ox = mix(cam.ox, to.ox, k);
      cam.oy = mix(cam.oy, to.oy, k);
      cam.yaw = mix(cam.yaw, yaw, Math.max(k === 1 ? 1 : 0, ease(dt, 4)));
    },

    /** Builds the matrix for a stage of W x H css px; `tilt` is a small extra pitch. */
    update(W: number, H: number, tilt = 0) {
      cam.W = W;
      cam.H = H;
      const cy = Math.cos(cam.yaw);
      const sy = Math.sin(cam.yaw);
      const cp = Math.cos(cam.pitch + tilt);
      const sp = Math.sin(cam.pitch + tilt);
      right = [cy, 0, sy];
      up = [sp * sy, cp, -sp * cy];
      back = [-cp * sy, sp, cp * cy];
      const f = 1 / TAN;
      const fx = (f * H) / W;
      const near = 0.5;
      const far = 120;
      const a = (far + near) / (near - far);
      const b = (2 * far * near) / (near - far);
      const ty = -cam.y * cp;
      const tz = -cam.y * sp - cam.d;
      for (let k = 0; k < 3; k++) {
        mat[k * 4] = fx * right[k];
        mat[k * 4 + 1] = f * up[k];
        mat[k * 4 + 2] = a * back[k];
        mat[k * 4 + 3] = -back[k];
      }
      mat[12] = 0;
      mat[13] = f * ty;
      mat[14] = a * tz + b;
      mat[15] = -tz;
    },

    /** World point to stage px; `w` is its distance along the view. */
    project(x: number, y: number, z: number) {
      const w = mat[3] * x + mat[7] * y + mat[11] * z + mat[15];
      const nx = (mat[0] * x + mat[4] * y + mat[8] * z + mat[12]) / w + cam.ox;
      const ny = (mat[1] * x + mat[5] * y + mat[9] * z + mat[13]) / w + cam.oy;
      return { x: ((nx + 1) / 2) * cam.W, y: ((1 - ny) / 2) * cam.H, w };
    },

    /** The line of sight through a stage px, as a function of the distance along the view. */
    ray(px: number, py: number) {
      const x = ((px / cam.W) * 2 - 1 - cam.ox) * TAN * (cam.W / cam.H);
      const y = (1 - (py / cam.H) * 2 - cam.oy) * TAN;
      const at = (k: number) => right[k] * x + up[k] * y - back[k];
      const d = { x: at(0), y: at(1), z: at(2) };
      const o = { x: back[0] * cam.d, y: back[1] * cam.d + cam.y, z: back[2] * cam.d };
      const point = (t: number): Vec => ({ x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t });
      return { o, d, point };
    },
  };
  cam.update(1, 1);
  return cam;
}

/** Stage px to the plane the name stands on, for the camera's resting place in front of it. */
export const nameSpace = (W: number, H: number) => {
  const unit = (NAME_D * 2 * TAN) / H;
  return { unit, x: (px: number) => (px - W / 2) * unit, y: (py: number) => (H / 2 - py) * unit };
};

/** How much bigger points get as the camera backs off, so a far system does not turn to dust. */
export const pointScale = (d: number) => clamp(d / 16, 0.8, 1.9);
