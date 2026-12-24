"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mulberry32 } from "@/lib/random";
import {
  CAM_Z,
  NOISE,
  POINT_FRAG,
  pointScale,
  setBlending,
  usePointer,
  useSceneColors,
  viewAt,
} from "./scene";
import { neuralNet } from "./shapes";

/** Seconds for the points to gather on first sight. */
const INTRO_S = 2.8;
/** One loop: the shape rests, then scatters and forms again between these two seconds. */
const LOOP_S = 9;
const SCATTER = [5.5, 8.5] as const;

/** Depth (0..1) that a network path's current has reached, given the path's phase. */
const PULSE = /* glsl */ `
float pulseHead(float phase){ return fract(uTime * 0.28 + phase) * 1.4 - 0.2; }`;

/** Per point progress through the scatter: a stagger makes it ripple instead of moving as one. */
const STAGGER = /* glsl */ `
float stagger(float r){ return clamp(uT * 1.75 - r * 0.75, 0.0, 1.0); }
vec3 shimmer(vec3 p, float r){
  vec3 q = p * 0.65 + vec3(0.0, 0.0, uTime * 0.18);
  p += vec3(snoise(q), snoise(q + 31.4), snoise(q + 57.2)) * 0.014;
  return p + sin(uTime * 1.3 + r * 40.0 + vec3(0.0, 2.1, 4.2)) * 0.006;
}`;

/**
 * Between two rests the points leave the shape along currents drawn from low-frequency noise, so
 * neighbours share one, and are squeezed sideways into wandering filaments: a river of ribbons
 * rather than a cloud. Zero at both ends, so the shape lands exactly.
 */
const FLIGHT = /* glsl */ `
const float CAM_Z = ${CAM_Z.toFixed(1)};
float flight(float st){ return smoothstep(0.02, 0.35, st) * smoothstep(0.98, 0.65, st); }
vec3 current(vec3 p, float st){
  vec3 c = vec3(p.x * 0.55, p.y * 0.35 + p.z * 0.25, p.z * 0.2);
  vec3 n = c + vec3(st * 1.3, -st * 0.9, uTime * 0.06 + st * 0.8);
  vec3 cur = vec3(snoise(n), snoise(n + vec3(17.1, 3.7, 0.0)), snoise(n + vec3(41.3, 9.2, 0.0)));
  vec3 m = c * 2.7 + vec3(0.0, 0.0, uTime * 0.22 + st * 0.6);
  return (cur * vec3(1.0, 0.7, 0.5) + vec3(snoise(m + 7.7), snoise(m + 23.9), 0.0) * 0.17) * 1.05;
}
// u -> u - k*sin(2πu)/2π is monotonic for k < 1, so points bunch without ever crossing; applied
// twice for tighter strands
float lanes(float x, float along, float k){
  const float F = 1.4, TAU = 6.2831853;
  float u0 = x * F + 0.9 * snoise(vec3(x * 0.45, along * 0.5, uTime * 0.05));
  float u = u0 - k * sin(TAU * u0) / TAU;
  u -= k * sin(TAU * u) / TAU;
  return (u - u0) / F;
}`;

const VERT = /* glsl */ `
uniform float uT, uTime, uSize, uScale, uPointer, uDark, uAlpha, uIntro;
uniform vec3 uMouse, uText, uSignal, uMuted;
attribute float aRand;
attribute vec3 aNode; // a neuron 0|1, its depth, its pulse phase
varying vec3 vColor;
varying float vA;
${NOISE}
${PULSE}
${STAGGER}
${FLIGHT}
void main(){
  float st = stagger(aRand);
  vec3 p = shimmer(position, aRand);
  // neurons glow at rest and flash as the current reaches them; stray points crackle like static
  float node = aNode.x * smoothstep(0.6, 1.0, abs(2.0 * st - 1.0));
  float hd = pulseHead(aNode.z) - aNode.y;
  float flash = node * exp(-hd * hd * 500.0);
  float crackle = (1.0 - sin(st * 3.14159265))
    * step(0.996, fract(aRand * 977.0 + floor(uTime * 3.0 + aRand * 5.0) * 0.618));
  float lit = max(max(node * 0.35, flash), crackle);
  // intro: points gather inward from a loose cloud, each with its own lag (a swarm, not a fade)
  float ie = 1.0 - pow(1.0 - clamp(uIntro * 1.4 - aRand * 0.4, 0.0, 1.0), 3.0);
  if (uIntro < 1.0) {
    vec3 cloud = p * 1.8 + vec3(snoise(p + 11.0), snoise(p + 23.0), snoise(p + 37.0)) * 0.8;
    p = mix(cloud, p, ie);
  }
  vec3 w = p * uScale;
  float env = flight(st);
  float packet = step(fract(aRand * 613.7), 0.035); // a few points carry the signal colour
  if (env > 0.0) {
    w += current(position, st) * env;
    // later starters trail further back, packets lead
    w.y += (aRand - 0.5) * env * 0.62 * (1.0 - packet * 1.4);
    // on the camera plane, so points at different depths line up into the same strand
    float z = CAM_Z / (CAM_Z - w.z);
    w.x += lanes(w.x * z, -w.y * z, 0.92 * env) / z;
  }
  float glow = packet * env;
  // the cursor pushes points outward; in flight they part wider and swirl round it
  vec3 d = w - uMouse; d.z *= 0.5;
  float push = smoothstep(0.95 * (1.0 + 0.3 * env), 0.0, length(d)) * uPointer;
  vec3 dn = normalize(d + 1e-4);
  w += dn * push * 0.5 * uScale * (1.0 + 0.6 * env);
  w += vec3(-dn.y, dn.x, 0.0) * push * env * 0.45 * uScale;

  float depth = CAM_Z - w.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  gl_PointSize = max(uSize * uScale * (0.55 + aRand * 0.9) * (1.0 + node * 0.7 + flash * 1.4)
    * (1.0 + glow * 0.6) / depth, 1.4);
  float sig = step(fract(aRand * 91.7), 0.3);
  float far = smoothstep(5.0, 9.2, depth);
  vColor = mix(mix(mix(uText, uSignal, sig), uMuted, far * 0.5), uSignal, max(lit, glow));
  vA = uAlpha * (0.55 + 0.45 * fract(aRand * 53.1)) * mix(1.0, mix(1.0, 0.45, far), uDark)
     * (1.0 + sig * 0.25 * uDark) * ie * (1.0 + lit * 1.4) * (1.0 + glow * 0.6);
}`;

