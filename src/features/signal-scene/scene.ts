import { useThree } from "@react-three/fiber";
import { useCallback, useEffect, useRef } from "react";
import * as THREE from "three";
import { useThemeColors } from "@/lib/use-theme-colors";

/** What the two particle canvases share: the 404 page's scene and the home page's stream. */

const FOV = 38;
export const CAM_Z = 7;
export const CAMERA = { position: [0, 0, CAM_Z] as [number, number, number], fov: FOV };
/** World size of the view on the z = 0 plane, for a canvas of w x h px. */
export const viewAt = (w: number, h: number) => {
  const height = 2 * CAM_Z * Math.tan((FOV * Math.PI) / 360);
  return { w: (height * w) / h, h: height };
};
/** Pixels that one world unit covers at a distance of one, for a canvas h px tall. */
export const pointScale = (h: number) => h / (2 * Math.tan((FOV * Math.PI) / 360));

/** 3D simplex noise (Ashima Arts, MIT). */
export const NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);
  const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));
  vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);
  vec3 l=1.0-g;
  vec3 i1=min(g.xyz,l.zxy);
  vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;
  vec3 x2=x0-i2+C.yyy;
  vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;
  vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);
  vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;
  vec4 y=y_*ns.x+ns.yyyy;
  vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);
  vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;
  vec4 s1=floor(b1)*2.0+1.0;
  vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;
  vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);
  vec3 p1=vec3(a0.zw,h.y);
  vec3 p2=vec3(a1.xy,h.z);
  vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);
  m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}`;

/** A round dot: soft glow on dark, ink on light. */
export const POINT_FRAG = /* glsl */ `
uniform float uDark;
varying vec3 vColor;
varying float vA;
void main(){
  float d = length(gl_PointCoord - 0.5);
  float glow = pow(1.0 - smoothstep(0.0, 0.5, d), 1.7);
  float ink = 1.0 - smoothstep(0.3, 0.5, d);
  float a = mix(ink, glow, uDark) * vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor, a);
}`;

/** Per-frame share of the way to a target, for a rate in 1/s. Frame-rate independent. */
const share = (dt: number, rate: number) => 1 - Math.exp(-Math.max(0, dt) * rate);

/** The theme's colours, easing over about half a second when the theme changes. */
export function useSceneColors() {
  const { colors, mood } = useThemeColors();
  const dark = mood === "dark";
  const now = useRef({
    text: new THREE.Color(),
    signal: new THREE.Color(),
    muted: new THREE.Color(),
    dark: 1,
    ready: false,
  });
  const ease = (dt: number) => {
    const c = now.current;
    const k = c.ready ? share(dt, 7) : 1;
    c.ready = true;
    c.text.lerp(colors.text, k);
    c.signal.lerp(dark ? colors.accent : colors.accentStrong, k);
    c.muted.lerp(colors.muted, k);
    c.dark += ((dark ? 1 : 0) - c.dark) * k;
    return c;
  };
  return { dark, ease };
}

/** Points add light on dark and lay ink on light. */
export function setBlending(material: THREE.Material, dark: boolean) {
  material.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
  material.needsUpdate = true;
}

export interface Pointer {
  /** canvas px, trailing the real pointer a little */
  x: number;
  y: number;
  /** 0..1, easing as the pointer comes and goes */
  k: number;
}
/** The pointer over the canvas. Call the returned function once per frame. */
export function usePointer(enabled: boolean): (dt: number) => Pointer {
  const canvas = useThree((s) => s.gl.domElement);
  const at = useRef({ x: 0, y: 0, k: 0, toX: 0, toY: 0, inside: false });
  useEffect(() => {
    if (!enabled) return;
    const move = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const p = at.current;
      p.toX = e.clientX - r.left;
      p.toY = e.clientY - r.top;
      p.inside = p.toX >= 0 && p.toX <= r.width && p.toY >= 0 && p.toY <= r.height;
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [canvas, enabled]);
  return useCallback((dt) => {
    const p = at.current;
    // jumps to the pointer when it first appears, then trails it so the lens glides
    const k = p.k < 0.01 ? 1 : share(dt, 16);
    if (p.inside) {
      p.x += (p.toX - p.x) * k;
      p.y += (p.toY - p.y) * k;
    }
    p.k += ((p.inside ? 1 : 0) - p.k) * share(dt, 6);
    return p;
  }, []);
}
