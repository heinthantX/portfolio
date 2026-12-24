import { describe, expect, it } from "vitest";
import {
  type App,
  armY,
  cables,
  createSites,
  cycleOf,
  FALL,
  landsAt,
  leavesAt,
  PHONES,
  type Placed,
  placeDot,
  stepSite,
  WINDOWS,
} from "./build-plan";

const APPS = [...WINDOWS, ...PHONES];
const out: Placed = { y: 0, alpha: 0, glow: 0 };
const visible = (app: App, t: number, fall = 0) =>
  app.dots.filter((d) => placeDot(app, d, t, fall, out).alpha > 0.01).length;

describe("the apps", () => {
  it("share one size per kind, so a site's crane fits all of them", () => {
    for (const kind of [WINDOWS, PHONES])
      expect(new Set(kind.map((app) => `${app.w} ${app.h}`)).size).toBe(1);
  });

  it("keep every dot inside the frame, and few enough to draw each frame", () => {
    for (const app of APPS) {
      for (const d of app.dots) {
        expect(d.x).toBeGreaterThanOrEqual(-0.001);
        expect(d.x).toBeLessThanOrEqual(app.w + 0.001);
        expect(d.y).toBeGreaterThanOrEqual(-0.001);
        expect(d.y).toBeLessThanOrEqual(app.h + 0.001);
      }
      expect(app.dots.length).toBeLessThan(1000);
    }
  });
});

describe("placeDot", () => {
  it("starts empty, stands complete while the app runs, and ends empty", () => {
    for (const app of APPS) {
      expect(visible(app, 0)).toBe(0);
      const t = landsAt(app.parts.length - 1) + 1;
      for (const d of app.dots) {
        placeDot(app, d, t, 0, out);
        expect(out.y).toBeCloseTo(d.y);
        if (d.bar < 0) expect(out.alpha).toBeCloseTo(d.alpha);
      }
      expect(visible(app, cycleOf(app))).toBe(0);
    }
  });

  it("never jumps between two frames", () => {
    for (const app of APPS)
      for (const d of app.dots.filter((_, i) => i % 40 === 0)) {
        let last = { ...placeDot(app, d, 0, 0, out) };
        for (let t = 1 / 60; t < cycleOf(app); t += 1 / 60) {
          placeDot(app, d, t, 0, out);
          if (last.alpha > 0.05) expect(Math.abs(out.y - last.y)).toBeLessThan(0.25);
          last = { ...out };
        }
      }
  });

  it("clears the site after a click knocks the app down", () => {
    for (const app of APPS) expect(visible(app, leavesAt(app) - 1, FALL)).toBe(0);
  });
});

describe("cables", () => {
  it("hold a part exactly while it moves", () => {
    const [app] = WINDOWS;
    const [, , y, , h] = app.parts[0];
    expect(cables(app, 0)).toHaveLength(0);
    expect(cables(app, landsAt(0))[0].y).toBeCloseTo(y + h);
    expect(cables(app, landsAt(0) - 1.4)[0].y).toBeLessThan(armY(app));
    expect(cables(app, leavesAt(app))).toHaveLength(0);
  });
});

describe("stepSite", () => {
  it("builds the next app after one is done, and the same one again after a fall", () => {
    const [site] = createSites(false);
    const first = site.app;
    site.t = cycleOf(site.apps[first]) - 0.01;
    stepSite(site, 0.02);
    expect(site).toMatchObject({ app: first + 1, t: 0 });
    site.t = 5;
    site.fall = 0.001;
    for (let i = 0; i < 40; i++) stepSite(site, 0.05);
    expect(site.fall).toBe(0);
    expect(site.app).toBe(first + 1);
    expect(site.t).toBeLessThan(1);
  });
});
