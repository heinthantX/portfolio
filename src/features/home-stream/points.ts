import * as THREE from "three";
import { NOISE, POINT_FRAG, type Pointer } from "@/features/signal-scene/scene";
import { mulberry32 } from "@/lib/random";
import {
  FLOOR,
  flowAttributes,
  LINES,
  MARGIN,
  maskHeight,
  ROWS,
  type TextMask,
  type WaveState,
} from "./waveDriver";

/** The cursor's lens (px): radius, outward push at the centre, added alpha, size gain. */
export const LENS = { r: 130, push: 46, glow: 0.85, grow: 0.7 };
/** On the light theme dots are ink, and ink piles up to black: the stream is fainter there, and the
 * lens warms its ring instead of darkening it. */
export const INK = { alpha: 0.6, glow: 0.12, grow: 0.3, warm: 0.6 };
/** How strong the points that stay on text are drawn, so the text is easy to read. */
const ON_TEXT = 0.5;
/** How far below its start the stream still has the colour of the system it comes from, in px. */
const TINTED = 900;

/** Every point streams down its channel; where the channel runs comes from the spine table. */
const VERT = /* glsl */ `
uniform float uTime, uAlpha, uDpr, uBand, uPointer, uDark, uScroll, uTextH, uStart;
uniform sampler2D uSpine, uMask;
uniform vec4 uOff, uSw0, uSw1;
uniform vec2 uPx, uView, uMouse; // canvas in css px, view in world units, pointer in css px
uniform vec3 uText, uSignal, uTint;
attribute vec4 aSite; // channel, lateral u, phase, speed class + random fraction
attribute float aRand;
varying vec3 vColor;
varying float vA;
const float ROWS = ${ROWS.toFixed(1)}, LINES = ${LINES.toFixed(1)};
${NOISE}
vec4 spine(float row, float line){
  float j = clamp(floor(row), 0.0, ROWS - 2.0);
  float v = (line + 0.5) / LINES;
  vec4 a = texture2D(uSpine, vec2((j + 0.5) / ROWS, v));
  vec4 b = texture2D(uSpine, vec2((j + 1.5) / ROWS, v));
  return mix(a, b, clamp(row - j, 0.0, 1.0));
}
vec2 swirl(vec2 p, vec4 s, float ms){
  vec2 d = p - s.xy;
  float r = length(d);
  if (s.z <= 0.0 || r >= s.z) return p;
  float q = 1.0 - r / s.z;
  float a = ms * s.w * q * q;
  float c = cos(a), sn = sin(a);
  return s.xy + vec2(d.x * c - d.y * sn, d.x * sn + d.y * c);
}
void main(){
  float cls = floor(aSite.w);
  float r = fract(aSite.w);
  float r2 = fract(aRand * 53.1);
  float off = cls < 0.5 ? uOff.x : cls < 1.5 ? uOff.y : cls < 2.5 ? uOff.z : uOff.w;
  float yb = mod(aSite.z * uBand + off, uBand);
  float row = yb / uBand * (ROWS - 1.0);
  vec4 ch = spine(row, aSite.x);
  vec4 gb = spine(row, LINES - 1.0);
  float wid = ch.y;
  float x = uPx.x * 0.5 + ch.x + aSite.y * wid
    + snoise(vec3(uTime * 0.5, r * 91.0, aSite.x)) * min(4.0, wid * 0.25);
  vec2 q = swirl(vec2(x, yb - ${MARGIN.toFixed(1)}), uSw0, gb.z);
  q = swirl(q, uSw1, gb.w);
  // weak channels lose points instead of fading; text thins what crosses it, with a floor
  float th = smoothstep(r * 0.85 - 0.06, r * 0.85 + 0.06, ch.z);
  float y = q.y + uScroll;
  float cover = texture2D(uMask, vec2(q.x / uPx.x, y / uTextH)).r;
  float dens = 1.0 - ${(1 - FLOOR).toFixed(2)} * cover;
  float tv = smoothstep(r2 * 0.85 - 0.075, r2 * 0.85 + 0.075, dens);
  float fz = 1.0 - smoothstep(1.15, 2.65, abs(aSite.y));
  float a = (1.0 - gb.x + gb.x * fz * fz) * ch.w * (0.55 + 0.45 * r2) * th * tv * uAlpha
    * mix(${INK.alpha.toFixed(2)}, 1.0, uDark) * (1.0 - ${(1 - ON_TEXT).toFixed(2)} * cover);
  float size = max(gb.y * (0.75 + 0.5 * r) * uDpr, 1.0);
  // the cursor's lens: points near it are pushed out into a ring and light up
  vec2 dm = q - uMouse;
  float dl = length(dm) + 1e-3;
  float lf = max(0.0, 1.0 - dl / ${LENS.r.toFixed(1)}) * uPointer;
  q += dm / dl * lf * lf * ${LENS.push.toFixed(1)};
  vA = min(1.0, a + step(0.005, a) * lf * mix(${INK.glow.toFixed(2)}, ${LENS.glow.toFixed(2)}, uDark) * uAlpha);
  vec3 body = mix(uTint, uText, smoothstep(0.0, ${TINTED.toFixed(1)}, y - uStart));
  vColor = mix(body, uSignal, max(step(fract(aRand * 91.7), 0.07), lf * ${INK.warm.toFixed(2)} * (1.0 - uDark)));
  vec2 at = vec2(q.x / uPx.x - 0.5, 0.5 - q.y / uPx.y) * uView;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 0.0, 1.0);
  gl_PointSize = size * (1.0 + lf * mix(${INK.grow.toFixed(2)}, ${LENS.grow.toFixed(2)}, uDark));
}`;

