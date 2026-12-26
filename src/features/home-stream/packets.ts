import * as THREE from "three";
import { INK, LENS, type StreamFrame } from "./points";
import { SPRITE, SPRITES, type WaveState } from "./waveDriver";

const VERT = /* glsl */ `
uniform float uDpr;
attribute float aSize;
attribute float aAlpha;
attribute float aKind;
varying float vA, vKind;
void main(){
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uDpr;
  vA = aAlpha;
  vKind = aKind;
}`;

const FRAG = /* glsl */ `
uniform vec3 uGold, uText;
uniform float uDark;
varying float vA, vKind;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float glow = vKind > 0.5 && vKind < 1.5 ? 1.0 : 0.0;
  float disc = mix(1.0 - smoothstep(0.55, 1.0, d), pow(max(0.0, 1.0 - d), 1.6), uDark);
  float a = vA * mix(disc, pow(max(0.0, 1.0 - d), 2.2) * mix(0.5, 1.0, uDark), glow);
  if (a < 0.005) discard;
  vec3 flash = mix(uGold, mix(vec3(1.0), uText, 1.0 - uDark), 0.6);
  vec3 col = vKind < 1.5 ? uGold : vKind < 2.5 ? flash : uText;
  gl_FragColor = vec4(col, a);
}`;

/** Gold packets and the end glow: a few hundred CPU-placed sprites over the stream. */
export function createPackets(wave: WaveState) {
  const attribute = (size: number) =>
    new THREE.BufferAttribute(new Float32Array(SPRITES * size), size);
  const at = attribute(3);
  const sizes = attribute(1);
  const alphas = attribute(1);
  const kinds = attribute(1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", at);
  geometry.setAttribute("aSize", sizes);
  geometry.setAttribute("aAlpha", alphas);
  geometry.setAttribute("aKind", kinds);
  geometry.setDrawRange(0, 0);
  const uniforms = {
    uDpr: { value: 1 },
    uDark: { value: 1 },
    uGold: { value: new THREE.Color() },
    uText: { value: new THREE.Color() },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    uniforms,
  });
  return {
    geometry,
    material,
    update({ dpr, size, view, pointer, colors }: StreamFrame) {
      uniforms.uDpr.value = dpr;
      uniforms.uDark.value = colors.dark;
      uniforms.uGold.value.copy(colors.signal);
      uniforms.uText.value.copy(colors.ink);
      // the light theme gets a touch more ink so gold reads on a pale page
      const ink = 1.1 - 0.1 * colors.dark;
      const lensGlow = INK.glow + (LENS.glow - INK.glow) * colors.dark;
      const lensGrow = INK.grow + (LENS.grow - INK.grow) * colors.dark;
      const s = wave.sprites;
      for (let i = 0; i < wave.spriteCount; i++) {
        let [x, y, w, a] = s.subarray(i * 5, i * 5 + 4);
        const kind = s[i * 5 + 4];
        const glow = kind === SPRITE.glow;
        if (pointer.k > 0.001 && !glow) {
          // the same lens as the points: packets bend round it and brighten
          const dx = x - pointer.x;
          const dy = y - pointer.y;
          const d = Math.hypot(dx, dy) + 1e-3;
          const f = Math.max(0, 1 - d / LENS.r) * pointer.k;
          x += (dx / d) * f * f * LENS.push;
          y += (dy / d) * f * f * LENS.push;
          a = Math.min(1, a + f * lensGlow);
          w *= 1 + f * lensGrow;
        }
        at.setXYZ(i, (x / size.width - 0.5) * view.w, (0.5 - y / size.height) * view.h, 0);
        sizes.setX(i, w);
        alphas.setX(i, glow ? a : Math.min(1, a * ink));
        kinds.setX(i, kind);
      }
      for (const changed of [at, sizes, alphas, kinds]) changed.needsUpdate = true;
      geometry.setDrawRange(0, wave.spriteCount);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
