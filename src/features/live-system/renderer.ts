import { type Camera, TAN } from "./camera";
import { LINE } from "./extras";
import { STRIDE } from "./particles";

const POINT_VERT = `
attribute vec3 p;
attribute vec3 c;
attribute float a;
attribute float s;
uniform mat4 m;
uniform vec2 o;
uniform float k;
varying vec4 v;
varying float halo;
void main() {
  vec4 q = m * vec4(p, 1.0);
  q.xy += o * q.w;
  gl_Position = q;
  float size = s * k / q.w;
  // a point under 1.4 px gets dimmer instead of smaller, so it does not flicker
  gl_PointSize = clamp(size, 1.4, 420.0);
  halo = step(1.0, s);
  v = vec4(c, a * min(1.0, size / 1.4));
}`;
const POINT_FRAG = `
precision mediump float;
uniform float edge;
varying vec4 v;
varying float halo;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float g = mix(smoothstep(1.0, 0.35, d), pow(1.0 - d, 2.2), halo);
  gl_FragColor = vec4(v.rgb, v.a * g * smoothstep(0.0, edge, gl_FragCoord.y));
}`;
const LINE_VERT = `
attribute vec3 p;
attribute vec4 c;
uniform mat4 m;
uniform vec2 o;
varying vec4 v;
void main() {
  vec4 q = m * vec4(p, 1.0);
  q.xy += o * q.w;
  gl_Position = q;
  v = c;
}`;
const LINE_FRAG = `
precision mediump float;
uniform float edge;
varying vec4 v;
void main() { gl_FragColor = vec4(v.rgb, v.a * smoothstep(0.0, edge, gl_FragCoord.y)); }`;

/** Points or lines written this frame: `n` of them at the start of `data`. */
export interface Batch {
  data: Float32Array;
  n: number;
}
type Attribute = [name: string, size: number, offset: number];

/** Draws points and lines with plain WebGL. Null when the browser has no WebGL. */
export function createRenderer(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("webgl", {
    antialias: false,
    alpha: true,
    premultipliedAlpha: false,
    powerPreference: "high-performance",
  });
  if (!context) return null;
  const gl = context;

  function pass(vert: string, frag: string, attributes: Attribute[], stride: number) {
    const program = gl.createProgram();
    for (const [type, code] of [
      [gl.VERTEX_SHADER, vert],
      [gl.FRAGMENT_SHADER, frag],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const u = { m: uniform("m"), o: uniform("o"), k: uniform("k"), edge: uniform("edge") };
    const slots = attributes.map(([name]) => gl.getAttribLocation(program, name));
    const buffers = new Map<Float32Array, WebGLBuffer>();
    return {
      draw({ data, n }: Batch, mode: number, vertices: number, cam: Camera, edge: number) {
        if (!n) return;
        let buffer = buffers.get(data);
        // biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook
        gl.useProgram(program);
        if (buffer) gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        else {
          buffer = gl.createBuffer();
          buffers.set(data, buffer);
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
        }
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, (n * vertices * stride) / 4));
        for (const [i, [, size, offset]] of attributes.entries()) {
          gl.enableVertexAttribArray(slots[i]);
          gl.vertexAttribPointer(slots[i], size, gl.FLOAT, false, stride, offset * 4);
        }
        gl.uniformMatrix4fv(u.m, false, cam.mat);
        gl.uniform2f(u.o, cam.ox, cam.oy);
        if (u.k) gl.uniform1f(u.k, canvas.height / (2 * TAN));
        // never 0: smoothstep needs two different edges
        gl.uniform1f(u.edge, Math.max(0.01, edge * canvas.height));
        gl.drawArrays(mode, 0, n * vertices);
      },
      free() {
        for (const buffer of buffers.values()) gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
      },
    };
  }

  const build = () => ({
    points: pass(
      POINT_VERT,
      POINT_FRAG,
      [
        ["p", 3, 0],
        ["c", 3, 3],
        ["a", 1, 6],
        ["s", 1, 7],
      ],
      STRIDE * 4,
    ),
    lines: pass(
      LINE_VERT,
      LINE_FRAG,
      [
        ["p", 3, 0],
        ["c", 4, 3],
      ],
      (LINE / 2) * 4,
    ),
  });
  let passes = build();
  if (!passes.points || !passes.lines) return null;

  // the browser may take the GPU away (sleep, too many tabs) and give it back later
  let lost = gl.isContextLost();
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
  };
  const onRestored = () => {
    passes = build();
    lost = false;
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);

  return {
    resize(w: number, h: number, ratio: number) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    },
    /** `edge` is the share of the canvas, from its lower side, over which the picture fades out. */
    draw(cam: Camera, points: Batch[], lines: Batch, light: boolean, edge: number) {
      if (lost) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(
        gl.SRC_ALPHA,
        light ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE,
        gl.ONE,
        gl.ONE_MINUS_SRC_ALPHA,
      );
      passes.lines?.draw(lines, gl.LINES, 2, cam, edge);
      for (const batch of points) passes.points?.draw(batch, gl.POINTS, 1, cam, edge);
    },
    destroy() {
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      passes.points?.free();
      passes.lines?.free();
    },
  };
}
