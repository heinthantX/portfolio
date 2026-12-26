import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { KEEP } from "./log";
import { CALM_RPS, createModel, load, MAX_PODS, MIN_PODS, OUTBOX_MAX, SPIKE_RPS } from "./model";

type Model = ReturnType<typeof createModel>;
const run = (m: Model, seconds: number) => {
  for (let t = 0; t < seconds; t += 0.05) m.step(0.05);
};
/** A model that has been running for a while. */
const fresh = () => {
  const m = createModel(mulberry32(3));
  run(m, 2);
  return m;
};

describe("load", () => {
  it("slows down as pods fill up, and fails requests only past their capacity", () => {
    const calm = load(CALM_RPS, 3, true);
    const busy = load(SPIKE_RPS, 5, true);
    const over = load(SPIKE_RPS, 3, true);
    expect(calm.wait).toBeLessThan(1);
    expect(busy.wait).toBeGreaterThan(calm.wait);
    expect(calm.failed).toBe(0);
    expect(busy.failed).toBe(0);
    expect(over.util).toBeGreaterThan(1);
    expect(over.failed).toBeGreaterThan(0);
  });

  it("a missing index cannot be scaled away", () => {
    expect(load(SPIKE_RPS, MAX_PODS, false).failed).toBeGreaterThan(50);
  });
});

describe("autoscaler", () => {
  it("adds pods in a spike until none fail, then goes back to the minimum", () => {
    const m = fresh();
    m.toggleSpike();
    run(m, 12);
    expect(m.scheduled()).toBeGreaterThan(MIN_PODS);
    expect(m.util).toBeLessThan(0.85);
    expect(m.overload).toBe(0);
    m.toggleSpike();
    run(m, 30);
    expect(m.scheduled()).toBe(MIN_PODS);
  });

  it("removes a pod added by hand once it is not needed", () => {
    const m = fresh();
    m.add(3);
    expect(m.scheduled()).toBe(4);
    m.add(3); // twice changes nothing
    expect(m.scheduled()).toBe(4);
    run(m, 12);
    expect(m.scheduled()).toBe(MIN_PODS);
  });
});

describe("killing pods", () => {
  it("brings a killed pod back under a new name", () => {
    const m = fresh();
    const old = m.kill(0);
    expect(old).toBeTruthy();
    expect(m.up(0)).toBe(false);
    expect(m.kill(0)).toBeNull();
    run(m, 3);
    expect(m.up(0)).toBe(true);
    expect(m.pods[0].id).not.toBe(old);
  });

  it("never kills the last pod standing", () => {
    const m = fresh();
    expect(m.kill(0)).toBeTruthy();
    expect(m.kill(1)).toBeTruthy();
    expect(m.kill(2)).toBeNull();
    expect(m.live()).toEqual([2]);
  });
});

describe("rollout", () => {
  it("starts each new pod beside an old one, so there are never fewer than before", () => {
    const fresh: number[] = [];
    const m = createModel(mulberry32(3), (pod) => fresh.push(pod));
    run(m, 2);
    m.ship();
    let most = 0;
    for (let t = 0; t < 4; t += 0.05) {
      m.step(0.05);
      expect(m.live().length).toBeGreaterThanOrEqual(MIN_PODS);
      most = Math.max(most, m.scheduled());
    }
    expect(most).toBe(MIN_PODS + 1);
    expect(fresh).toHaveLength(MIN_PODS);
    expect(m.scheduled()).toBe(MIN_PODS);
    expect(m.live().map((i) => m.pods[i].ver)).toEqual(Array(MIN_PODS).fill(m.ver));
    expect(m.logs.at(-1)?.text).toContain("successfully rolled out");
  });

  it.each([
    ["a full cluster", MAX_PODS, () => {}],
    ["a pod killed on the way", MIN_PODS, (m: Model) => m.kill(m.live()[0])],
    ["a second version on top", MIN_PODS, (m: Model) => m.ship()],
  ])("ends with every pod on the newest version: %s", (_, count, meanwhile) => {
    const m = createModel(mulberry32(3));
    for (let i = 0; i < count; i++) m.add(i);
    run(m, 2);
    m.ship();
    run(m, 0.5);
    meanwhile(m);
    run(m, 25);
    expect(new Set(m.live().map((i) => m.pods[i].ver))).toEqual(new Set([m.ver]));
    expect(m.scheduled()).toBe(MIN_PODS);
  });
});