/** The shape's network links: they ride the same shimmer as its points. Current runs along them
 * by depth, and a link arcs like lightning while the current crosses it. */
const LINE_VERT = /* glsl */ `
uniform float uT, uTime, uScale, uPointer, uIntro;
uniform vec3 uMouse;
attribute float aRand;   // the end point's own random, for the same shimmer
attribute vec2 aEnds;    // the randoms of the link's two ends, for the stagger
attribute float aDepth;
attribute float aPhase;
attribute float aSub;    // 0..1 along the link
attribute vec3 aJit;     // direction this vertex jumps in when the link arcs
varying float vDepth, vPhase, vA;
${NOISE}
${PULSE}
${STAGGER}
void main(){
  vec3 p = shimmer(position, aRand);
  float hd = pulseHead(aPhase) - aDepth;
  float arc = exp(-hd * hd * 400.0) * sin(aSub * 3.14159265);
  p += aJit * snoise(vec3(aJit.xy * 7.0, floor(uTime * 16.0))) * arc * 0.08;
  vec3 w = p * uScale;
  vec3 d = w - uMouse; d.z *= 0.5;
  w += normalize(d + 1e-4) * smoothstep(0.95, 0.0, length(d)) * uPointer * 0.5 * uScale;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  // links show only while both ends are home
  float gone = stagger(min(aEnds.x, aEnds.y)), back = stagger(max(aEnds.x, aEnds.y));
  vA = max(1.0 - smoothstep(0.0, 0.1, gone), smoothstep(0.85, 1.0, back))
     * smoothstep(0.7, 1.0, uIntro);
  vDepth = aDepth;
  vPhase = aPhase;
}`;

const LINE_FRAG = /* glsl */ `
uniform float uTime, uDark, uAlpha;
uniform vec3 uText, uSignal;
varying float vDepth, vPhase, vA;
${PULSE}
void main(){
  float d = pulseHead(vPhase) - vDepth; // > 0: the current has already passed here
  float glow = exp(-d * d * 900.0) + step(0.0, d) * exp(-d * 9.0) * 0.35;
  float flicker = 0.8 + 0.2 * sin(uTime * 37.0 + vPhase * 91.0);
  float a = vA * uAlpha * (0.09 * mix(1.0, 0.7, uDark) + glow * flicker * 0.95);
  if (a < 0.005) discard;
  gl_FragColor = vec4(mix(uText, uSignal, min(1.0, 0.35 + glow)), a);
}`;

