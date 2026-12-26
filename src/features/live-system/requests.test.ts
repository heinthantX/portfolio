import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import {
  branchNear,
  buildParticles,
  DISK_R,
  KIND,
  RINGS,
  rowNumber,
  SCREENS,
  SLOTS,
  Y,
} from "./geometry";
import { planLookup, planTrip, posAt } from "./requests";

const route = {
  screen: 0,
  deny: null,
  pod: 1,
  reach: "row" as const,
  spin: 0.4,
  rnd: mulberry32(5),
};
const kinds = (plan: ReturnType<typeof planTrip>) => plan.events.map((e) => e.kind).join(" ");

describe("planTrip", () => {
  it("goes down to the gate from either screen without a detour", () => {
    for (const screen of [0, 1]) {
      const [, second, ring] = planTrip({ ...route, screen }).path;
      expect(second[1]).toBeLessThan(SCREENS[screen].y);
      expect(ring[1]).toBe(Y.api + RINGS[0].y);
    }
  });

  it.each([0, 1])("passes every layer and answers on the screen that asked (%i)", (screen) => {
    const plan = planTrip({ ...route, screen });
    const home = [SCREENS[screen].x, SCREENS[screen].y, SCREENS[screen].z];
    expect(kinds(plan)).toBe("ring ring ring pod hit answer done");
    expect(plan.path[0].slice(0, 3)).toEqual(home);
    expect(plan.path.at(-1)?.slice(0, 3)).toEqual(home);
    expect(
      planTrip({ ...route, screen, deny: 1 })
        .path.at(-1)
        ?.slice(0, 3),
    ).toEqual(home);
    expect(plan.turn).toBeLessThan(plan.out);
    expect(plan.out).toBeLessThan(plan.end);
    for (let i = 1; i < plan.path.length; i++)
      expect(plan.path[i][3]).toBeGreaterThan(plan.path[i - 1][3]);
  });

  it.each([0, 1, 2])("turns back at ring %i when that check refuses it", (deny) => {
    const plan = planTrip({ ...route, deny });
    expect(kinds(plan)).toBe([...Array(deny).fill("ring"), "deny"].join(" "));
    expect(plan.refused).toBe(true);
    expect(plan.pod).toBe(-1);
    expect(Math.min(...plan.path.map((s) => s[1]))).toBeGreaterThan(Y.pod);
  });

  it("scans the whole disk without an index, which takes longer", () => {
    const slow = planTrip({ ...route, reach: "scan" });
    expect(kinds(slow)).toBe("ring ring ring pod scan answer done");
    expect(slow.end).toBeGreaterThan(planTrip(route).end + 0.5);
  });

  it.each([
    ["cache", false],
    ["busy", true],
  ] as const)("turns back at the pod, over the database (%s)", (reach, refused) => {
    const plan = planTrip({ ...route, reach });
    expect(kinds(plan)).toBe("ring ring ring pod answer done");
    expect(plan.refused).toBe(refused);
    expect(Math.min(...plan.path.map((s) => s[1]))).toBeGreaterThan(Y.pod - 0.1);
    expect(plan.end).toBeLessThan(planTrip(route).end);
  });

  it("a retry carries on from where the request is", () => {
    const at = { x: 1, y: 0, z: 0.5 };
    const plan = planTrip({ ...route, from: { at, t: 1.5 } });
    expect(posAt(plan.path, 1.5, { x: 0, y: 0, z: 0 })).toEqual(at);
    expect(kinds(plan)).toBe("pod hit answer done");
    expect(plan.events[0].t).toBeGreaterThan(1.5);
  });
});

it("a lookup reaches the row that was picked, with and without the index", () => {
  for (const indexed of [true, false]) {
    const plan = planLookup(2, -1.2, indexed, 0.7);
    const hit = plan.events.find((e) => e.kind === "hit");
    expect(hit).toMatchObject({ x: 2, z: -1.2 });
    const at = posAt(plan.path, hit?.t ?? 0, { x: 0, y: 0, z: 0 });
    expect(at.x).toBeCloseTo(2);
    expect(at.z).toBeCloseTo(-1.2);
  }
});

describe("geometry", () => {
  it("numbers the rows from the middle to the edge", () => {
    expect(rowNumber(0, 0)).toBe("1");
    expect(rowNumber(DISK_R, 0)).toBe("1,000,000");
    expect(rowNumber(99, 0)).toBe("1,000,000");
  });

  it("finds the branch next to a point while the tree turns", () => {
    expect(branchNear(1, 0, 0)).toBe(0);
    expect(branchNear(Math.cos(2.5), Math.sin(2.5), 2.5)).toBe(0);
  });

  it("fills every layer and every pod, also when only every other particle is drawn", () => {
    const p = buildParticles(8600, mulberry32(7));
    expect(p.home.every(Number.isFinite)).toBe(true);
    const kindsSeen = new Set<number>();
    const pods = new Set<number>();
    for (let i = 0; i < p.n; i += 2) {
      kindsSeen.add(p.kind[i]);
      if (p.kind[i] === KIND.pod) pods.add(p.group[i]);
    }
    expect(kindsSeen.size).toBe(Object.keys(KIND).length);
    expect(pods.size).toBe(SLOTS.length);
  });
});