describe("index", () => {
  it("goes at once, comes back when it is built, and a build can be stopped", () => {
    const m = fresh();
    m.toggleIndex();
    expect(m.indexed).toBe(false);
    m.toggleIndex();
    run(m, 1);
    expect([m.indexed, m.building > 0]).toEqual([false, true]);
    m.toggleIndex();
    run(m, 5);
    expect([m.indexed, m.building]).toEqual([false, 0]);
    expect(m.logs.at(-1)?.text).toContain("canceling statement");
    m.toggleIndex();
    run(m, 3);
    expect(m.indexed).toBe(true);
    expect(m.logs.at(-1)?.text).toMatch(/^LOG duration: 24\d\d\.\d ms {2}CREATE INDEX/);
  });
});

it("starts from nothing after forget, and moves around its mean", () => {
  const m = fresh();
  m.forget();
  expect(m.arrivals(1)).toBe(0);
  expect(m.seen).toMatchObject({ rps: 0, p95: 0, failed: 0 });
  run(m, 6);
  const rates = Array.from({ length: 200 }, () => {
    run(m, 0.5);
    return m.rate;
  });
  const mean = rates.reduce((a, b) => a + b, 0) / rates.length;
  expect(mean).toBeGreaterThan(CALM_RPS * 0.8);
  expect(mean).toBeLessThan(CALM_RPS * 1.2);
  expect(Math.max(...rates) - Math.min(...rates)).toBeGreaterThan(8);
});

describe("outbox", () => {
  it("keeps orders made offline and sends them in order", () => {
    const m = fresh();
    m.toggleOffline();
    m.save(true, 0);
    m.save(false, 1);
    m.save(true, 1);
    expect(m.drain()).toBeNull();
    m.toggleOffline();
    const [a, b, c] = [m.drain(), m.drain(), m.drain()];
    expect([a?.screen, b?.screen, c?.screen]).toEqual([0, 1, 1]);
    expect(b?.order).toBeNull();
    expect(a?.order?.n).toBeLessThan(c?.order?.n ?? 0);
    expect(a?.order?.state).toBe("sending");
    expect(m.outbox).toHaveLength(0);
    expect(m.drain()).toBeNull();
  });

  it("is bounded, and background traffic makes room for the visitor's orders", () => {
    const m = fresh();
    for (let i = 0; i < 100; i++) m.save(false, i % 2);
    expect(m.outbox).toHaveLength(OUTBOX_MAX);
    m.save(true, 0);
    expect(m.outbox).toHaveLength(OUTBOX_MAX);
    expect(m.outbox.at(-1)?.order).toBe(m.orders.at(-1));
  });
});

it("stays sane whatever is pressed, in any order", () => {
  const rnd = mulberry32(99);
  const m = createModel(rnd);
  const press = [
    () => m.kill(Math.floor(rnd() * MAX_PODS)),
    () => m.add(Math.floor(rnd() * MAX_PODS)),
    () => m.ship(),
    () => m.toggleSpike(),
    () => m.toggleIndex(),
    () => m.toggleOffline(),
    () => m.save(true, 1),
    () => m.drain(),
    () => m.setRole(rnd() < 0.5 ? "viewer" : "admin"),
  ];
  for (let i = 0; i < 6000; i++) {
    press[Math.floor(rnd() * press.length)]();
    m.step(rnd() * 0.4, rnd() < 0.9);
    expect(m.live().length).toBeGreaterThan(0);
    expect(m.scheduled()).toBeGreaterThanOrEqual(MIN_PODS);
    expect(m.scheduled()).toBeLessThanOrEqual(MAX_PODS);
    expect(m.rate).toBeGreaterThanOrEqual(0);
    expect(m.wait).toBeLessThanOrEqual(1200);
    expect(m.overload).toBeGreaterThanOrEqual(0);
    expect(m.overload).toBeLessThanOrEqual(100);
    expect(m.logs.length).toBeLessThanOrEqual(KEEP);
    expect(m.orders.length).toBeLessThanOrEqual(5);
  }
});
