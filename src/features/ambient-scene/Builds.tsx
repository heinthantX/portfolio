"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import {
  armY,
  beacon,
  cables,
  crane,
  createSites,
  drawingAlpha,
  levelLine,
  type Placed,
  placeDot,
  stepSite,
} from "./build-plan";
import { CAMERA_Z, ease, pageRise, type Shared, useDisposable } from "./shared";

/** Line segments of one site next to its crane, at most: marks, dimensions, the level line, cables. */
const LINES = 32;

/** A buffer geometry with room for `n` vertices of place and colour with alpha. */
function buffers(n: number) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  return g;
}

function discTexture() {
  const c = document.createElement("canvas");
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#fff";
    ctx.arc(16, 16, 14, 0, Math.PI * 2);
    ctx.fill();
  }
  return new THREE.CanvasTexture(c);
}

/** Work pages: app screens built out of dots, with a crane. A click knocks one down. */
export function Builds({ s }: { s: Shared }) {
  const sites = useMemo(() => createSites(s.low, s.still), [s.low, s.still]);
  // each site's crane, hover (eased) and place on screen for the next click
  const live = useMemo(
    () => sites.map((q) => ({ crane: crane(q.apps[0]), hover: 0, x: 0, y: 0, w: 0, h: 0 })),
    [sites],
  );
  const dotGeo = useDisposable(() =>
    buffers(
      sites.reduce((n, site) => n + 1 + Math.max(...site.apps.map((app) => app.dots.length)), 0),
    ),
  );
  const lineGeo = useDisposable(() =>
    buffers(live.reduce((n, q) => n + (LINES + q.crane.length) * 2, 0)),
  );
  const disc = useDisposable(discTexture);
  const common = { vertexColors: true, transparent: true, depthWrite: false, toneMapped: false };
  const dotMat = useDisposable(() => new THREE.PointsMaterial({ ...common, size: 0.1, map: disc }));
  const lineMat = useDisposable(() => new THREE.LineBasicMaterial(common));

  useEffect(() => {
    if (s.still) return;
    const knock = (e: MouseEvent) => {
      if ((e.target as Element).closest?.("a, button, input, textarea, label, [role=dialog]"))
        return;
      const x = (e.clientX / window.innerWidth) * 2 - 1;
      const y = 1 - (e.clientY / window.innerHeight) * 2;
      const i = live.findIndex((q) => Math.abs(x - q.x) < q.w && Math.abs(y - q.y) < q.h);
      if (i >= 0 && !sites[i].fall) sites[i].fall = 0.001;
    };
    window.addEventListener("click", knock);
    return () => window.removeEventListener("click", knock);
  }, [s.still, sites, live]);

  const color = useMemo(() => new THREE.Color(), []);
  const placed = useMemo((): Placed => ({ y: 0, alpha: 0, glow: 0 }), []);

  useFrame(({ viewport, clock }, delta) => {
    const dt = Math.min(delta, 0.1);
    const rise = s.still ? 0 : pageRise();
    let dots = 0;
    let ends = 0;
    const dotPos = dotGeo.attributes.position as THREE.BufferAttribute;
    const dotColor = dotGeo.attributes.color as THREE.BufferAttribute;
    const linePos = lineGeo.attributes.position as THREE.BufferAttribute;
    const lineColor = lineGeo.attributes.color as THREE.BufferAttribute;
    const end = (x: number, y: number, z: number, glow: number, alpha: number) => {
      color.copy(s.soft).lerp(s.accent, glow);
      linePos.setXYZ(ends, x, y, z);
      lineColor.setXYZW(ends, color.r, color.g, color.b, alpha * s.alpha);
      ends++;
    };

    for (const [i, site] of sites.entries()) {
      const at = live[i];
      if (!s.still) stepSite(site, dt * (1 + at.hover * 1.8));
      const app = site.apps[site.app];
      const { z, scale, t, fall } = site;
      const depth = (CAMERA_Z - z) / CAMERA_Z;
      const vw = viewport.width * depth;
      const vh = viewport.height * depth;
      const [w, h] = [app.w * scale, app.h * scale];
      const dim = site.front && !s.still ? 1 - 0.7 * Math.min(1, window.scrollY / 450) : 1;
      // a site that left at the top comes back in from below
      let cy = site.v * vh;
      const span = vh + h + 1;
      const over = cy + rise - span / 2;
      if (over > 0) cy -= Math.ceil(over / span) * span;
      const left = site.u * vw - w / 2;
      const base = cy - h / 2;

      at.x = (site.u * vw) / (vw / 2);
      at.y = (cy + rise) / (vh / 2);
      at.w = w / vw;
      at.h = h / vh;
      const mx = (s.sx * vw) / 2;
      const my = (s.sy * vh) / 2 - rise;
      const inside = s.moved && Math.abs(s.sx - at.x) < at.w && Math.abs(s.sy - at.y) < at.h;
      at.hover += ((inside ? 1 : 0) - at.hover) * ease(dt, 6);

      for (const d of app.dots) {
        placeDot(app, d, t, fall, placed);
        if (placed.alpha < 0.01) continue;
        const x = left + d.x * scale;
        const y = base + placed.y * scale;
        const near = s.moved ? Math.exp(-((x - mx) ** 2 + (y - my) ** 2) * 1.6) : 0;
        color.copy(s.soft).lerp(s.accent, Math.min(1, placed.glow + near * 0.8));
        dotPos.setXYZ(dots, x, y, z + near * 0.7);
        const alpha = Math.min(1, (placed.alpha + near * 0.4) * s.alpha * dim * 1.25);
        dotColor.setXYZW(dots, color.r, color.g, color.b, alpha);
        dots++;
      }

      const line = (x: number, y: number, x2: number, y2: number, glow: number, alpha: number) => {
        if (alpha < 0.01) return;
        end(left + x * scale, base + y * scale, z, glow, alpha * dim);
        end(left + x2 * scale, base + y2 * scale, z, glow, alpha * dim);
      };
      // the crane stands on one side of the app, the drawing's height line on the other
      const side = (x: number) => (site.mirror ? app.w - x : x);
      for (const [x, y, x2, y2] of at.crane) line(side(x), y, side(x2), y2, 0, 0.6);
      const light = beacon(app);
      const blink = s.still ? 1 : Math.max(0, Math.sin(clock.elapsedTime * 2.6 + i * 2)) ** 3;
      color.copy(s.soft).lerp(s.accent, 0.4 + blink * 0.6);
      dotPos.setXYZ(dots, left + side(light.x) * scale, base + light.y * scale, z);
      dotColor.setXYZW(dots, color.r, color.g, color.b, (0.3 + blink * 0.7) * dim);
      dots++;

      const plan = drawingAlpha(app, t) * (fall ? Math.max(0, 1 - fall) : 1) * 0.45;
      for (const x of [-0.25, app.w + 0.15])
        for (const y of [-0.25, app.h + 0.2]) {
          line(x - 0.1, y, x + 0.1, y, 0, plan);
          line(x, y - 0.1, x, y + 0.1, 0, plan);
        }
      line(0, -0.5, app.w, -0.5, 0, plan);
      line(side(-0.5), 0, side(-0.5), app.h, 0, plan);
      for (const x of [0, app.w]) line(x, -0.6, x, -0.4, 0, plan);
      for (const y of [0, app.h]) line(side(-0.6), y, side(-0.4), y, 0, plan);
      if (fall) continue;
      const level = levelLine(app, t);
      line(-0.4, level.y, app.w + 0.4, level.y, 1, level.alpha * 0.8);
      for (const c of cables(app, t)) {
        line(c.x, c.y + 0.3, c.x, armY(app), 0.5, c.alpha);
        line(c.x - 0.14, armY(app) - 0.03, c.x + 0.14, armY(app) - 0.03, 1, c.alpha);
        line(c.x, c.y + 0.3, c.x - 0.3, c.y, 0.7, c.alpha * 0.8);
        line(c.x, c.y + 0.3, c.x + 0.3, c.y, 0.7, c.alpha * 0.8);
      }
    }
    dotGeo.setDrawRange(0, dots);
    lineGeo.setDrawRange(0, ends);
    for (const a of [dotPos, dotColor, linePos, lineColor]) a.needsUpdate = true;
  });

  return (
    <>
      <points geometry={dotGeo} material={dotMat} frustumCulled={false} />
      <lineSegments geometry={lineGeo} material={lineMat} frustumCulled={false} />
    </>
  );
}