/** Links split into short pieces so they can arc; per-vertex depth, phase and jump direction. */
const PIECES = 5;
function linkGeometry(shape: Float32Array, rnd: Float32Array, net: ReturnType<typeof neuralNet>) {
  const { pairs, phase, node } = net;
  const links = pairs.length / 2;
  const verts = links * PIECES * 2;
  const pos = new Float32Array(verts * 3);
  const jit = new Float32Array(verts * 3);
  const own = new Float32Array(verts);
  const ends = new Float32Array(verts * 2);
  const depth = new Float32Array(verts);
  const ph = new Float32Array(verts);
  const sub = new Float32Array(verts);
  const r = mulberry32(99);
  let v = 0;
  for (let l = 0; l < links; l++) {
    const a = pairs[l * 2];
    const b = pairs[l * 2 + 1];
    // one jump direction per joint, shared by the two pieces that meet there
    const joints = Array.from({ length: PIECES + 1 }, () => [r() * 2 - 1, r() * 2 - 1, r() - 0.5]);
    for (let k = 0; k < PIECES; k++) {
      for (const j of [k, k + 1]) {
        const f = j / PIECES;
        for (let c = 0; c < 3; c++) {
          pos[v * 3 + c] = shape[a * 3 + c] + (shape[b * 3 + c] - shape[a * 3 + c]) * f;
          jit[v * 3 + c] = joints[j][c];
        }
        own[v] = f < 0.5 ? rnd[a] : rnd[b];
        ends.set([rnd[a], rnd[b]], v * 2);
        depth[v] = node[a * 3 + 1] + (node[b * 3 + 1] - node[a * 3 + 1]) * f;
        ph[v] = phase[l];
        sub[v] = f;
        v++;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aJit", new THREE.BufferAttribute(jit, 3));
  g.setAttribute("aRand", new THREE.BufferAttribute(own, 1));
  g.setAttribute("aEnds", new THREE.BufferAttribute(ends, 2));
  g.setAttribute("aDepth", new THREE.BufferAttribute(depth, 1));
  g.setAttribute("aPhase", new THREE.BufferAttribute(ph, 1));
  g.setAttribute("aSub", new THREE.BufferAttribute(sub, 1));
  return g;
}

function build(shape: Float32Array) {
  const count = shape.length / 3;
  const r = mulberry32(12345);
  const rnd = Float32Array.from({ length: count }, r);
  const net = neuralNet(shape);
  const uniforms = {
    uT: { value: 0 },
    uTime: { value: 0 },
    uIntro: { value: 0 },
    uSize: { value: 1 },
    uScale: { value: 1 },
    uPointer: { value: 0 },
    uMouse: { value: new THREE.Vector3(99, 99, 0) },
    uDark: { value: 1 },
    uAlpha: { value: 0.6 },
    uText: { value: new THREE.Color() },
    uSignal: { value: new THREE.Color() },
    uMuted: { value: new THREE.Color() },
  };
  const points = new THREE.BufferGeometry();
  points.setAttribute("position", new THREE.BufferAttribute(shape, 3));
  points.setAttribute("aRand", new THREE.BufferAttribute(rnd, 1));
  points.setAttribute("aNode", new THREE.BufferAttribute(net.node, 3));
  const shared = { transparent: true, depthWrite: false, uniforms };
  return {
    uniforms,
    points,
    links: linkGeometry(shape, rnd, net),
    dots: new THREE.ShaderMaterial({
      ...shared,
      vertexShader: VERT,
      fragmentShader: POINT_FRAG,
    }),
    lines: new THREE.ShaderMaterial({
      ...shared,
      vertexShader: LINE_VERT,
      fragmentShader: LINE_FRAG,
    }),
  };
}

interface Props {
  /** the resting shape: n * 3 floats, about 4 world units wide */
  shape: Float32Array;
  /** the cursor pushes points away (off on touch) */
  interactive: boolean;
}

/** Points that rest in a shape, scatter into a stream and form again, wired like neurons. */
export function SignalPoints({ shape, interactive }: Props) {
  const { dark, ease } = useSceneColors();
  const pointer = usePointer(interactive);
  // Scene time. Not R3F's clock: that resets to 0 whenever the frameloop changes (every pause
  // for a hidden tab), which would send time backwards.
  const time = useRef(0);
  const scene = useMemo(() => build(shape), [shape]);

  useEffect(
    () => () => {
      for (const part of [scene.points, scene.links, scene.dots, scene.lines]) part.dispose();
    },
    [scene],
  );
  useEffect(() => {
    setBlending(scene.dots, dark);
    setBlending(scene.lines, dark);
  }, [scene, dark]);

  useFrame(({ size, viewport }, dt) => {
    const u = scene.uniforms;
    const view = viewAt(size.width, size.height);
    time.current += Math.min(Math.max(dt, 0), 0.1);
    const now = time.current;
    const [from, to] = SCATTER;
    u.uTime.value = now;
    u.uT.value = Math.min(1, Math.max(0, ((now % LOOP_S) - from) / (to - from)));
    u.uIntro.value = Math.min(1, now / INTRO_S);
    // a slow breath instead of a sway
    u.uScale.value = Math.min(1.45, (0.9 * view.w) / 4) * (1 + Math.sin(now * 0.9) * 0.012);

    const c = ease(dt);
    u.uText.value.copy(c.text);
    u.uSignal.value.copy(c.signal);
    u.uMuted.value.copy(c.muted);
    u.uDark.value = c.dark;
    u.uSize.value = (dark ? 0.022 : 0.02) * pointScale(size.height) * viewport.dpr;

    const p = pointer(dt);
    u.uPointer.value = p.k;
    u.uMouse.value.set((p.x / size.width - 0.5) * view.w, (0.5 - p.y / size.height) * view.h, 0);
  });

  return (
    <>
      <lineSegments geometry={scene.links} material={scene.lines} frustumCulled={false} />
      <points geometry={scene.points} material={scene.dots} frustumCulled={false} />
    </>
  );
}