/** What changes every frame, for the points and the packets alike. */
export interface StreamFrame {
  time: number;
  dpr: number;
  /** canvas in css px */
  size: { width: number; height: number };
  /** the same in world units */
  view: { w: number; h: number };
  pointer: Pointer;
  colors: { ink: THREE.Color; signal: THREE.Color; dark: number };
  /** colour of the system the stream starts under */
  tint: THREE.Color;
}

/** The text mask as a texture, blended between its cells. */
function maskTexture({ data, cols, rows }: TextMask) {
  const texture = new THREE.DataTexture(data, cols, rows, THREE.RedFormat);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** The stream's points: placed entirely by the vertex shader from the wave's spine table. */
export function createStreamPoints(count: number, wave: WaveState) {
  const spine = new THREE.DataTexture(wave.table, ROWS, LINES, THREE.RGBAFormat, THREE.FloatType);
  let mask = wave.mask;
  const rnd = mulberry32(12345);
  const site = new THREE.BufferAttribute(flowAttributes(count), 4);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", site); // three counts the points by it; the shader does not use it
  geometry.setAttribute("aSite", site);
  geometry.setAttribute(
    "aRand",
    new THREE.BufferAttribute(Float32Array.from({ length: count }, rnd), 1),
  );
  const uniforms = {
    uTime: { value: 0 },
    // fewer points are drawn stronger
    uAlpha: { value: Math.min(1, Math.max(0.45, 7000 / count)) },
    uDpr: { value: 1 },
    uBand: { value: 1 },
    uPointer: { value: 0 },
    uDark: { value: 1 },
    uSpine: { value: spine },
    uMask: { value: maskTexture(mask) },
    uScroll: { value: 0 },
    uTextH: { value: 1 },
    uStart: { value: 0 },
    uTint: { value: new THREE.Color() },
    uOff: { value: new THREE.Vector4() },
    uSw0: { value: new THREE.Vector4() },
    uSw1: { value: new THREE.Vector4() },
    uPx: { value: new THREE.Vector2(1, 1) },
    uView: { value: new THREE.Vector2(1, 1) },
    uMouse: { value: new THREE.Vector2() },
    uText: { value: new THREE.Color() },
    uSignal: { value: new THREE.Color() },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: POINT_FRAG,
    transparent: true,
    depthWrite: false,
    uniforms,
  });
  return {
    geometry,
    material,
    update({ time, dpr, size, view, pointer, colors, tint }: StreamFrame) {
      spine.needsUpdate = true;
      if (mask !== wave.mask) {
        mask = wave.mask;
        uniforms.uMask.value.dispose();
        uniforms.uMask.value = maskTexture(mask);
      }
      uniforms.uScroll.value = wave.lastScroll;
      uniforms.uTextH.value = maskHeight(mask);
      uniforms.uStart.value = wave.layout?.yStart ?? 0;
      uniforms.uTint.value.copy(tint);
      uniforms.uTime.value = time;
      uniforms.uDpr.value = dpr;
      uniforms.uBand.value = wave.band;
      uniforms.uOff.value.fromArray(wave.off);
      uniforms.uSw0.value.fromArray(wave.swirl, 0);
      uniforms.uSw1.value.fromArray(wave.swirl, 4);
      uniforms.uPx.value.set(size.width, size.height);
      uniforms.uView.value.set(view.w, view.h);
      uniforms.uMouse.value.set(pointer.x, pointer.y);
      uniforms.uPointer.value = pointer.k;
      uniforms.uText.value.copy(colors.ink);
      uniforms.uSignal.value.copy(colors.signal);
      uniforms.uDark.value = colors.dark;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      spine.dispose();
      uniforms.uMask.value.dispose();
    },
  };
}
